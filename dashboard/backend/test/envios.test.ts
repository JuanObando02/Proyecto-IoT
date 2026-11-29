import { MAXIMO_NODOS_POR_GATEWAY } from "@iot/compartido";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { resumen } from "../src/claves.js";
import { crearAppPublica } from "../src/http/publica.js";
import type { Mensajeria } from "../src/mensajeria.js";
import { crearBaseDePrueba } from "./base.js";
import { entrarComoOperador, iniciarSesion, levantar, SESION } from "./servidor.js";

const CLAVE = "clave-del-cliente";

let base: Awaited<ReturnType<typeof crearBaseDePrueba>>;
let api: Awaited<ReturnType<typeof levantar>>;
let publicadas: string[] = [];

const mensajeria: Mensajeria = {
  publicarConfig: async (mac) => void publicadas.push(mac),
  borrarConfig: async () => {},
  desconectar: async () => {},
};

beforeAll(async () => {
  base = await crearBaseDePrueba();
  api = await levantar(
    crearAppPublica({ bd: base.bd, mensajeria, sesion: SESION, registrar: () => {} }),
  );
}, 60_000);
beforeEach(async () => {
  await base.bd.$executeRawUnsafe(
    "TRUNCATE sesiones, pedidos, usuarios, nodos, neveras, gateways RESTART IDENTITY CASCADE",
  );
  api.cookies.clear();
  await entrarComoOperador(base.bd, api);
  publicadas = [];
});
afterAll(async () => {
  await api?.cerrar();
  await base?.destruir();
});

const mac = (i: number) => `AA:BB:CC:DD:EE:${i.toString(16).padStart(2, "0").toUpperCase()}`;
const gateway = (i = 200, estado: "aprobado" | "pendiente" = "aprobado") =>
  base.bd.gateway.create({ data: { mac: mac(i), claveHash: resumen("x"), estado } });
const post = (ruta: string, cuerpo: unknown = {}) => api.pedir(`/api/${ruta}`, { cuerpo });
const patch = (ruta: string, cuerpo: unknown) =>
  api.pedir(`/api/${ruta}`, { metodo: "PATCH", cuerpo });
const nodo = (i: number, gatewayId?: number | null) =>
  post("nodos", { mac: mac(i), codigo: `N${i}`, gatewayId });

/** Cliente con sesión, un pedido suyo, una nevera y un nodo asignado. */
async function escenario(i = 1) {
  const { id: gatewayId } = (await base.bd.gateway.findFirst()) ?? (await gateway());
  const cliente = await post("usuarios", { usuario: `lab${i}`, clave: CLAVE });
  const pedido = await post("pedidos", {
    codigo: `PED-${i}`,
    clienteId: cliente.cuerpo.id,
    origen: "Cali",
    destino: "Pasto",
  });
  const nevera = await post("neveras", { codigo: `NV-${i}`, etiqueta: "Nevera" });
  const creado = await nodo(i, gatewayId);
  const navegador = api.navegador();
  await iniciarSesion(navegador, `lab${i}`, CLAVE);
  const datos = {
    pedidoId: pedido.cuerpo.id as number,
    neveraId: nevera.cuerpo.id as number,
    nodoId: creado.cuerpo.id as number,
  };
  return { ...datos, datos, gatewayId, navegador };
}

describe("nodos", () => {
  test("alta con la MAC normalizada, asignado y con configuración publicada", async () => {
    const g = await gateway();
    const r = await post("nodos", { mac: "aa-bb-cc-dd-ee-01", codigo: " N1 ", gatewayId: g.id });
    expect(r.codigo).toBe(201);
    expect(r.cuerpo).toMatchObject({
      mac: mac(1),
      codigo: "N1",
      activo: true,
      gateway: { id: g.id, mac: g.mac },
      monitoreoAbiertoId: null,
    });
    expect(publicadas).toEqual([g.mac]);
  });

  test("sin gateway o con uno sin aprobar no se publica nada", async () => {
    const pendiente = await gateway(201, "pendiente");
    await nodo(1);
    await nodo(2, pendiente.id);
    expect(publicadas).toEqual([]);
  });

  test("MAC y código son únicos, y el gateway debe existir", async () => {
    await nodo(1);
    expect((await post("nodos", { mac: mac(1), codigo: "otro" })).codigo).toBe(409);
    expect((await post("nodos", { mac: mac(2), codigo: "N1" })).codigo).toBe(409);
    expect((await nodo(3, 999)).codigo).toBe(404);
    expect((await post("nodos", { mac: "x", codigo: "N9" })).codigo).toBe(400);
    expect(await base.bd.nodo.count()).toBe(1);
  });

  test("cambiar de gateway publica el anterior y el nuevo", async () => {
    const [a, b] = [await gateway(201), await gateway(202)];
    const { cuerpo } = await nodo(1, a.id);
    publicadas = [];
    await patch(`nodos/${cuerpo.id}`, { gatewayId: b.id });
    expect(publicadas).toEqual([a.mac, b.mac]);
    publicadas = [];
    const r = await patch(`nodos/${cuerpo.id}`, { gatewayId: null });
    expect(r.cuerpo.gateway).toBeNull();
    expect(publicadas).toEqual([b.mac]);
    expect((await patch(`nodos/${cuerpo.id}`, {})).codigo).toBe(400);
    expect((await patch("nodos/999", { codigo: "z" })).codigo).toBe(404);
  });

  test("un gateway admite un máximo de nodos activos, también con altas simultáneas", async () => {
    const g = await gateway();
    const respuestas = await Promise.all(
      Array.from({ length: MAXIMO_NODOS_POR_GATEWAY + 4 }, (_, i) => nodo(i + 1, g.id)),
    );
    const codigos = respuestas.map((r) => r.codigo).sort();
    expect(codigos).toEqual([...Array(MAXIMO_NODOS_POR_GATEWAY).fill(201), 409, 409, 409, 409]);

    // Desactivar libera un cupo; reactivar vuelve a exigirlo.
    const primero = await base.bd.nodo.findFirstOrThrow();
    expect((await post(`nodos/${primero.id}/desactivar`)).codigo).toBe(200);
    expect((await nodo(100, g.id)).codigo).toBe(201);
    expect((await post(`nodos/${primero.id}/reactivar`)).codigo).toBe(409);
  });

  test("no se desactiva durante un monitoreo", async () => {
    const e = await escenario();
    const abierto = await post("monitoreos", e.datos);
    expect((await post(`nodos/${e.nodoId}/desactivar`)).codigo).toBe(409);
    await post(`monitoreos/${abierto.cuerpo.id}/finalizar`);
    expect((await post(`nodos/${e.nodoId}/desactivar`)).cuerpo.activo).toBe(false);
    expect((await post(`nodos/${e.nodoId}/desactivar`)).codigo).toBe(409);
  });
});

describe("neveras y pedidos", () => {
  test("alta, edición y códigos únicos de neveras", async () => {
    const a = await post("neveras", { codigo: "NV-1", etiqueta: "Pequeña" });
    expect(a.codigo).toBe(201);
    await post("neveras", { codigo: "NV-2", etiqueta: "Grande" });
    expect((await post("neveras", { codigo: "NV-1", etiqueta: "x" })).codigo).toBe(409);
    expect((await patch(`neveras/${a.cuerpo.id}`, { codigo: "NV-2" })).codigo).toBe(409);
    expect((await patch(`neveras/${a.cuerpo.id}`, { etiqueta: "Nueva" })).cuerpo).toMatchObject({
      codigo: "NV-1",
      etiqueta: "Nueva",
    });
    expect((await patch("neveras/999", { etiqueta: "x" })).codigo).toBe(404);
  });

  test("un pedido exige un cliente existente y activo", async () => {
    const { id: operadorId } = (await api.pedir("/api/sesion")).cuerpo;
    const cliente = await post("usuarios", { usuario: "lab", clave: CLAVE });
    const pedido = (clienteId: number, codigo = "PED-1") =>
      post("pedidos", { codigo, clienteId, origen: "Cali", destino: "Buga" });

    expect((await pedido(999)).codigo).toBe(404);
    expect((await pedido(operadorId)).codigo).toBe(404);
    expect((await pedido(cliente.cuerpo.id)).codigo).toBe(201);
    expect((await pedido(cliente.cuerpo.id)).codigo).toBe(409);
    await post(`usuarios/${cliente.cuerpo.id}/desactivar`);
    expect((await pedido(cliente.cuerpo.id, "PED-2")).codigo).toBe(409);
  });
});

describe("monitoreos", () => {
  test("inicia con la hora truncada al segundo, sin publicar nada al equipo", async () => {
    const e = await escenario();
    publicadas = [];
    const antes = Date.now();
    const r = await post("monitoreos", e.datos);
    expect(r.codigo).toBe(201);
    expect(r.cuerpo).toMatchObject({
      fin: null,
      pedido: { codigo: "PED-1", cliente: { usuario: "lab1" } },
      nevera: { codigo: "NV-1" },
      nodo: { codigo: "N1" },
      equipo: { nodoMac: mac(1) },
    });
    const inicio = Date.parse(r.cuerpo.inicio);
    expect(inicio % 1000).toBe(0);
    expect(inicio).toBeGreaterThan(antes - 1000);
    expect(inicio).toBeLessThanOrEqual(Date.now());
    expect(publicadas).toEqual([]);

    const { cuerpo } = await api.pedir("/api/nodos");
    expect(cuerpo.nodos[0].monitoreoAbiertoId).toBe(r.cuerpo.id);
  });

  test("no admite dos a la vez sobre el mismo nodo o la misma nevera", async () => {
    const a = await escenario(1);
    const b = await escenario(2);
    await post("monitoreos", a.datos);
    const nodoOcupado = await post("monitoreos", { ...b.datos, nodoId: a.nodoId });
    expect(nodoOcupado).toMatchObject({ codigo: 409 });
    expect(nodoOcupado.cuerpo.error).toContain("nodo");
    const neveraOcupada = await post("monitoreos", { ...b.datos, neveraId: a.neveraId });
    expect(neveraOcupada.cuerpo.error).toContain("nevera");
    expect((await post("monitoreos", b.datos)).codigo).toBe(201);
  });

  test("de varios inicios simultáneos solo entra uno, sin errores internos", async () => {
    const e = await escenario();
    // Se repite porque una carrera no se manifiesta siempre.
    for (let ronda = 0; ronda < 15; ronda++) {
      const respuestas = await Promise.all(
        Array.from({ length: 6 }, () => post("monitoreos", e.datos)),
      );
      expect(respuestas.map((r) => r.codigo).sort()).toEqual([201, 409, 409, 409, 409, 409]);
      await base.bd.sesion.deleteMany();
    }
  }, 30_000);

  test("tras finalizar se puede iniciar otro en el mismo segundo", async () => {
    const { datos } = await escenario();
    for (let vuelta = 0; vuelta < 3; vuelta++) {
      const creado = await post("monitoreos", datos);
      expect(creado.codigo).toBe(201);
      await post(`monitoreos/${creado.cuerpo.id}/finalizar`);
    }
    const filas = await base.bd.sesion.findMany({ orderBy: { id: "asc" } });
    for (const [i, fila] of filas.entries()) {
      expect(fila.inicio.getTime()).toBeGreaterThanOrEqual(filas[i - 1]?.fin?.getTime() ?? 0);
    }
  });

  test("pedidos cruzados de nodos y neveras a la vez no se bloquean entre sí", async () => {
    const a = await escenario(1);
    const b = await escenario(2);
    const combinaciones = [
      a.datos,
      b.datos,
      { ...a.datos, neveraId: b.neveraId },
      { ...b.datos, neveraId: a.neveraId },
    ];
    for (let ronda = 0; ronda < 10; ronda++) {
      const respuestas = await Promise.all(
        [...combinaciones, ...combinaciones].map((datos) => post("monitoreos", datos)),
      );
      // Caben uno o dos monitoreos compatibles; el resto, ocupado.
      expect(respuestas.filter((r) => r.codigo !== 201 && r.codigo !== 409)).toEqual([]);
      expect(await base.bd.sesion.count()).toBeGreaterThan(0);
      await base.bd.sesion.deleteMany();
    }
  }, 30_000);

  test("iniciar y desactivar el nodo a la vez nunca deja un monitoreo en un nodo inactivo", async () => {
    const e = await escenario();
    for (let ronda = 0; ronda < 15; ronda++) {
      await Promise.all([post("monitoreos", e.datos), post(`nodos/${e.nodoId}/desactivar`)]);
      const nodo = await base.bd.nodo.findUniqueOrThrow({ where: { id: e.nodoId } });
      const abiertos = await base.bd.sesion.count({ where: { fin: null } });
      expect(nodo.activo).toBe(abiertos === 1);
      await base.bd.sesion.deleteMany();
      await base.bd.nodo.update({ where: { id: e.nodoId }, data: { activo: true } });
    }
  }, 30_000);

  test("finalizar libera el nodo y la nevera; no se finaliza dos veces", async () => {
    const e = await escenario();
    const { cuerpo } = await post("monitoreos", e.datos);
    const fin = await post(`monitoreos/${cuerpo.id}/finalizar`);
    expect(Date.parse(fin.cuerpo.fin)).toBeGreaterThan(Date.parse(fin.cuerpo.inicio));
    expect((await post(`monitoreos/${cuerpo.id}/finalizar`)).codigo).toBe(409);
    expect((await api.pedir("/api/monitoreos?abiertos=1")).cuerpo.monitoreos).toEqual([]);
    expect((await api.pedir("/api/monitoreos")).cuerpo.monitoreos).toHaveLength(1);
    expect((await post("monitoreos/999/finalizar")).codigo).toBe(404);
  });

  test("exige referencias válidas y un nodo activo y asignado", async () => {
    const e = await escenario();
    for (const campo of ["pedidoId", "neveraId", "nodoId"] as const) {
      expect((await post("monitoreos", { ...e.datos, [campo]: 999 })).codigo).toBe(404);
    }
    await patch(`nodos/${e.nodoId}`, { gatewayId: null });
    expect((await post("monitoreos", e.datos)).codigo).toBe(409);
    await post(`nodos/${e.nodoId}/desactivar`);
    expect((await post("monitoreos", e.datos)).codigo).toBe(409);
    expect(await base.bd.sesion.count()).toBe(0);
  });
});

describe("alcance por rol", () => {
  test("cada cliente ve solo lo suyo, sin datos del equipo", async () => {
    const a = await escenario(1);
    const b = await escenario(2);
    const deA = await post("monitoreos", a.datos);
    const deB = await post("monitoreos", b.datos);

    const pedidos = (await a.navegador.pedir("/api/pedidos")).cuerpo.pedidos;
    expect(pedidos.map((p: { codigo: string }) => p.codigo)).toEqual(["PED-1"]);

    const { monitoreos } = (await a.navegador.pedir("/api/monitoreos")).cuerpo;
    expect(monitoreos.map((m: { id: number }) => m.id)).toEqual([deA.cuerpo.id]);
    expect(monitoreos[0]).not.toHaveProperty("equipo");
    expect(JSON.stringify(monitoreos)).not.toContain(mac(1));

    expect((await a.navegador.pedir(`/api/monitoreos/${deA.cuerpo.id}`)).codigo).toBe(200);
    const ajeno = await a.navegador.pedir(`/api/monitoreos/${deB.cuerpo.id}`);
    expect(ajeno).toEqual(await a.navegador.pedir("/api/monitoreos/999"));
    expect(ajeno.codigo).toBe(404);

    expect((await api.pedir("/api/monitoreos")).cuerpo.monitoreos).toHaveLength(2);
    expect((await api.pedir("/api/pedidos")).cuerpo.pedidos).toHaveLength(2);
  });

  const rutas: [string, string][] = [
    ["GET", "nodos"],
    ["POST", "nodos"],
    ["PATCH", "nodos/1"],
    ["POST", "nodos/1/desactivar"],
    ["POST", "nodos/1/reactivar"],
    ["GET", "neveras"],
    ["POST", "neveras"],
    ["PATCH", "neveras/1"],
    ["POST", "pedidos"],
    ["PATCH", "pedidos/1"],
    ["POST", "monitoreos"],
    ["POST", "monitoreos/1/finalizar"],
  ];

  test.each(rutas)("%s %s: 401 sin sesión y 403 para un cliente", async (metodo, ruta) => {
    const e = await escenario();
    await post("monitoreos", e.datos);
    const opciones = { metodo, ...(metodo !== "GET" && { cuerpo: { origen: "x" } }) };
    expect((await api.navegador().pedir(`/api/${ruta}`, opciones)).codigo).toBe(401);
    expect((await e.navegador.pedir(`/api/${ruta}`, opciones)).codigo).toBe(403);
    expect((await base.bd.sesion.findFirstOrThrow()).fin).toBeNull();
  });

  test.each(["pedidos", "monitoreos", "monitoreos/1"])("%s exige sesión", async (ruta) => {
    expect((await api.navegador().pedir(`/api/${ruta}`)).codigo).toBe(401);
  });
});
