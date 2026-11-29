import { connect as conectarTcp } from "node:net";
import { FILTRO_ESTADO, FILTRO_EVENTOS, temaGateway } from "@iot/compartido";
import mqtt, { type IClientOptions, type MqttClient } from "mqtt";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { iniciarBroker, type BrokerEnMarcha } from "../src/broker.js";

const A = "AA:AA:AA:AA:AA:AA";
const B = "BB:BB:BB:BB:BB:BB";
const PENDIENTE = "CC:CC:CC:CC:CC:CC";
const CLAVES: Record<string, string> = { [A]: "a".repeat(64), [B]: "b".repeat(64) };
const CLAVE_PLATAFORMA = "clave-plataforma-de-prueba";

let broker: BrokerEnMarcha;
let backendCaido = false;
let consultas: string[] = [];
const abiertos: MqttClient[] = [];

beforeAll(async () => {
  broker = await iniciarBroker({
    config: {
      puertoDispositivos: 0,
      puertoPlataforma: 0,
      urlBackend: "http://sin-uso",
      secretoInterno: "sin-uso-en-esta-prueba",
      clavePlataforma: CLAVE_PLATAFORMA,
    },
    verificarGateway: async (mac, clave) => {
      consultas.push(mac);
      if (backendCaido) throw new Error("sin conexión");
      return CLAVES[mac] === clave;
    },
    registrar: () => {},
  });
});
afterEach(async () => {
  await Promise.all(abiertos.splice(0).map((c) => c.endAsync(true)));
  backendCaido = false;
  consultas = [];
});
afterAll(() => broker.cerrar());

async function conectar(puerto: number, opciones: IClientOptions) {
  const cliente = await mqtt.connectAsync(`mqtt://127.0.0.1:${puerto}`, {
    reconnectPeriod: 0,
    connectTimeout: 3000,
    ...opciones,
  });
  cliente.on("error", () => {});
  abiertos.push(cliente);
  return cliente;
}
const gateway = (mac: string, opciones: IClientOptions = {}) =>
  conectar(broker.puertoDispositivos, {
    clientId: mac,
    username: mac,
    password: CLAVES[mac] ?? "c".repeat(64),
    ...opciones,
  });
const credencialesPlataforma = {
  clientId: "plataforma",
  username: "plataforma",
  password: CLAVE_PLATAFORMA,
};
const plataforma = () => conectar(broker.puertoPlataforma, credencialesPlataforma);

/** Junta lo que reciba un cliente. */
function buzon(cliente: MqttClient) {
  const mensajes: { tema: string; texto: string; retenido: boolean }[] = [];
  cliente.on("message", (tema, carga, paquete) =>
    mensajes.push({ tema, texto: carga.toString(), retenido: paquete.retain }),
  );
  return mensajes;
}
const suscribir = (cliente: MqttClient, filtro: string) =>
  cliente.subscribeAsync(filtro, { qos: 1 }).then(
    (concedidas) => concedidas.every((c) => c.qos !== 128),
    () => false,
  );
const cierre = (cliente: MqttClient) =>
  new Promise<void>((listo) => cliente.once("close", () => listo()));
const pausa = (ms = 150) => new Promise((listo) => setTimeout(listo, ms));

async function plataformaEscuchando() {
  const cliente = await plataforma();
  const mensajes = buzon(cliente);
  await suscribir(cliente, FILTRO_EVENTOS);
  await suscribir(cliente, FILTRO_ESTADO);
  return { cliente, mensajes };
}

describe("autenticación", () => {
  test("entra un gateway aprobado y la plataforma por su entrada", async () => {
    await expect(gateway(A)).resolves.toBeDefined();
    await expect(plataforma()).resolves.toBeDefined();
  });

  test("clave incorrecta o gateway no aprobado: CONNACK 5", async () => {
    await expect(gateway(A, { password: CLAVES[B]! })).rejects.toMatchObject({ code: 5 });
    await expect(gateway(PENDIENTE)).rejects.toMatchObject({ code: 5 });
  });

  test("sin credenciales no entra nadie", async () => {
    await expect(conectar(broker.puertoDispositivos, {})).rejects.toMatchObject({ code: 5 });
  });

  test("el client ID debe ser la MAC, y no se llega a consultar al backend", async () => {
    await expect(gateway(A, { clientId: "otro" })).rejects.toMatchObject({ code: 5 });
    expect(consultas).toEqual([]);
  });

  test("backend caído: CONNACK 3 para que reintente", async () => {
    backendCaido = true;
    await expect(gateway(A)).rejects.toMatchObject({ code: 3 });
  });

  test("la plataforma no entra por internet ni un gateway por la entrada interna", async () => {
    await expect(conectar(broker.puertoDispositivos, credencialesPlataforma)).rejects.toMatchObject(
      { code: 5 },
    );
    await expect(
      conectar(broker.puertoPlataforma, { clientId: A, username: A, password: CLAVES[A]! }),
    ).rejects.toMatchObject({ code: 5 });
  });

  test("un intento fallido con la MAC ajena no desconecta al gateway legítimo", async () => {
    const legitimo = await gateway(A);
    await expect(gateway(A, { password: CLAVES[B]! })).rejects.toMatchObject({ code: 5 });
    await pausa();
    expect(legitimo.connected).toBe(true);
  });
});

describe("temas", () => {
  test("ida de un evento y vuelta de la respuesta", async () => {
    const { cliente: backend, mensajes } = await plataformaEscuchando();
    const equipo = await gateway(A);
    const recibidos = buzon(equipo);
    expect(await suscribir(equipo, temaGateway(A, "respuesta"))).toBe(true);

    await equipo.publishAsync(temaGateway(A, "eventos"), "evento", { qos: 1 });
    await backend.publishAsync(temaGateway(A, "respuesta"), "respuesta", { qos: 1 });
    await pausa();

    expect(mensajes.map((m) => m.texto)).toEqual(["evento"]);
    expect(recibidos.map((m) => m.texto)).toEqual(["respuesta"]);
  });

  test("la configuración retenida llega al suscribirse", async () => {
    const backend = await plataforma();
    await backend.publishAsync(temaGateway(B, "config"), "config", { qos: 1, retain: true });

    const equipo = await gateway(B);
    const recibidos = buzon(equipo);
    await suscribir(equipo, temaGateway(B, "config"));
    await pausa();

    expect(recibidos).toEqual([
      { tema: temaGateway(B, "config"), texto: "config", retenido: true },
    ]);
  });

  test.each([
    ["el tema de otro gateway", temaGateway(B, "eventos"), "x", false],
    ["su propia configuración", temaGateway(A, "config"), "x", false],
    ["un evento retenido", temaGateway(A, "eventos"), "x", true],
    ["más de 2048 bytes", temaGateway(A, "eventos"), "x".repeat(2049), false],
    ["un tema interno", "iot/v1/interno/desconectar", "x", false],
  ])("un gateway que publica en %s es desconectado", async (_caso, tema, carga, retain) => {
    const { mensajes } = await plataformaEscuchando();
    const equipo = await gateway(A);
    const cerrado = cierre(equipo);
    equipo.publish(tema, carga, { qos: 1, retain });
    await cerrado;
    await pausa();
    expect(mensajes.filter((m) => m.texto === carga)).toEqual([]);
  });

  test.each([temaGateway(B, "respuesta"), temaGateway(B, "config"), "#", "iot/#", "$SYS/#"])(
    "un gateway no puede suscribirse a %s",
    async (filtro) => {
      expect(await suscribir(await gateway(A), filtro)).toBe(false);
    },
  );

  test("la plataforma solo se suscribe a los filtros del protocolo", async () => {
    expect(await suscribir(await plataforma(), "#")).toBe(false);
  });

  test("el last will propio llega; el dirigido a otro gateway, no", async () => {
    const { mensajes } = await plataformaEscuchando();
    const will = (tema: string) => ({
      will: { topic: tema, payload: Buffer.from("caido"), qos: 1 as const, retain: true },
    });
    const propio = await gateway(A, will(temaGateway(A, "estado")));
    const ajeno = await gateway(B, will(temaGateway(A, "eventos")));
    // Cortar sin DISCONNECT para que el broker publique el will.
    propio.stream.destroy();
    ajeno.stream.destroy();
    await pausa(300);
    expect(mensajes.filter((m) => m.texto === "caido").map((m) => m.tema)).toEqual([
      temaGateway(A, "estado"),
    ]);
  });
});

test("corta un paquete gigante antes de autenticar", async () => {
  const socket = conectarTcp(broker.puertoDispositivos, "127.0.0.1");
  socket.on("error", () => {});
  const cerrado = new Promise<void>((listo) => socket.once("close", () => listo()));
  // CONNECT que declara 1 000 000 de bytes.
  socket.write(Buffer.from([0x10, 0xc0, 0x84, 0x3d]));
  await cerrado;
});
