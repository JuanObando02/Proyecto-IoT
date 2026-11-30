import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { CABECERA_SECRETO_INTERNO } from "@iot/compartido";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { crearVerificador } from "../src/backend.js";
import { leerConfig } from "../src/config.js";

const SECRETO = "secreto-interno-de-prueba";
const MAC = "AA:BB:CC:DD:EE:FF";
let servidor: Server;
let urlBackend: string;

beforeAll(async () => {
  // Backend simulado: el comportamiento depende de la clave recibida.
  servidor = createServer((peticion, respuesta) => {
    let texto = "";
    peticion.on("data", (trozo) => (texto += trozo));
    peticion.on("end", () => {
      if (peticion.headers[CABECERA_SECRETO_INTERNO] !== SECRETO) {
        return respuesta.writeHead(401).end();
      }
      if (peticion.url !== "/interno/mqtt/auth") return respuesta.writeHead(404).end();
      const { clave } = JSON.parse(texto);
      if (clave === "lenta") return;
      if (clave === "rara") return respuesta.end('{"ok":true}');
      respuesta.end(JSON.stringify({ aprobado: clave === "buena" }));
    });
  });
  await new Promise<void>((listo) => servidor.listen(0, "127.0.0.1", () => listo()));
  urlBackend = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
});
afterAll(() => {
  servidor.closeAllConnections();
  servidor.close();
});

const verificar = (clave: string, secretoInterno = SECRETO) =>
  crearVerificador({ urlBackend, secretoInterno, esperaMaximaMs: 200 })(MAC, clave);

describe("verificador contra el backend", () => {
  test("devuelve lo que responde el backend", async () => {
    await expect(verificar("buena")).resolves.toBe(true);
    await expect(verificar("mala")).resolves.toBe(false);
  });

  test.each([
    ["el secreto es incorrecto", "buena", "otro-secreto-cualquiera"],
    ["la respuesta no tiene el formato", "rara", SECRETO],
    ["tarda demasiado", "lenta", SECRETO],
  ])("lanza un error si %s", async (_caso, clave, secreto) => {
    await expect(verificar(clave, secreto)).rejects.toThrow();
  });
});

describe("configuración", () => {
  const completa = { INTERNO_SECRETO: SECRETO, MQTT_PLATAFORMA_CLAVE: "c".repeat(16) };

  test("usa los puertos y la dirección por defecto", () => {
    expect(leerConfig(completa)).toMatchObject({
      puertoDispositivos: 1883,
      puertoPlataforma: 1884,
      urlBackend: "http://dashboard:3001",
    });
  });

  test("el monitor solo existe si se define su clave", () => {
    expect(leerConfig({ ...completa, MQTT_MONITOR_CLAVE: "" }).claveMonitor).toBeUndefined();
    const clave = "m".repeat(16);
    expect(leerConfig({ ...completa, MQTT_MONITOR_CLAVE: clave }).claveMonitor).toBe(clave);
  });

  test.each([
    { ...completa, MQTT_MONITOR_CLAVE: "corta" },
    { ...completa, INTERNO_SECRETO: "corto" },
    { ...completa, MQTT_PLATAFORMA_CLAVE: undefined },
    { ...completa, MQTT_PUERTO_DISPOSITIVOS: "abc" },
    { ...completa, BACKEND_URL: "dashboard:3001" },
  ])("no arranca con %j", (entorno) => {
    expect(() => leerConfig(entorno)).toThrow();
  });
});
