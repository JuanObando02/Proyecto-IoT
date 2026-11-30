// Una prueba por fila de la tabla de registro de docs/PROTOCOLO.md.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { resumen } from "../src/claves.js";
import { MAXIMO_PENDIENTES } from "../src/gateways/registro.js";
import { crearAppPublica } from "../src/http/publica.js";
import { sinMensajeria } from "../src/mensajeria.js";
import { crearBaseDePrueba } from "./base.js";
import { levantar, SESION } from "./servidor.js";

const MAC = "C8:2E:18:5F:5D:08";
const CLAVE_A = "a".repeat(64);
const CLAVE_B = "b".repeat(64);

let base: Awaited<ReturnType<typeof crearBaseDePrueba>>;
let api: Awaited<ReturnType<typeof levantar>>;

const app = (registrosPorMinuto = 10_000) =>
  crearAppPublica({
    bd: base.bd,
    mensajeria: sinMensajeria,
    sesion: SESION,
    registrosPorMinuto,
    registrar: () => {},
  });

beforeAll(async () => {
  base = await crearBaseDePrueba();
  api = await levantar(app());
}, 60_000);
beforeEach(() => base.bd.$executeRawUnsafe("TRUNCATE gateways RESTART IDENTITY CASCADE"));
afterAll(async () => {
  await api?.cerrar();
  await base?.destruir();
});

const registrar = (cuerpo: unknown) => api.pedir("/api/gateways/registro", { cuerpo });
const fila = () => base.bd.gateway.findUniqueOrThrow({ where: { mac: MAC } });
const crear = (datos: { estado?: "aprobado" | "desactivado"; clavePendienteHash?: string }) =>
  base.bd.gateway.create({ data: { mac: MAC, claveHash: resumen(CLAVE_A), ...datos } });

test("MAC desconocida: crea el gateway pendiente con el resumen de la clave", async () => {
  const r = await registrar({ mac: MAC, clave: CLAVE_A, firmware: "1.0.0" });
  expect(r).toEqual({ codigo: 202, cuerpo: { estado: "pendiente" } });
  // El registro no abre sesión.
  expect(api.cookies.size).toBe(0);
  expect(await fila()).toMatchObject({
    estado: "pendiente",
    claveHash: resumen(CLAVE_A),
    clavePendienteHash: null,
    firmware: "1.0.0",
  });
});

test("normaliza la MAC y la clave", async () => {
  await registrar({ mac: MAC.toLowerCase(), clave: CLAVE_A.toUpperCase() });
  expect((await fila()).claveHash).toBe(resumen(CLAVE_A));
});

test("pendiente con la misma clave: sigue pendiente", async () => {
  await registrar({ mac: MAC, clave: CLAVE_A, firmware: "1.0.0" });
  const r = await registrar({ mac: MAC, clave: CLAVE_A, firmware: "1.0.1" });
  expect(r.cuerpo).toEqual({ estado: "pendiente" });
  expect((await fila()).firmware).toBe("1.0.1");
  expect(await base.bd.gateway.count()).toBe(1);
});

test("pendiente con otra clave: la reemplaza", async () => {
  await registrar({ mac: MAC, clave: CLAVE_A });
  const r = await registrar({ mac: MAC, clave: CLAVE_B });
  expect(r.cuerpo).toEqual({ estado: "pendiente" });
  expect(await fila()).toMatchObject({ claveHash: resumen(CLAVE_B), clavePendienteHash: null });
});

test("aprobado con la misma clave: 200 y descarta el cambio pendiente", async () => {
  await crear({ estado: "aprobado", clavePendienteHash: resumen(CLAVE_B) });
  const r = await registrar({ mac: MAC, clave: CLAVE_A });
  expect(r).toEqual({ codigo: 200, cuerpo: { estado: "aprobado" } });
  expect((await fila()).clavePendienteHash).toBeNull();
});

test("aprobado con otra clave: queda pendiente y no se toca nada más", async () => {
  await crear({ estado: "aprobado" });
  const r = await registrar({ mac: MAC, clave: CLAVE_B, firmware: "intruso" });
  expect(r).toEqual({ codigo: 202, cuerpo: { estado: "cambio_pendiente" } });
  expect(await fila()).toMatchObject({
    estado: "aprobado",
    claveHash: resumen(CLAVE_A),
    clavePendienteHash: resumen(CLAVE_B),
    firmware: null,
  });
});

test.each([CLAVE_A, CLAVE_B])("desactivado: 403 sin cambios (%s)", async (clave) => {
  await crear({ estado: "desactivado" });
  const r = await registrar({ mac: MAC, clave });
  expect(r).toEqual({ codigo: 403, cuerpo: { estado: "desactivado" } });
  expect(await fila()).toMatchObject({ claveHash: resumen(CLAVE_A), clavePendienteHash: null });
});

describe("entradas no válidas", () => {
  test.each([
    [{ mac: "no-es-mac", clave: CLAVE_A }, "mac"],
    [{ mac: MAC, clave: "corta" }, "clave"],
    [{ mac: MAC, clave: "z".repeat(64) }, "clave"],
    [{ mac: MAC, clave: CLAVE_A, firmware: "x".repeat(21) }, "firmware"],
    [{}, "mac"],
  ])("400 indicando el campo: %j", async (cuerpo, campo) => {
    const r = await registrar(cuerpo);
    expect(r.codigo).toBe(400);
    expect(r.cuerpo.error).toContain(campo);
    expect(await base.bd.gateway.count()).toBe(0);
  });

  test("JSON mal formado: 400; cuerpo enorme: 413", async () => {
    expect((await registrar("{no")).codigo).toBe(400);
    expect((await registrar({ mac: MAC, clave: "a".repeat(5000) })).codigo).toBe(413);
  });
});

test("registros simultáneos de la misma MAC crean una sola fila", async () => {
  const respuestas = await Promise.all(
    Array.from({ length: 8 }, () => registrar({ mac: MAC, clave: CLAVE_A })),
  );
  expect(respuestas.map((r) => r.codigo)).toEqual(Array(8).fill(202));
  expect(await base.bd.gateway.count()).toBe(1);
});

test("limita los gateways pendientes, sin afectar a los ya conocidos", async () => {
  const macDe = (i: number) => `AA:BB:CC:DD:00:${i.toString(16).padStart(2, "0").toUpperCase()}`;
  await base.bd.gateway.createMany({
    data: Array.from({ length: MAXIMO_PENDIENTES }, (_, i) => ({
      mac: macDe(i),
      claveHash: resumen(CLAVE_A),
    })),
  });
  expect((await registrar({ mac: MAC, clave: CLAVE_A })).codigo).toBe(429);
  expect((await registrar({ mac: macDe(0), clave: CLAVE_A })).codigo).toBe(202);
});

test("limita los intentos por minuto", async () => {
  const limitada = await levantar(app(2));
  const intento = () =>
    limitada.pedir("/api/gateways/registro", { cuerpo: { mac: MAC, clave: CLAVE_A } });
  expect([(await intento()).codigo, (await intento()).codigo]).toEqual([202, 202]);
  expect((await intento()).codigo).toBe(429);
  await limitada.cerrar();
});

test("salud y rutas desconocidas", async () => {
  expect(await api.pedir("/api/salud")).toEqual({ codigo: 200, cuerpo: { ok: true } });
  expect((await api.pedir("/api/nada")).codigo).toBe(404);
});
