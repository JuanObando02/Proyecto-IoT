// El broker real autenticando contra el backend real.
import { CABECERA_SECRETO_INTERNO, RUTA_AUTENTICACION_MQTT } from "@iot/compartido";
import mqtt from "mqtt";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { crearVerificador } from "../../../broker/src/backend.js";
import { iniciarBroker, type BrokerEnMarcha } from "../../../broker/src/broker.js";
import { huella, resumen } from "../src/claves.js";
import { crearAppInterna } from "../src/http/interna.js";
import { crearAppPublica } from "../src/http/publica.js";
import { sinMensajeria } from "../src/mensajeria.js";
import { crearBaseDePrueba } from "./base.js";
import { entrarComoOperador, levantar, SESION } from "./servidor.js";

const SECRETO = "secreto-interno-de-prueba";
const MAC = "C8:2E:18:5F:5D:08";
const CLAVE = "c".repeat(64);

let base: Awaited<ReturnType<typeof crearBaseDePrueba>>;
let publica: Awaited<ReturnType<typeof levantar>>;
let interna: Awaited<ReturnType<typeof levantar>>;
const brokers: BrokerEnMarcha[] = [];

async function brokerCon(secretoInterno: string) {
  const broker = await iniciarBroker({
    config: {
      puertoDispositivos: 0,
      puertoPlataforma: 0,
      urlBackend: interna.url,
      secretoInterno,
      clavePlataforma: "clave-plataforma-de-prueba",
    },
    verificarGateway: crearVerificador({ urlBackend: interna.url, secretoInterno }),
    registrar: () => {},
  });
  brokers.push(broker);
  return broker;
}

beforeAll(async () => {
  base = await crearBaseDePrueba();
  interna = await levantar(crearAppInterna({ bd: base.bd, secreto: SECRETO }));
  publica = await levantar(
    crearAppPublica({
      bd: base.bd,
      mensajeria: sinMensajeria,
      sesion: SESION,
      registrar: () => {},
    }),
  );
  await entrarComoOperador(base.bd, publica);
}, 60_000);
afterAll(async () => {
  await Promise.all(brokers.map((b) => b.cerrar()));
  await publica?.cerrar();
  await interna?.cerrar();
  await base?.destruir();
});

/** Código de CONNACK, o 0 si conectó. */
async function conectar(broker: BrokerEnMarcha, clave = CLAVE) {
  try {
    const cliente = await mqtt.connectAsync(`mqtt://127.0.0.1:${broker.puertoDispositivos}`, {
      clientId: MAC,
      username: MAC,
      password: clave,
      reconnectPeriod: 0,
    });
    await cliente.endAsync();
    return 0;
  } catch (error) {
    return (error as { code: number }).code;
  }
}

test("registro, aprobación, conexión y baja", async () => {
  const broker = await brokerCon(SECRETO);

  await publica.pedir("/api/gateways/registro", { cuerpo: { mac: MAC, clave: CLAVE } });
  expect(await conectar(broker)).toBe(5);

  const { cuerpo } = await publica.pedir("/api/gateways");
  const { id } = cuerpo.gateways[0];
  await publica.pedir(`/api/gateways/${id}/aprobar`, {
    cuerpo: { huella: huella(resumen(CLAVE)) },
  });
  expect(await conectar(broker)).toBe(0);
  expect(await conectar(broker, "d".repeat(64))).toBe(5);

  await publica.pedir(`/api/gateways/${id}/desactivar`, { cuerpo: {} });
  expect(await conectar(broker)).toBe(5);
});

test("con el secreto interno equivocado el broker responde «no disponible»", async () => {
  expect(await conectar(await brokerCon("otro-secreto-cualquiera"))).toBe(3);
});

describe("puerto interno", () => {
  const consultar = (cuerpo: unknown, secreto = SECRETO) =>
    interna.pedir(RUTA_AUTENTICACION_MQTT, {
      cuerpo,
      cabeceras: { [CABECERA_SECRETO_INTERNO]: secreto },
    });

  test("exige el secreto antes de leer nada", async () => {
    expect((await consultar({ mac: MAC, clave: CLAVE }, "malo")).codigo).toBe(401);
    expect((await interna.pedir(RUTA_AUTENTICACION_MQTT, { cuerpo: "{no" })).codigo).toBe(401);
  });

  test("responde falso a un gateway desconocido y 400 a un cuerpo inválido", async () => {
    expect(await consultar({ mac: "00:00:00:00:00:01", clave: CLAVE })).toEqual({
      codigo: 200,
      cuerpo: { aprobado: false },
    });
    expect((await consultar({ mac: "x" })).codigo).toBe(400);
  });

  test("no existe en el puerto público", async () => {
    const r = await publica.pedir(RUTA_AUTENTICACION_MQTT, {
      cuerpo: { mac: MAC, clave: CLAVE },
      cabeceras: { [CABECERA_SECRETO_INTERNO]: SECRETO },
    });
    expect(r.codigo).toBe(404);
  });
});
