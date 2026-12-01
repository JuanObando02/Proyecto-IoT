// El rango de temperatura que cambia el operador: quién puede, y qué efecto tiene.
import { type Evento, prefijoId } from "@iot/compartido";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { redactar } from "../src/correo/avisos.js";
import { crearNovedades, type Aviso } from "../src/envivo/novedades.js";
import { crearAppPublica } from "../src/http/publica.js";
import { procesarEvento } from "../src/ingesta/eventos.js";
import { sinMensajeria } from "../src/mensajeria.js";
import { crearBaseDePrueba } from "./base.js";
import { crearEscenario, vaciar } from "./escenario.js";
import { levantar, SESION } from "./servidor.js";

let base: Awaited<ReturnType<typeof crearBaseDePrueba>>;
let api: Awaited<ReturnType<typeof levantar>>;
let e: Awaited<ReturnType<typeof crearEscenario>>;
let avisos: Aviso[] = [];

beforeAll(async () => {
  base = await crearBaseDePrueba();
  const novedades = crearNovedades(base.bd, () => {});
  novedades.suscribir({
    usuario: { id: 0, usuario: "x", nombre: null, rol: "cliente" },
    enviar: (aviso) => avisos.push(aviso),
    cerrar: () => {},
  });
  api = await levantar(
    crearAppPublica({
      bd: base.bd,
      mensajeria: sinMensajeria,
      sesion: SESION,
      novedades,
      registrar: () => {},
    }),
  );
}, 60_000);
beforeEach(async () => {
  await vaciar(base.bd);
  api.cookies.clear();
  e = await crearEscenario(base.bd, api, new Date(Date.now() - 3600_000));
  avisos = [];
});
afterAll(async () => {
  await api?.cerrar();
  await base?.destruir();
});

const cambiar = (cuerpo: unknown, quien: Pick<typeof api, "pedir"> = api) =>
  quien.pedir("/api/rango", { metodo: "PATCH", cuerpo });

let secuencia = 0;
/** Una temperatura que llega ahora por el gateway; devuelve si quedó como alerta. */
async function llega(valor: number) {
  secuencia += 1;
  const evento: Evento = {
    v: 1,
    id: `${prefijoId(e.uno.mac)}00000002-${secuencia.toString(16).padStart(8, "0")}`,
    nodo: e.uno.mac,
    tipo: "temperatura",
    valor,
    ts: Math.floor(Date.now() / 1000),
    calidadReloj: "sincronizado",
    saturado: false,
  };
  const carga = Buffer.from(JSON.stringify(evento));
  expect(await procesarEvento(base.bd, e.gateway.mac, carga)).toMatchObject({
    resultado: "guardado",
  });
  return (await base.bd.evento.findUniqueOrThrow({ where: { id: evento.id } })).alerta;
}

describe("quién puede", () => {
  test("de fábrica es de 2 a 8, y lo ve cualquiera con sesión", async () => {
    expect((await api.pedir("/api/rango")).cuerpo).toEqual({ minimo: 2, maximo: 8 });
    expect((await e.uno.navegador.pedir("/api/rango")).cuerpo).toEqual({ minimo: 2, maximo: 8 });
    expect((await api.navegador().pedir("/api/rango")).codigo).toBe(401);
  });

  test("solo el operador lo cambia, y se avisa a todos", async () => {
    expect((await cambiar({ minimo: 15, maximo: 31 }, e.uno.navegador)).codigo).toBe(403);
    expect((await cambiar({ minimo: 15, maximo: 31 }, api.navegador())).codigo).toBe(401);
    expect(avisos).toEqual([]);

    const respuesta = await cambiar({ minimo: 15.5, maximo: 31 });
    expect(respuesta).toMatchObject({ codigo: 200, cuerpo: { minimo: 15.5, maximo: 31 } });
    expect((await e.uno.navegador.pedir("/api/rango")).cuerpo).toEqual(respuesta.cuerpo);
    expect(avisos).toEqual([{ nombre: "rango", datos: { minimo: 15.5, maximo: 31 } }]);
  });

  test.each([
    ["el mínimo igual al máximo", { minimo: 8, maximo: 8 }],
    ["el mínimo mayor", { minimo: 9, maximo: 3 }],
    ["fuera de lo que mide el sensor", { minimo: -50, maximo: 8 }],
    ["un texto", { minimo: "2", maximo: 8 }],
    ["falta un límite", { maximo: 8 }],
    ["un campo de más", { minimo: 2, maximo: 8, otro: 1 }],
  ])("rechaza %s", async (_nombre, cuerpo) => {
    expect((await cambiar(cuerpo)).codigo).toBe(400);
    expect(await base.bd.ajustes.count()).toBe(0);
  });
});

describe("efecto", () => {
  test("vale para lo que llega después, y lo anterior no cambia", async () => {
    expect(await llega(29)).toBe(true);
    await cambiar({ minimo: 15, maximo: 31 });
    expect(await llega(29)).toBe(false);
    expect(await llega(31)).toBe(false);
    expect(await llega(31.1)).toBe(true);
    expect(await llega(14.9)).toBe(true);
    // Volver a cambiarlo actualiza la misma fila.
    await cambiar({ minimo: 2, maximo: 8 });
    expect(await llega(29)).toBe(true);
    expect(await base.bd.ajustes.count()).toBe(1);
    const alertas = await base.bd.evento.findMany({ orderBy: { id: "asc" } });
    expect(alertas.map((x) => x.alerta)).toEqual([true, false, false, true, true, true]);
  });

  test("el correo dice el rango vigente", () => {
    const correo = redactar(
      {
        tipo: "temperatura",
        valor: 32.5,
        medidoEn: new Date(),
        monitoreoId: 1,
        pedido: { codigo: "P", origen: "A", destino: "B" },
        nevera: { codigo: "N", etiqueta: "Nevera" },
        rango: { minimo: 15, maximo: 31.5 },
      },
      { nombreApp: "App" },
    );
    expect(correo.texto).toContain("32,5 °C (el rango es de 15 a 31,5 °C)");
  });
});
