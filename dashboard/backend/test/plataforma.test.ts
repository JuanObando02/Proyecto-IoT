// Recorrido completo: gateway simulado, broker real, backend real y base real.
import { prefijoId, temaGateway } from "@iot/compartido";
import mqtt, { type MqttClient } from "mqtt";
import { afterAll, beforeAll, expect, test } from "vitest";
import { crearVerificador } from "../../../broker/src/backend.js";
import { iniciarBroker, type BrokerEnMarcha } from "../../../broker/src/broker.js";
import { resumen } from "../src/claves.js";
import { crearBaseDeDatos } from "../src/db.js";
import { crearAppInterna } from "../src/http/interna.js";
import { conectarPlataforma, type Plataforma } from "../src/mqtt/plataforma.js";
import { crearBaseDePrueba } from "./base.js";
import { levantar } from "./servidor.js";

const SECRETO = "secreto-interno-de-prueba";
const CLAVE_PLATAFORMA = "clave-plataforma-de-prueba";
const MAC = "AA:BB:CC:00:00:01";
const NODO = "AA:BB:CC:00:00:11";
const CLAVE = "c".repeat(64);

let base: Awaited<ReturnType<typeof crearBaseDePrueba>>;
let interna: Awaited<ReturnType<typeof levantar>>;
let broker: BrokerEnMarcha;
let plataforma: Plataforma;
let gateway: MqttClient;
const respuestas: { id: string; resultado: string }[] = [];

const abrirBroker = (puertoDispositivos = 0, puertoPlataforma = 0) =>
  iniciarBroker({
    config: {
      puertoDispositivos,
      puertoPlataforma,
      urlBackend: interna.url,
      secretoInterno: SECRETO,
      clavePlataforma: CLAVE_PLATAFORMA,
    },
    verificarGateway: crearVerificador({ urlBackend: interna.url, secretoInterno: SECRETO }),
    registrar: () => {},
  });

const abrirPlataforma = async (bd = base.bd) => {
  const nueva = conectarPlataforma({
    url: `mqtt://127.0.0.1:${broker.puertoPlataforma}`,
    clave: CLAVE_PLATAFORMA,
    bd,
    reconexionMs: 100,
    registrar: () => {},
  });
  await nueva.lista;
  return nueva;
};

async function abrirGateway() {
  const cliente = await mqtt.connectAsync(`mqtt://127.0.0.1:${broker.puertoDispositivos}`, {
    clientId: MAC,
    username: MAC,
    password: CLAVE,
    reconnectPeriod: 0,
  });
  cliente.on("message", (_tema, carga) => respuestas.push(JSON.parse(carga.toString())));
  await cliente.subscribeAsync(temaGateway(MAC, "respuesta"), { qos: 1 });
  return cliente;
}

beforeAll(async () => {
  base = await crearBaseDePrueba();
  const g = await base.bd.gateway.create({
    data: { mac: MAC, claveHash: resumen(CLAVE), estado: "aprobado" },
  });
  await base.bd.nodo.create({ data: { mac: NODO, codigo: "N1", gatewayId: g.id } });
  interna = await levantar(crearAppInterna({ bd: base.bd, secreto: SECRETO }));
  broker = await abrirBroker();
  plataforma = await abrirPlataforma();
  gateway = await abrirGateway();
}, 60_000);
afterAll(async () => {
  await gateway?.endAsync(true);
  await plataforma?.cerrar();
  await broker?.cerrar();
  await interna?.cerrar();
  await base?.destruir();
});

const idDe = (n: number) => `${prefijoId(NODO)}00000001-${String(n).padStart(8, "0")}`;
const publicar = (n: number, nodo = NODO) =>
  gateway.publishAsync(
    temaGateway(MAC, "eventos"),
    JSON.stringify({
      v: 1,
      id: idDe(n),
      nodo,
      tipo: "temperatura",
      valor: 5,
      ts: Math.floor(Date.now() / 1000),
      calidadReloj: "sincronizado",
      saturado: false,
    }),
    { qos: 1 },
  );

async function hasta(condicion: () => boolean | Promise<boolean>, ms = 8000) {
  const limite = Date.now() + ms;
  while (!(await condicion())) {
    if (Date.now() > limite) throw new Error("No ocurrió a tiempo");
    await new Promise((listo) => setTimeout(listo, 25));
  }
}
const respuestaA = async (n: number) => {
  await hasta(() => respuestas.some((r) => r.id === idDe(n)));
  return respuestas.find((r) => r.id === idDe(n));
};

test("el evento se guarda y el gateway recibe la respuesta", async () => {
  await publicar(1);
  expect(await respuestaA(1)).toEqual({ v: 1, id: idDe(1), resultado: "guardado" });
  // Cuando llega la respuesta, la fila ya existe.
  expect(await base.bd.evento.count({ where: { id: idDe(1) } })).toBe(1);
});

test("un rechazo también se responde", async () => {
  await publicar(2, "AA:BB:CC:00:00:99");
  expect(await respuestaA(2)).toMatchObject({ resultado: "rechazado" });
});

test("el estado y el last will quedan guardados", async () => {
  const estado = async () =>
    (await base.bd.gateway.findUniqueOrThrow({ where: { mac: MAC } })).ultimoEstado as {
      enLinea?: boolean;
    } | null;
  await gateway.publishAsync(temaGateway(MAC, "estado"), '{"v":1,"enLinea":false}', {
    qos: 1,
    retain: true,
  });
  await hasta(async () => (await estado())?.enLinea === false);
});

test("sin base de datos no hay respuesta; al volver, el reenvío se guarda", async () => {
  await plataforma.cerrar();
  const caida = crearBaseDeDatos("postgresql://nadie:nada@127.0.0.1:9/nada");
  plataforma = await abrirPlataforma(caida);
  await publicar(3);
  await new Promise((listo) => setTimeout(listo, 1500));
  expect(respuestas.some((r) => r.id === idDe(3))).toBe(false);

  await plataforma.cerrar();
  await caida.$disconnect();
  plataforma = await abrirPlataforma();
  await publicar(3);
  expect((await respuestaA(3))?.resultado).toBe("guardado");
}, 20_000);

test("tras reiniciar el broker, el backend se reconecta solo", async () => {
  const puertos = [broker.puertoDispositivos, broker.puertoPlataforma] as const;
  await gateway.endAsync(true);
  await broker.cerrar();
  await hasta(() => !plataforma.cliente.connected);
  broker = await abrirBroker(...puertos);
  await hasta(() => plataforma.cliente.connected);
  gateway = await abrirGateway();
  // Como haría el gateway: reintenta hasta recibir respuesta.
  await hasta(async () => {
    await publicar(4);
    await new Promise((listo) => setTimeout(listo, 200));
    return respuestas.some((r) => r.id === idDe(4));
  });
  expect(await base.bd.evento.count({ where: { id: idDe(4) } })).toBe(1);
}, 30_000);
