import { describe, expect, test } from "vitest";
import { MAXIMO_PAQUETE, VigilanteTamano } from "../src/limite.js";

/** Paquete MQTT con un cuerpo del tamaño dado. */
function paquete(largo: number): Buffer {
  const longitud: number[] = [];
  let resto = largo;
  do {
    const byte = resto % 128;
    resto = Math.floor(resto / 128);
    longitud.push(resto > 0 ? byte | 0x80 : byte);
  } while (resto > 0);
  return Buffer.concat([Buffer.from([0x30, ...longitud]), Buffer.alloc(largo, 0xff)]);
}

describe("VigilanteTamano", () => {
  test("admite hasta el máximo y corta el siguiente byte", () => {
    expect(new VigilanteTamano().admite(paquete(MAXIMO_PAQUETE))).toBe(true);
    expect(new VigilanteTamano().admite(paquete(MAXIMO_PAQUETE + 1))).toBe(false);
  });

  test("sigue el flujo aunque llegue byte a byte y con varios paquetes", () => {
    const vigilante = new VigilanteTamano();
    const flujo = Buffer.concat([paquete(0), paquete(300), paquete(0), paquete(5)]);
    for (const byte of flujo) expect(vigilante.admite(Uint8Array.of(byte))).toBe(true);
    expect(vigilante.admite(paquete(MAXIMO_PAQUETE + 1))).toBe(false);
  });

  test("rechaza una longitud de más de cuatro bytes", () => {
    expect(new VigilanteTamano().admite(Uint8Array.of(0x30, 0x80, 0x80, 0x80, 0x80))).toBe(false);
  });
});
