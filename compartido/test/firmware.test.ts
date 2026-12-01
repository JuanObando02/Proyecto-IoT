// El firmware repite en C++ valores del contrato: aquí se comprueba que no se
// separen del protocolo ni de `compartido`.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  esquemaEstado,
  LIMITES_VALOR,
  RANGO_TEMPERATURA,
  TIPOS_EVENTO,
  TS_MINIMO,
  validarEvento,
  VERSION_PROTOCOLO,
} from "../src/index.js";

const leer = (ruta: string) => readFileSync(new URL(`../../${ruta}`, import.meta.url), "utf8");
const cabecera = leer("firmware/comun/src/protocolo.h");
const documento = leer("docs/PROTOCOLO.md");

const constante = (nombre: string) => {
  const valor = new RegExp(`${nombre}(?:\\[\\])? = "?([^";]+?)(?:f|UL)?"?;`).exec(cabecera)?.[1];
  if (!valor) throw new Error(`No está ${nombre} en protocolo.h`);
  return valor;
};

describe("protocolo.h", () => {
  test.each(["UUID_SERVICIO", "UUID_DATOS", "UUID_CONFIRMACION", "UUID_RELOJ"])(
    "%s es uno de los del protocolo",
    (nombre) => {
      expect(documento).toContain(`\`${constante(nombre)}\``);
    },
  );

  test("versión, rango de temperatura y hora mínima", () => {
    expect(Number(constante("VERSION_REGISTRO"))).toBe(VERSION_PROTOCOLO);
    expect(Number(constante("TEMPERATURA_MINIMA"))).toBe(RANGO_TEMPERATURA.minimo);
    expect(Number(constante("TEMPERATURA_MAXIMA"))).toBe(RANGO_TEMPERATURA.maximo);
    expect(Number(constante("IMPACTO_UMBRAL_G"))).toBeGreaterThanOrEqual(
      LIMITES_VALOR.impacto.minimo,
    );
    expect(Number(constante("HORA_MINIMA"))).toBe(TS_MINIMO);
  });

  test("los tipos van numerados en el mismo orden", () => {
    const enumerado = /enum Tipo : uint8_t \{([^}]+)\}/.exec(cabecera)![1]!;
    const tipos = [...enumerado.matchAll(/(\w+) = (\d+)/g)].map((m) => [
      m[1]!.toLowerCase(),
      Number(m[2]),
    ]);
    expect(tipos).toEqual(TIPOS_EVENTO.map((tipo, i) => [tipo, i + 1]));
  });

  test("los límites de cada tipo", () => {
    const { temperatura, apertura, impacto, error_sensor } = LIMITES_VALOR;
    expect(cabecera).toContain(
      `case TEMPERATURA: return valor >= ${temperatura.minimo} && valor <= ${temperatura.maximo};`,
    );
    expect(cabecera).toContain(
      `case APERTURA: return valor >= ${apertura.minimo} && valor <= ${apertura.maximo};`,
    );
    expect(cabecera).toContain(
      `case IMPACTO: return valor >= ${impacto.minimo} && valor <= ${impacto.maximo};`,
    );
    expect([error_sensor.minimo, error_sensor.maximo]).toEqual([1, 3]);
  });
});

// Las pruebas del firmware exigen que genere exactamente estos mensajes.
describe("mensajes del gateway", () => {
  const ejemplo = (archivo: string) => leer(`firmware/pruebas/unitarias/ejemplos/${archivo}`);

  test("los eventos los acepta el backend", () => {
    const lineas = ejemplo("eventos.jsonl").trim().split("\n");
    const tipos = lineas.map((linea) => {
      const r = validarEvento(linea, 1_795_960_100);
      expect(r).toMatchObject({ ok: true });
      return r.ok && r.evento.tipo;
    });
    expect(tipos).toEqual([...TIPOS_EVENTO]);
  });

  test("el estado cumple el contrato", () => {
    expect(esquemaEstado.safeParse(JSON.parse(ejemplo("estado.json"))).success).toBe(true);
  });
});
