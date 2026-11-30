import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { huella, resumen } from "../src/claves.js";
import { crearAppPublica } from "../src/http/publica.js";
import type { Mensajeria } from "../src/mensajeria.js";
import { crearBaseDePrueba } from "./base.js";
import { entrarComoOperador, levantar, SESION } from "./servidor.js";

const MAC = "C8:2E:18:5F:5D:08";
const HASH_A = resumen("a".repeat(64));
const HASH_B = resumen("b".repeat(64));

let base: Awaited<ReturnType<typeof crearBaseDePrueba>>;
let api: Awaited<ReturnType<typeof levantar>>;
let avisos: string[] = [];
let fallarAvisos = false;

const anotar = (aviso: string) => async (mac: string) => {
  if (fallarAvisos) throw new Error("broker caído");
  avisos.push(`${aviso} ${mac}`);
};
const mensajeria: Mensajeria = {
  publicarConfig: anotar("publicar"),
  borrarConfig: anotar("borrar"),
  desconectar: anotar("desconectar"),
};

beforeAll(async () => {
  base = await crearBaseDePrueba();
  api = await levantar(
    crearAppPublica({
      bd: base.bd,
      mensajeria,
      sesion: SESION,
      registrar: () => {},
    }),
  );
  await entrarComoOperador(base.bd, api);
}, 60_000);
beforeEach(async () => {
  await base.bd.$executeRawUnsafe("TRUNCATE nodos, gateways RESTART IDENTITY CASCADE");
  avisos = [];
  fallarAvisos = false;
});
afterAll(async () => {
  await api?.cerrar();
  await base?.destruir();
});

const crear = (datos: { estado?: "aprobado" | "desactivado"; clavePendienteHash?: string } = {}) =>
  base.bd.gateway.create({ data: { mac: MAC, claveHash: HASH_A, ...datos } });
const fila = () => base.bd.gateway.findUniqueOrThrow({ where: { mac: MAC } });
const accion = (ruta: string, cuerpo: unknown = {}) =>
  api.pedir(`/api/gateways/${ruta}`, { cuerpo });

test("sin sesión la gestión responde 401 y no cambia nada", async () => {
  const anonimo = api.navegador();
  const { id } = await crear();
  for (const r of [
    await anonimo.pedir("/api/gateways"),
    await anonimo.pedir(`/api/gateways/${id}/aprobar`, { cuerpo: { huella: huella(HASH_A) } }),
    await anonimo.pedir(`/api/gateways/${id}/desactivar`, { cuerpo: {} }),
  ]) {
    expect(r.codigo).toBe(401);
  }
  expect((await fila()).estado).toBe("pendiente");
});

test("la lista muestra huellas y nodos, nunca los resúmenes completos", async () => {
  const { id } = await crear({ estado: "aprobado", clavePendienteHash: HASH_B });
  await base.bd.nodo.create({
    data: { mac: "11:22:33:44:55:66", codigo: "N1", gatewayId: id },
  });
  const { cuerpo } = await api.pedir("/api/gateways");
  expect(cuerpo.gateways).toEqual([
    expect.objectContaining({
      mac: MAC,
      estado: "aprobado",
      huella: huella(HASH_A),
      huellaPendiente: huella(HASH_B),
      nodos: [expect.objectContaining({ codigo: "N1" })],
    }),
  ]);
  expect(JSON.stringify(cuerpo)).not.toContain(HASH_A);
  expect(JSON.stringify(cuerpo)).not.toContain(HASH_B);
});

describe("aprobación", () => {
  test("aprueba con la huella mostrada y publica la configuración", async () => {
    const { id } = await crear();
    const r = await accion(`${id}/aprobar`, { huella: huella(HASH_A) });
    expect(r.codigo).toBe(200);
    expect(r.cuerpo.estado).toBe("aprobado");
    expect(avisos).toEqual([`publicar ${MAC}`]);
  });

  test("no aprueba una clave distinta de la que se mostró", async () => {
    const { id } = await crear();
    expect((await accion(`${id}/aprobar`, { huella: huella(HASH_B) })).codigo).toBe(409);
    expect((await accion(`${id}/aprobar`)).codigo).toBe(400);
    expect((await fila()).estado).toBe("pendiente");
    expect(avisos).toEqual([]);
  });

  test("solo se aprueban pendientes", async () => {
    const { id } = await crear({ estado: "desactivado" });
    expect((await accion(`${id}/aprobar`, { huella: huella(HASH_A) })).codigo).toBe(409);
  });

  test("un fallo al avisar por MQTT no deshace la aprobación", async () => {
    fallarAvisos = true;
    const { id } = await crear();
    expect((await accion(`${id}/aprobar`, { huella: huella(HASH_A) })).codigo).toBe(200);
    expect((await fila()).estado).toBe("aprobado");
  });
});

describe("cambio de clave", () => {
  test("aprobarlo activa la nueva y desconecta", async () => {
    const { id } = await crear({ estado: "aprobado", clavePendienteHash: HASH_B });
    const r = await accion(`${id}/clave/aprobar`, { huella: huella(HASH_B) });
    expect(r.codigo).toBe(200);
    expect(await fila()).toMatchObject({ claveHash: HASH_B, clavePendienteHash: null });
    expect(avisos).toEqual([`desconectar ${MAC}`]);
  });

  test("no aprueba una huella que ya no es la pendiente", async () => {
    const { id } = await crear({ estado: "aprobado", clavePendienteHash: HASH_B });
    expect((await accion(`${id}/clave/aprobar`, { huella: huella(HASH_A) })).codigo).toBe(409);
    expect((await fila()).claveHash).toBe(HASH_A);
  });

  test("rechazarlo conserva la clave anterior", async () => {
    const { id } = await crear({ estado: "aprobado", clavePendienteHash: HASH_B });
    expect((await accion(`${id}/clave/rechazar`)).codigo).toBe(200);
    expect(await fila()).toMatchObject({ claveHash: HASH_A, clavePendienteHash: null });
    expect(avisos).toEqual([]);
  });

  test("sin cambio pendiente responde 409", async () => {
    const { id } = await crear({ estado: "aprobado" });
    expect((await accion(`${id}/clave/rechazar`)).codigo).toBe(409);
    expect((await accion(`${id}/clave/aprobar`, { huella: huella(HASH_B) })).codigo).toBe(409);
  });
});

describe("edición y baja", () => {
  test("renombra y permite borrar el nombre", async () => {
    const { id } = await crear();
    const editar = (nombre: unknown) =>
      api.pedir(`/api/gateways/${id}`, { metodo: "PATCH", cuerpo: { nombre } });
    expect((await editar("  ABC123 ")).cuerpo.nombre).toBe("ABC123");
    expect((await editar("")).cuerpo.nombre).toBeNull();
    expect((await editar("x".repeat(51))).codigo).toBe(400);
  });

  test("desactivar corta, borra la configuración y descarta el cambio de clave", async () => {
    const { id } = await crear({ estado: "aprobado", clavePendienteHash: HASH_B });
    expect((await accion(`${id}/desactivar`)).cuerpo.estado).toBe("desactivado");
    expect((await fila()).clavePendienteHash).toBeNull();
    expect(avisos).toEqual([`desconectar ${MAC}`, `borrar ${MAC}`]);
    expect((await accion(`${id}/desactivar`)).codigo).toBe(409);
  });

  test("reactivar vuelve a aprobado y publica", async () => {
    const { id } = await crear({ estado: "desactivado" });
    expect((await accion(`${id}/reactivar`)).cuerpo.estado).toBe("aprobado");
    expect(avisos).toEqual([`publicar ${MAC}`]);
    expect((await accion(`${id}/reactivar`)).codigo).toBe(409);
  });

  test.each([
    ["999/desactivar", 404],
    ["abc/desactivar", 400],
    ["99999999999/desactivar", 400],
  ])("%s responde %i", async (ruta, codigo) => {
    expect((await accion(ruta)).codigo).toBe(codigo);
  });
});

test("la lista dice si está en línea y qué contó por última vez", async () => {
  await crear({ estado: "aprobado" });
  const ver = async () => (await api.pedir("/api/gateways")).cuerpo.gateways[0];
  expect(await ver()).toMatchObject({ enLinea: false, salud: null });

  const estado = {
    v: 1,
    enLinea: true,
    firmware: "1.0.0",
    uptimeS: 10,
    rssiWifi: -60,
    cola: 3,
    memoriaLibre: 1000,
    hora: "ntp",
    nodosNoVistos: [],
  };
  await base.bd.gateway.update({
    where: { mac: MAC },
    data: { ultimaConexion: new Date(), ultimoEstado: estado },
  });
  const salud = { cola: 3, rssiWifi: -60, hora: "ntp", nodosNoVistos: [] };
  expect(await ver()).toMatchObject({ enLinea: true, salud });

  // Tras caerse se conserva lo último que contó.
  await base.bd.gateway.update({
    where: { mac: MAC },
    data: { ultimoEstado: { ...estado, enLinea: false } },
  });
  expect(await ver()).toMatchObject({ enLinea: false, salud });

  // Un gateway desactivado nunca figura en línea.
  await base.bd.gateway.update({
    where: { mac: MAC },
    data: { ultimoEstado: estado, estado: "desactivado" },
  });
  expect((await ver()).enLinea).toBe(false);
});
