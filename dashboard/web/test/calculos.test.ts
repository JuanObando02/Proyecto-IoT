import { SIN_DATOS_RECIENTES_S, type VistaEvento, type VistaResumen } from "@iot/compartido";
import { afterEach, describe, expect, test, vi } from "vitest";
import { consultaDe, cumple, unir } from "../src/datos";
import { situacionDe } from "../src/estado";
import { fechaHora, hace, inicioDeDia, valorDe } from "../src/formato";
import { dominio, marcas, masCercana, tramos } from "../src/grafica/escala";
import { ahora, ajustarReloj } from "../src/reloj";
import { evento, resumen } from "./ejemplos";

afterEach(() => vi.useRealTimers());

describe("fechas y valores", () => {
  test("siempre en hora de Colombia", () => {
    expect(fechaHora("2026-11-29T03:04:05Z")).toContain("28/11/2026");
    expect(fechaHora("2026-11-29T03:04:05Z")).toContain("22:04:05");
  });

  test("un día elegido empieza a medianoche de Colombia", () => {
    expect(inicioDeDia("2026-11-29")).toBe("2026-11-29T05:00:00.000Z");
    expect(inicioDeDia("2026-12-31", true)).toBe("2027-01-01T05:00:00.000Z");
  });

  test.each([
    [20, "hace un momento"],
    [150, "hace 2 min"],
    [3 * 3600, "hace 3 h"],
    [72 * 3600, "hace 3 días"],
  ])("hace %i segundos: %s", (segundos, texto) => {
    const instante = new Date("2026-11-29T12:00:00Z");
    expect(hace(new Date(instante.getTime() - segundos * 1000).toISOString(), instante)).toBe(
      texto,
    );
  });

  test.each([
    [{ tipo: "temperatura", valor: 5 }, "5,0 °C"],
    [{ tipo: "apertura", valor: 23.84 }, "23,84 cm"],
    [{ tipo: "impacto", valor: 16, saturado: true }, "16 g o más"],
    [{ tipo: "error_sensor", valor: 2 }, "MPU6050 (impactos)"],
  ] as const)("%j se lee «%s»", (cambios, texto) => {
    expect(valorDe(evento(cambios))).toBe(texto);
  });
});

describe("situación de un monitoreo", () => {
  const instante = new Date("2026-11-29T12:00:00Z");
  const hacia = (s: number) => new Date(instante.getTime() - s * 1000).toISOString();
  const con = (temperatura: VistaResumen["temperatura"], cambios = {}) =>
    situacionDe(resumen({ temperatura, monitoreo: { inicio: hacia(3600), ...cambios } }), instante);
  const lectura = (segundos: number, alerta = false) => ({
    valor: 5,
    alerta,
    medidoEn: hacia(segundos),
  });

  test("según la última lectura y su antigüedad", () => {
    expect(con(lectura(60))).toBe("en-rango");
    expect(con(lectura(60, true))).toBe("fuera-de-rango");
    expect(con(lectura(SIN_DATOS_RECIENTES_S + 1, true))).toBe("sin-datos");
    expect(con(null)).toBe("sin-datos");
    expect(con(null, { inicio: hacia(60) })).toBe("esperando");
    expect(con(lectura(9999), { fin: hacia(10) })).toBe("finalizado");
  });
});

describe("gráfica", () => {
  const lectura = (segundos: number, valor = 5) => ({
    t: segundos * 1000,
    valor,
    alerta: false,
  });

  test("el eje incluye siempre el rango objetivo, con aire", () => {
    expect(dominio([lectura(0, 5)])).toEqual([1, 9]);
    expect(dominio([lectura(0, -3.2), lectura(1, 14.5)])).toEqual([-5, 16]);
  });

  test("las marcas son números redondos dentro del eje", () => {
    expect(marcas(1, 9)).toEqual([2, 4, 6, 8]);
    expect(marcas(-5, 16)).toEqual([-5, 0, 5, 10, 15]);
  });

  test("la línea se parte donde faltan datos", () => {
    const hueco = SIN_DATOS_RECIENTES_S;
    const partes = tramos([
      lectura(0),
      lectura(120),
      lectura(120 + hueco),
      lectura(121 + 2 * hueco),
    ]);
    expect(partes.map((p) => p.length)).toEqual([3, 1]);
  });

  test("encuentra la lectura más cercana", () => {
    const lecturas = [lectura(0), lectura(100), lectura(400)];
    expect([-5, 60, 200, 900].map((s) => masCercana(lecturas, s * 1000))).toEqual([0, 1, 1, 2]);
  });
});

describe("eventos", () => {
  test("la consulta omite lo vacío", () => {
    expect(consultaDe({})).toBe("");
    expect(consultaDe({ monitoreoId: 3, alertas: "1" }, { limite: 5 })).toBe(
      "?monitoreoId=3&alertas=1&limite=5",
    );
  });

  test.each<[Parameters<typeof cumple>[1], boolean]>([
    [{}, true],
    [{ monitoreoId: 7 }, true],
    [{ monitoreoId: 8 }, false],
    [{ tipo: "temperatura" }, true],
    [{ tipo: "impacto" }, false],
    [{ alertas: "1" }, false],
    [{ desde: "2026-11-29T12:00:00.000Z" }, true],
    [{ hasta: "2026-11-29T12:00:00.000Z" }, false],
  ])("el filtro %j", (filtro, esperado) => {
    expect(cumple(evento({ medidoEn: "2026-11-29T12:00:00.000Z" }), filtro)).toBe(esperado);
  });

  test("al unir no se repiten y quedan del más reciente al más antiguo", () => {
    const e = (id: string, minuto: number): VistaEvento =>
      evento({ id, medidoEn: `2026-11-29T12:0${minuto}:00.000Z` });
    const unidos = unir([e("b", 2), e("a", 1)], [e("c", 2), e("a", 1), e("d", 3)]);
    expect(unidos.map((x) => x.id)).toEqual(["d", "c", "b", "a"]);
  });
});

describe("reloj del servidor", () => {
  test("corrige un equipo con la hora mal puesta", () => {
    vi.useFakeTimers({ now: new Date("2026-11-29T12:00:00Z") });
    ajustarReloj("Sun, 29 Nov 2026 13:00:00 GMT");
    expect(ahora().toISOString()).toBe("2026-11-29T13:00:00.000Z");
    // Una diferencia de segundos no se corrige, y sin cabecera nada cambia.
    ajustarReloj("Sun, 29 Nov 2026 12:00:03 GMT");
    ajustarReloj(null);
    expect(ahora().toISOString()).toBe("2026-11-29T12:00:00.000Z");
  });
});
