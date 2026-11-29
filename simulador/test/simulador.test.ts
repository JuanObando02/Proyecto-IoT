import { esAlerta, valorValido } from "@iot/compartido";
import { describe, expect, test } from "vitest";
import { crearSensores } from "../src/sensores.js";

const NODO = "02:00:00:00:00:01";

/** Pseudoaleatorio con semilla, para que las pruebas sean repetibles. */
function sembrado(semilla = 7) {
  return () => {
    semilla = (semilla * 48271) % 2147483647;
    return (semilla - 1) / 2147483646;
  };
}

const muchas = (conAlertas: boolean) => {
  const leer = crearSensores({ conAlertas, azar: sembrado() });
  return Array.from({ length: 2000 }, () => leer(NODO)).flat();
};

describe("sensores simulados", () => {
  test("cada ciclo trae la temperatura y todo es un valor admitido", () => {
    for (const conAlertas of [false, true]) {
      const medidas = muchas(conAlertas);
      expect(medidas.filter((m) => m.tipo === "temperatura")).toHaveLength(2000);
      expect(medidas.filter((m) => !valorValido(m.tipo, m.valor))).toEqual([]);
    }
  });

  test("sin alertas, la temperatura se mantiene en rango", () => {
    const fuera = muchas(false).filter(
      (m) => m.tipo === "temperatura" && esAlerta(m.tipo, m.valor),
    );
    expect(fuera).toEqual([]);
  });

  test("con alertas, aparecen de los tres tipos", () => {
    const alertas = new Set(
      muchas(true)
        .filter((m) => esAlerta(m.tipo, m.valor))
        .map((m) => m.tipo),
    );
    expect([...alertas].sort()).toEqual(["apertura", "impacto", "temperatura"]);
  });
});
