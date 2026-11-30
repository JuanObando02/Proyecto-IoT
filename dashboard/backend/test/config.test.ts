import { describe, expect, test } from "vitest";
import { leerConfig } from "../src/config.js";

const completa = {
  DATABASE_URL: "postgresql://x",
  INTERNO_SECRETO: "i".repeat(16),
  SESION_SECRETO: "s".repeat(32),
  OPERADOR_CLAVE: "o".repeat(12),
  MQTT_PLATAFORMA_CLAVE: "m".repeat(16),
};

describe("configuración", () => {
  test("valores por defecto", () => {
    expect(leerConfig(completa)).toMatchObject({
      puerto: 3000,
      puertoInterno: 3001,
      cookieSegura: false,
      operador: { usuario: "operador" },
      urlMqtt: "mqtt://broker:1884",
    });
    expect(leerConfig({ ...completa, NODE_ENV: "production" }).cookieSegura).toBe(true);
  });

  test("el correo es opcional y, con clave, exige remitente", () => {
    expect(leerConfig(completa)).toMatchObject({ correo: undefined, nombreApp: "FríoTrack" });
    const conClave = { ...completa, RESEND_API_KEY: "re_x" };
    expect(() => leerConfig(conClave)).toThrow("CORREO_REMITENTE");
    expect(
      leerConfig({ ...conClave, CORREO_REMITENTE: "a@b.co", URL_WEB: "https://w.co" }),
    ).toMatchObject({ correo: { claveApi: "re_x", remitente: "a@b.co" }, urlWeb: "https://w.co" });
    expect(() => leerConfig({ ...completa, URL_WEB: "w.co" })).toThrow("URL_WEB");
  });

  test.each([
    "DATABASE_URL",
    "INTERNO_SECRETO",
    "SESION_SECRETO",
    "OPERADOR_CLAVE",
    "MQTT_PLATAFORMA_CLAVE",
  ] as const)("sin %s no arranca", (variable) => {
    expect(() => leerConfig({ ...completa, [variable]: undefined })).toThrow(variable);
  });

  test.each([
    [{ SESION_SECRETO: "s".repeat(31) }],
    [{ OPERADOR_CLAVE: "corta" }],
    [{ OPERADOR_USUARIO: "con espacio" }],
    [{ PUERTO: "0.5" }],
    [{ MQTT_URL: "http://broker" }],
  ])("rechaza %j", (cambios) => {
    expect(() => leerConfig({ ...completa, ...cambios })).toThrow();
  });
});
