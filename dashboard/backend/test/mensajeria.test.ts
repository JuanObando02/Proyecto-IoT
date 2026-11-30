// La gestión real avisando por el broker real a un gateway simulado.
import { TEMA_DESCONECTAR, temaGateway } from "@iot/compartido";
import mqtt, { type MqttClient } from "mqtt";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { crearVerificador } from "../../../broker/src/backend.js";
import { iniciarBroker, type BrokerEnMarcha } from "../../../broker/src/broker.js";
import { huella, resumen } from "../src/claves.js";
import type { BaseDeDatos } from "../src/db.js";
import { crearAppInterna } from "../src/http/interna.js";
import { crearAppPublica } from "../src/http/publica.js";
import { crearMensajeria } from "../src/mqtt/mensajeria.js";
import { conectarPlataforma, type Plataforma } from "../src/mqtt/plataforma.js";
import { crearBaseDePrueba } from "./base.js";
import { entrarComoOperador, levantar, SESION } from "./servidor.js";

const SECRETO = "secreto-interno-de-prueba";
const CLAVE_PLATAFORMA = "clave-plataforma-de-prueba";
const MAC = "AA:BB:CC:00:00:01";
const OTRO = "AA:BB:CC:00:00:02";
const CLAVE = "c".repeat(64);
const CLAVE_MONITOR = "clave-monitor-de-prueba";
const nodoMac = (i: number) => `AA:BB:CC:00:01:0${i}`;

let base: Awaited<ReturnType<typeof crearBaseDePrueba>>;
let interna: Awaited<ReturnType<typeof levantar>>;
let api: Awaited<ReturnType<typeof levantar>>;
let broker: BrokerEnMarcha;
let plataforma: Plataforma;
const clientes: MqttClient[] = [];

const abrirBroker = (puertoDispositivos = 0, puertoPlataforma = 0) =>
  iniciarBroker({
    config: {
      puertoDispositivos,
      puertoPlataforma,
      urlBackend: interna.url,
      secretoInterno: SECRETO,
      clavePlataforma: CLAVE_PLATAFORMA,
      claveMonitor: CLAVE_MONITOR,
    },
    verificarGateway: crearVerificador({ urlBackend: interna.url, secretoInterno: SECRETO }),
    registrar: () => {},
  });

beforeAll(async () => {
  base = await crearBaseDePrueba();
  interna = await levantar(crearAppInterna({ bd: base.bd, secreto: SECRETO }));
  broker = await abrirBroker();
  plataforma = conectarPlataforma({
    url: `mqtt://127.0.0.1:${broker.puertoPlataforma}`,
    clave: CLAVE_PLATAFORMA,
    bd: base.bd,
    reconexionMs: 300,
    registrar: () => {},
  });
  await plataforma.lista;
  api = await levantar(
    crearAppPublica({
      bd: base.bd,
      mensajeria: plataforma.mensajeria,
      sesion: SESION,
      registrar: () => {},
    }),
  );
}, 60_000);
beforeEach(async () => {
  await Promise.all(clientes.splice(0).map((c) => c.endAsync(true)));
  await hasta(() => plataforma.cliente.connected);
  // Borra los retenidos que dejó la prueba anterior.
  for (const mac of [MAC, OTRO]) {
    await plataforma.cliente.publishAsync(temaGateway(mac, "config"), "", {
      qos: 1,
      retain: true,
    });
  }
  await base.bd.$executeRawUnsafe("TRUNCATE nodos, gateways, usuarios RESTART IDENTITY CASCADE");
  await entrarComoOperador(base.bd, api);
});
afterAll(async () => {
  await Promise.all(clientes.map((c) => c.endAsync(true)));
  await api?.cerrar();
  await plataforma?.cerrar();
  await broker?.cerrar();
  await interna?.cerrar();
  await base?.destruir();
});

async function hasta(condicion: () => boolean | Promise<boolean>, ms = 10_000) {
  const limite = Date.now() + ms;
  while (!(await condicion())) {
    if (Date.now() > limite) throw new Error("No ocurrió a tiempo");
    await new Promise((listo) => setTimeout(listo, 25));
  }
}
const pausa = (ms = 300) => new Promise((listo) => setTimeout(listo, ms));

/** Gateway simulado que anota las configuraciones que recibe. */
async function abrirGateway(mac = MAC, clave = CLAVE) {
  const cliente = await mqtt.connectAsync(`mqtt://127.0.0.1:${broker.puertoDispositivos}`, {
    clientId: mac,
    username: mac,
    password: clave,
    reconnectPeriod: 0,
  });
  clientes.push(cliente);
  cliente.on("error", () => {});
  const recibidas: ({ nodos: { codigo: string }[] } | null)[] = [];
  let cerrado = false;
  cliente.on("close", () => (cerrado = true));
  cliente.on("message", (_tema, carga) =>
    recibidas.push(carga.length ? JSON.parse(carga.toString()) : null),
  );
  await cliente.subscribeAsync(temaGateway(mac, "config"), { qos: 1 });
  const codigos = () => recibidas.at(-1)?.nodos.map((n) => n.codigo);
  return {
    cliente,
    recibidas,
    codigos,
    cerrado: () => cerrado,
    espera: (...esperados: string[]) =>
      hasta(() => JSON.stringify(codigos()) === JSON.stringify(esperados)),
  };
}

/** Lo que el broker tiene retenido como configuración de un gateway, o `null`. */
async function retenido(mac = MAC): Promise<string | null> {
  const sonda = await mqtt.connectAsync(`mqtt://127.0.0.1:${broker.puertoDispositivos}`, {
    clientId: "sonda",
    username: "monitor",
    password: CLAVE_MONITOR,
    reconnectPeriod: 0,
  });
  let carga: string | null = null;
  sonda.on("message", (_tema, datos) => (carga = datos.toString()));
  await sonda.subscribeAsync(temaGateway(mac, "config"), { qos: 1 });
  await pausa();
  await sonda.endAsync();
  return carga;
}

const post = (ruta: string, cuerpo: unknown = {}) => api.pedir(`/api/${ruta}`, { cuerpo });
const gateway = (mac = MAC, estado: "pendiente" | "aprobado" | "desactivado" = "aprobado") =>
  base.bd.gateway.create({ data: { mac, claveHash: resumen(CLAVE), estado } });
const nodo = (i: number, gatewayId: number) =>
  post("nodos", { mac: nodoMac(i), codigo: `N${i}`, gatewayId });

test("al aprobar, el gateway recibe su configuración", async () => {
  const { id } = await gateway(MAC, "pendiente");
  await base.bd.nodo.create({ data: { mac: nodoMac(1), codigo: "N1", gatewayId: id } });
  await post(`gateways/${id}/aprobar`, { huella: huella(resumen(CLAVE)) });

  const equipo = await abrirGateway();
  await equipo.espera("N1");
  expect(equipo.recibidas.at(-1)).toEqual({ v: 1, nodos: [{ mac: nodoMac(1), codigo: "N1" }] });
});

test("cada cambio de nodos llega a quien corresponde", async () => {
  const a = await gateway(MAC);
  const b = await gateway(OTRO);
  const equipoA = await abrirGateway(MAC);
  const equipoB = await abrirGateway(OTRO);

  const { cuerpo } = await nodo(2, a.id);
  await nodo(1, a.id);
  await equipoA.espera("N1", "N2");

  await api.pedir(`/api/nodos/${cuerpo.id}`, { metodo: "PATCH", cuerpo: { codigo: "N9" } });
  await equipoA.espera("N1", "N9");

  await api.pedir(`/api/nodos/${cuerpo.id}`, { metodo: "PATCH", cuerpo: { gatewayId: b.id } });
  await equipoA.espera("N1");
  await equipoB.espera("N9");

  await post(`nodos/${cuerpo.id}/desactivar`);
  await equipoB.espera();
  await post(`nodos/${cuerpo.id}/reactivar`);
  await equipoB.espera("N9");
});

test("muchos cambios a la vez terminan en la configuración correcta", async () => {
  const { id } = await gateway();
  await Promise.all(Array.from({ length: 8 }, (_, i) => nodo(i + 1, id)));
  const equipo = await abrirGateway();
  await equipo.espera("N1", "N2", "N3", "N4", "N5", "N6", "N7", "N8");
});

test("desactivar desconecta y borra la configuración; reactivar la devuelve", async () => {
  const { id } = await gateway();
  await nodo(1, id);
  const equipo = await abrirGateway();
  await equipo.espera("N1");

  await post(`gateways/${id}/desactivar`);
  await hasta(equipo.cerrado);
  await expect(abrirGateway()).rejects.toMatchObject({ code: 5 });
  expect(await retenido()).toBeNull();

  await post(`gateways/${id}/reactivar`);
  const vuelta = await abrirGateway();
  await vuelta.espera("N1");
});

test("aprobar un cambio de clave desconecta al gateway", async () => {
  const nueva = resumen("d".repeat(64));
  const { id } = await gateway();
  await base.bd.gateway.update({ where: { id }, data: { clavePendienteHash: nueva } });
  const equipo = await abrirGateway();
  await post(`gateways/${id}/clave/aprobar`, { huella: huella(nueva) });
  await hasta(equipo.cerrado);
});

test("tras reiniciar el broker, el gateway vuelve a recibir su configuración", async () => {
  const { id } = await gateway();
  await nodo(1, id);
  const puertos = [broker.puertoDispositivos, broker.puertoPlataforma] as const;
  await broker.cerrar();
  await hasta(() => !plataforma.cliente.connected);
  broker = await abrirBroker(...puertos);
  await hasta(() => plataforma.cliente.connected);

  const equipo = await abrirGateway();
  await equipo.espera("N1");
}, 30_000);

describe("el backend pierde la conexión con un broker que sigue vivo", () => {
  async function cortar() {
    plataforma.cliente.stream.destroy();
    await hasta(() => !plataforma.cliente.connected);
  }

  test("desactivar no se queda esperando y se cumple al reconectar", async () => {
    const { id } = await gateway();
    await nodo(1, id);
    const equipo = await abrirGateway();
    await equipo.espera("N1");
    expect(await retenido()).toContain("N1");

    await cortar();
    const antes = Date.now();
    expect((await post(`gateways/${id}/desactivar`)).codigo).toBe(200);
    expect(Date.now() - antes).toBeLessThan(3000);

    await hasta(equipo.cerrado);
    await hasta(async () => (await retenido()) === null);
  });

  test("un cambio de clave aprobado entretanto también desconecta", async () => {
    const nueva = resumen("d".repeat(64));
    const { id } = await gateway();
    await base.bd.gateway.update({ where: { id }, data: { clavePendienteHash: nueva } });
    const equipo = await abrirGateway();

    await cortar();
    await post(`gateways/${id}/clave/aprobar`, { huella: huella(nueva) });
    await hasta(equipo.cerrado);
  });

  test("los cambios de nodos llegan al reconectar", async () => {
    const { id } = await gateway();
    const equipo = await abrirGateway();
    await cortar();
    expect((await nodo(1, id)).codigo).toBe(201);
    await equipo.espera("N1");
  });
});

describe("sincronización", () => {
  const publicados: string[] = [];
  const cliente = {
    connected: true,
    publishAsync: async (tema: string) => void publicados.push(tema),
  } as unknown as MqttClient;

  beforeEach(() => void (publicados.length = 0));

  test("se repite si la base falla en el momento de conectar", async () => {
    await gateway();
    let fallos = 2;
    const inestable = {
      gateway: {
        findUnique: base.bd.gateway.findUnique.bind(base.bd.gateway),
        findMany: (...a: Parameters<BaseDeDatos["gateway"]["findMany"]>) => {
          if (fallos-- > 0) return Promise.reject(new Error("base caída"));
          return base.bd.gateway.findMany(...a);
        },
      },
    } as unknown as BaseDeDatos;
    const envios = crearMensajeria({
      cliente,
      bd: inestable,
      registrar: () => {},
      reintentoMs: 20,
    });
    await envios.alConectar();
    await hasta(() => publicados.length > 0);
    expect(publicados).toEqual([temaGateway(MAC, "config")]);
    envios.cerrar();
  });

  test("no publica configuración a un pendiente y corta a los desactivados", async () => {
    await gateway(MAC, "pendiente");
    await gateway(OTRO, "desactivado");
    await crearMensajeria({ cliente, bd: base.bd, registrar: () => {} }).alConectar();
    expect(publicados).toEqual([TEMA_DESCONECTAR, temaGateway(OTRO, "config")]);
  });

  test("si el broker no confirma, no espera para siempre", async () => {
    const mudo = { connected: true, publishAsync: () => new Promise(() => {}) };
    const { mensajeria } = crearMensajeria({
      cliente: mudo as unknown as MqttClient,
      bd: base.bd,
      registrar: () => {},
      esperaMs: 50,
    });
    await expect(mensajeria.desconectar(MAC)).rejects.toThrow(/a tiempo/);
  });
});
