import { describe, expect, test } from "vitest";
import {
  analizarTema,
  esquemaConfig,
  esquemaEstado,
  esquemaRegistro,
  MAXIMO_NODOS_POR_GATEWAY,
  normalizarMac,
  temaGateway,
} from "../src/index.js";

const MAC = "AA:BB:CC:DD:EE:FF";
const CLAVE = "0123456789abcdef".repeat(4);

describe("MAC", () => {
  test("normaliza minúsculas, guiones y espacios", () => {
    expect(normalizarMac(" aa-bb-cc-dd-ee-ff ")).toBe(MAC);
  });
  test.each(["", "AA:BB:CC:DD:EE", "AABBCCDDEEFF", "GG:BB:CC:DD:EE:FF"])("rechaza %j", (texto) => {
    expect(normalizarMac(texto)).toBeNull();
  });
});

describe("temas", () => {
  test("construye y analiza", () => {
    const tema = temaGateway(MAC, "eventos");
    expect(tema).toBe(`iot/v1/gateways/${MAC}/eventos`);
    expect(analizarTema(tema)).toEqual({ mac: MAC, canal: "eventos" });
  });

  test.each([
    `iot/v1/gateways/${MAC}`,
    `iot/v1/gateways/${MAC}/otro`,
    `iot/v1/gateways/${MAC}/eventos/mas`,
    `iot/v2/gateways/${MAC}/eventos`,
    "iot/v1/gateways/+/eventos",
    "iot/v1/gateways/#",
  ])("no reconoce %s", (tema) => {
    expect(analizarTema(tema)).toBeNull();
  });
});

describe("registro", () => {
  test("normaliza MAC y clave", () => {
    const r = esquemaRegistro.parse({ mac: MAC.toLowerCase(), clave: CLAVE.toUpperCase() });
    expect(r).toEqual({ mac: MAC, clave: CLAVE });
  });

  test.each([
    { mac: "x", clave: CLAVE },
    { mac: MAC, clave: CLAVE.slice(1) },
    { mac: MAC, clave: CLAVE, firmware: "" },
    { mac: MAC, clave: CLAVE, firmware: "v".repeat(21) },
    {},
  ])("rechaza %j", (cuerpo) => {
    expect(esquemaRegistro.safeParse(cuerpo).success).toBe(false);
  });
});

describe("configuración y estado", () => {
  test("limita los nodos por gateway", () => {
    const nodos = Array.from({ length: MAXIMO_NODOS_POR_GATEWAY }, () => ({
      mac: MAC,
      codigo: "NEV-01",
    }));
    expect(esquemaConfig.safeParse({ v: 1, nodos }).success).toBe(true);
    expect(esquemaConfig.safeParse({ v: 1, nodos: [...nodos, nodos[0]] }).success).toBe(false);
  });

  test("acepta el estado completo y el last will", () => {
    const estado = {
      v: 1,
      enLinea: true,
      firmware: "1.0.0",
      uptimeS: 10,
      rssiWifi: -61,
      cola: 0,
      memoriaLibre: 120000,
      hora: "ntp",
      nodosNoVistos: [],
    };
    expect(esquemaEstado.safeParse(estado).success).toBe(true);
    expect(esquemaEstado.safeParse({ v: 1, enLinea: false }).success).toBe(true);
    expect(esquemaEstado.safeParse({ v: 1, enLinea: true }).success).toBe(false);
  });
});
