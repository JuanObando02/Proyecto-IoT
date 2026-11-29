import { type Evento, prefijoId } from "@iot/compartido";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { crearBaseDeDatos } from "../src/db.js";
import { procesarEstado } from "../src/ingesta/estado.js";
import { procesarEvento } from "../src/ingesta/eventos.js";
import { crearBaseDePrueba } from "./base.js";

const GATEWAY = "AA:BB:CC:00:00:01";
const OTRO = "AA:BB:CC:00:00:02";
const NODO = "AA:BB:CC:00:00:11";
const AHORA = new Date("2026-11-29T15:00:00.500Z");
const TS = Math.floor(AHORA.getTime() / 1000);

let base: Awaited<ReturnType<typeof crearBaseDePrueba>>;
let ids: { gateway: number; otro: number; nodo: number; sesion: number };

beforeAll(async () => {
  base = await crearBaseDePrueba();
}, 60_000);
afterAll(() => base?.destruir());

/** Un monitoreo abierto desde hace diez minutos. */
beforeEach(async () => {
  const { bd } = base;
  await bd.$executeRawUnsafe(
    "TRUNCATE mensajes_rechazados, eventos, sesiones, pedidos, usuarios, nodos, neveras, gateways RESTART IDENTITY CASCADE",
  );
  const crearGateway = (mac: string) =>
    bd.gateway.create({ data: { mac, claveHash: "h", estado: "aprobado" } });
  const gateway = await crearGateway(GATEWAY);
  const otro = await crearGateway(OTRO);
  const nodo = await bd.nodo.create({ data: { mac: NODO, codigo: "N1", gatewayId: gateway.id } });
  const cliente = await bd.usuario.create({
    data: { usuario: "lab", claveHash: "x", rol: "cliente" },
  });
  const pedido = await bd.pedido.create({
    data: { codigo: "P1", clienteId: cliente.id, origen: "Cali", destino: "Pasto" },
  });
  const nevera = await bd.nevera.create({ data: { codigo: "NV1", etiqueta: "x" } });
  const sesion = await bd.sesion.create({
    data: {
      pedidoId: pedido.id,
      neveraId: nevera.id,
      nodoId: nodo.id,
      inicio: new Date((TS - 600) * 1000),
    },
  });
  ids = { gateway: gateway.id, otro: otro.id, nodo: nodo.id, sesion: sesion.id };
});

let secuencia = 0;
function evento(cambios: Partial<Evento> = {}): Evento {
  secuencia += 1;
  return {
    v: 1,
    id: `${prefijoId(NODO)}00000001-${secuencia.toString(16).padStart(8, "0")}`,
    nodo: NODO,
    tipo: "temperatura",
    valor: 5.4,
    ts: TS,
    calidadReloj: "sincronizado",
    saturado: false,
    ...cambios,
  };
}
const enviar = (e: unknown, gateway = GATEWAY) => {
  const carga = Buffer.from(typeof e === "string" ? e : JSON.stringify(e));
  return procesarEvento(base.bd, gateway, carga, AHORA);
};
const filas = () => base.bd.evento.findMany({ orderBy: { id: "asc" } });
const rechazados = () => base.bd.mensajeRechazado.findMany({ orderBy: { id: "asc" } });
const gateway = () => base.bd.gateway.findUniqueOrThrow({ where: { mac: GATEWAY } });

describe("eventos guardados", () => {
  test("guarda, asocia al monitoreo y responde", async () => {
    const e = evento();
    expect(await enviar(e)).toEqual({ v: 1, id: e.id, resultado: "guardado" });
    expect(await filas()).toEqual([
      {
        id: e.id,
        nodoId: ids.nodo,
        gatewayId: ids.gateway,
        sesionId: ids.sesion,
        tipo: "temperatura",
        valor: 5.4,
        medidoEn: new Date(TS * 1000),
        recibidoEn: AHORA,
        calidadReloj: "sincronizado",
        alerta: false,
        saturado: false,
      },
    ]);
    expect((await gateway()).ultimaConexion).toEqual(AHORA);
  });

  test.each([
    ["temperatura", 1.9, true],
    ["temperatura", 8, false],
    ["temperatura", 8.1, true],
    ["apertura", 20, true],
    ["impacto", 4, true],
    ["error_sensor", 1, true],
  ] as const)("calcula la alerta: %s %f", async (tipo, valor, alerta) => {
    await enviar(evento({ tipo, valor }));
    expect((await filas())[0]?.alerta).toBe(alerta);
  });

  test.each([
    ["en el inicio", -600, true],
    ["un segundo antes del inicio", -601, false],
    ["justo antes del fin", -101, true],
    ["en el fin", -100, false],
    ["después del fin", -50, false],
  ])("asocia por la hora de medición: %s", async (_caso, desfase, asociado) => {
    // El monitoreo ya terminó: lo que llega tarde se asocia igual.
    await base.bd.sesion.update({
      where: { id: ids.sesion },
      data: { fin: new Date((TS - 100) * 1000) },
    });
    await enviar(evento({ ts: TS + desfase }));
    expect((await filas())[0]?.sesionId).toBe(asociado ? ids.sesion : null);
  });

  test("con la hora puesta por el gateway no se asocia", async () => {
    await enviar(evento({ calidadReloj: "recepcion_gateway" }));
    expect((await filas())[0]?.sesionId).toBeNull();
  });
});

describe("reenvíos", () => {
  test("un duplicado se confirma sin otra fila y conserva la primera hora", async () => {
    const e = evento();
    await enviar(e);
    const r = await enviar({ ...e, ts: TS - 30, calidadReloj: "estimado" });
    expect(r?.resultado).toBe("guardado");
    expect(await filas()).toHaveLength(1);
    expect((await filas())[0]?.medidoEn).toEqual(new Date(TS * 1000));
  });

  test("el mismo id con otro valor es una colisión", async () => {
    const e = evento();
    await enviar(e);
    expect(await enviar({ ...e, valor: 9 })).toMatchObject({
      resultado: "rechazado",
      motivo: "colision",
    });
    expect((await filas())[0]?.valor).toBe(5.4);
    expect(await rechazados()).toHaveLength(1);
  });

  test("se confirma aunque el nodo ya esté en otro gateway", async () => {
    const e = evento();
    await enviar(e);
    await base.bd.nodo.update({ where: { id: ids.nodo }, data: { gatewayId: ids.otro } });
    expect((await enviar(e))?.resultado).toBe("guardado");
  });

  test("llegadas simultáneas dejan una sola fila y todas se confirman", async () => {
    const e = evento();
    const respuestas = await Promise.all(Array.from({ length: 8 }, () => enviar(e)));
    expect(respuestas.map((r) => r?.resultado)).toEqual(Array(8).fill("guardado"));
    expect(await filas()).toHaveLength(1);
  });
});

describe("rechazos", () => {
  const esperaRechazo = async (cuerpo: unknown, motivo: string, origen = GATEWAY) => {
    expect(await enviar(cuerpo, origen)).toMatchObject({ resultado: "rechazado", motivo });
    expect(await filas()).toEqual([]);
    expect(await rechazados()).toMatchObject([{ motivo, carga: JSON.stringify(cuerpo) }]);
  };

  test("nodo no dado de alta", async () => {
    const mac = "AA:BB:CC:00:00:99";
    const id = `${prefijoId(mac)}00000001-00000001`;
    await esperaRechazo(evento({ nodo: mac, id }), "nodo_desconocido");
  });

  test("nodo desactivado", async () => {
    await base.bd.nodo.update({ where: { id: ids.nodo }, data: { activo: false } });
    await esperaRechazo(evento(), "nodo_desconocido");
  });

  test("nodo de otro gateway", async () => {
    await esperaRechazo(evento(), "nodo_no_asignado", OTRO);
  });

  test("valor fuera de límites", async () => {
    await esperaRechazo(evento({ valor: 81 }), "fuera_de_rango");
  });

  test("hora en el futuro", async () => {
    await esperaRechazo(evento({ ts: TS + 301 }), "reloj");
  });

  test("reenviar un rechazo no crea otra fila", async () => {
    const e = evento({ valor: 81 });
    await enviar(e);
    expect((await enviar(e))?.resultado).toBe("rechazado");
    expect(await rechazados()).toHaveLength(1);
  });

  test.each(["no es json", "{}", "x".repeat(3000)])(
    "sin id se guarda pero no hay respuesta: %.20s",
    async (texto) => {
      expect(await enviar(texto)).toBeNull();
      expect(await rechazados()).toMatchObject([{ motivo: "formato", eventoId: null }]);
    },
  );

  test("el carácter nulo no atasca la cola", async () => {
    expect(await enviar("basura\u0000binaria")).toBeNull();
    const conNulo = JSON.stringify({ ...evento(), id: "a\u0000b" });
    expect(await enviar(conNulo)).toMatchObject({ resultado: "rechazado", id: "a\u0000b" });
    expect((await rechazados()).map((r) => r.eventoId)).toEqual([null, "a\\0b"]);
  });
});

describe("sin respuesta", () => {
  test.each(["pendiente", "desactivado"] as const)(
    "de un gateway %s no se guarda nada",
    async (estado) => {
      await base.bd.gateway.update({ where: { id: ids.gateway }, data: { estado } });
      expect(await enviar(evento())).toBeNull();
      expect(await filas()).toEqual([]);
    },
  );

  test("de un gateway desconocido tampoco", async () => {
    expect(await enviar(evento(), "AA:BB:CC:00:00:77")).toBeNull();
  });

  test("con la base caída lanza un error en lugar de responder", async () => {
    const caida = crearBaseDeDatos("postgresql://nadie:nada@127.0.0.1:9/nada");
    await expect(
      procesarEvento(caida, GATEWAY, Buffer.from(JSON.stringify(evento())), AHORA),
    ).rejects.toThrow();
    await caida.$disconnect();
  }, 15_000);
});

describe("estado del gateway", () => {
  const completo = {
    v: 1,
    enLinea: true,
    firmware: "1.2.0",
    uptimeS: 10,
    rssiWifi: -60,
    cola: 3,
    memoriaLibre: 100000,
    hora: "ntp",
    nodosNoVistos: [],
  };
  const recibir = (cuerpo: unknown, retenido = false) =>
    procesarEstado(base.bd, GATEWAY, Buffer.from(JSON.stringify(cuerpo)), {
      retenido,
      ahora: AHORA,
    });

  test("guarda el estado, la conexión y el firmware", async () => {
    expect(await recibir(completo)).toBe(true);
    expect(await gateway()).toMatchObject({
      ultimoEstado: completo,
      ultimaConexion: AHORA,
      firmware: "1.2.0",
    });
  });

  test("el last will marca la caída y conserva lo último visto", async () => {
    await recibir(completo);
    await recibir({ v: 1, enLinea: false });
    expect((await gateway()).ultimoEstado).toEqual({ ...completo, enLinea: false });
  });

  test("un estado retenido no cuenta como conexión reciente", async () => {
    await recibir(completo, true);
    expect(await gateway()).toMatchObject({ ultimoEstado: completo, ultimaConexion: null });
  });

  test("ignora lo que no cumple el formato", async () => {
    expect(await recibir({ v: 1, enLinea: true })).toBe(false);
    expect(await procesarEstado(base.bd, GATEWAY, Buffer.from("x"))).toBe(false);
    expect((await gateway()).ultimoEstado).toBeNull();
  });
});
