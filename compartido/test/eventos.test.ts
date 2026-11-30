import { describe, expect, test } from "vitest";
import {
  esAlerta,
  esquemaRespuesta,
  mismoContenido,
  TOLERANCIA_FUTURO_S,
  TS_MINIMO,
  validarEvento,
  type Evento,
} from "../src/index.js";

const AHORA = 1_795_960_000;
const base: Evento = {
  v: 1,
  id: "a1b2c3d4e5f6-1a2b3c4d-00000001",
  nodo: "A1:B2:C3:D4:E5:F6",
  tipo: "temperatura",
  valor: 5.4,
  ts: AHORA,
  calidadReloj: "sincronizado",
  saturado: false,
};
const validar = (cambios: Record<string, unknown> = {}) =>
  validarEvento(JSON.stringify({ ...base, ...cambios }), AHORA);
const motivo = (cambios: Record<string, unknown>) => {
  const r = validar(cambios);
  return r.ok ? "aceptado" : r.motivo;
};

describe("validarEvento", () => {
  test("acepta el ejemplo del protocolo", () => {
    expect(validar()).toEqual({ ok: true, evento: base });
  });

  test.each([
    ["temperatura", -40, 80],
    ["apertura", 0, 500],
    ["impacto", 3, 28],
    ["error_sensor", 1, 3],
  ])("límites incluidos de %s", (tipo, minimo, maximo) => {
    expect(motivo({ tipo, valor: minimo })).toBe("aceptado");
    expect(motivo({ tipo, valor: maximo })).toBe("aceptado");
    expect(motivo({ tipo, valor: minimo - 0.01 })).toBe("fuera_de_rango");
    expect(motivo({ tipo, valor: maximo + 0.01 })).toBe("fuera_de_rango");
  });

  test("el código de error de sensor debe ser entero", () => {
    expect(motivo({ tipo: "error_sensor", valor: 1.5 })).toBe("fuera_de_rango");
  });

  test("límites de la hora", () => {
    expect(motivo({ ts: TS_MINIMO })).toBe("aceptado");
    expect(motivo({ ts: TS_MINIMO - 1 })).toBe("reloj");
    expect(motivo({ ts: AHORA + TOLERANCIA_FUTURO_S })).toBe("aceptado");
    expect(motivo({ ts: AHORA + TOLERANCIA_FUTURO_S + 1 })).toBe("reloj");
  });

  test("saturado solo en impactos", () => {
    expect(motivo({ tipo: "impacto", valor: 16, saturado: true })).toBe("aceptado");
    expect(motivo({ saturado: true })).toBe("formato");
  });

  test.each([
    [{ v: 2 }, "version"],
    [{ id: "abc" }, "identificador"],
    [{ id: "ffffffffffff-1a2b3c4d-00000001" }, "identificador"],
    [{ valor: "5.4" }, "formato"],
    [{ valor: null }, "formato"],
    [{ ts: 1.5 }, "formato"],
    [{ nodo: "a1:b2:c3:d4:e5:f6" }, "formato"],
    [{ tipo: "humedad" }, "formato"],
    [{ calidadReloj: undefined }, "formato"],
  ])("rechaza %j como %s", (cambios, esperado) => {
    expect(motivo(cambios)).toBe(esperado);
  });

  test("devuelve el id para poder responder, aunque esté mal formado", () => {
    expect(validar({ id: "abc" })).toMatchObject({ ok: false, id: "abc" });
    expect(validar({ valor: "x" })).toMatchObject({ ok: false, id: base.id });
  });

  test.each(["no es json", "null", "[]", "5", '{"v":1}', '{"id":7}'])(
    "sin id no hay a quién responder: %s",
    (texto) => {
      expect(validarEvento(texto, AHORA)).toEqual({ ok: false, motivo: "formato", id: null });
    },
  );

  test("no devuelve un id desmesurado", () => {
    expect(validar({ id: "a".repeat(101) })).toMatchObject({ ok: false, id: null });
  });
});

describe("reglas", () => {
  test("la temperatura alerta fuera de 2 a 8 °C", () => {
    expect([1.9, 2, 5, 8, 8.1].map((v) => esAlerta("temperatura", v))).toEqual([
      true,
      false,
      false,
      false,
      true,
    ]);
  });

  test("aperturas, impactos y errores siempre alertan", () => {
    expect(esAlerta("apertura", 20)).toBe(true);
    expect(esAlerta("impacto", 3)).toBe(true);
    expect(esAlerta("error_sensor", 1)).toBe(true);
  });

  test("un reenvío con otra hora no es colisión; otro valor sí", () => {
    expect(mismoContenido(base, { ...base, ts: AHORA - 60 } as Evento)).toBe(true);
    expect(mismoContenido(base, { ...base, valor: 5.5 })).toBe(false);
  });

  test("un rechazo exige motivo", () => {
    const respuesta = { v: 1, id: base.id, resultado: "rechazado" };
    expect(esquemaRespuesta.safeParse(respuesta).success).toBe(false);
    expect(esquemaRespuesta.safeParse({ ...respuesta, motivo: "colision" }).success).toBe(true);
  });
});
