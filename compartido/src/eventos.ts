import { z } from "zod";
import { esquemaMac } from "./mac.js";
import { TIPOS_EVENTO, valorValido } from "./reglas.js";
import { VERSION_PROTOCOLO } from "./version.js";

export const CALIDADES_RELOJ = ["sincronizado", "estimado", "recepcion_gateway"] as const;
export type CalidadReloj = (typeof CALIDADES_RELOJ)[number];

/** 2020-01-01T00:00:00Z: una fecha anterior indica un reloj sin ajustar. */
export const TS_MINIMO = 1_577_836_800;
export const TOLERANCIA_FUTURO_S = 300;

const FORMATO_ID = /^[0-9a-f]{12}-[0-9a-f]{8}-[0-9a-f]{8}$/;
const LARGO_MAXIMO_ID_DEVUELTO = 100;

export const esquemaEvento = z.object({
  v: z.literal(VERSION_PROTOCOLO),
  id: z.string().regex(FORMATO_ID),
  nodo: esquemaMac,
  tipo: z.enum(TIPOS_EVENTO),
  valor: z.number(),
  ts: z.int(),
  calidadReloj: z.enum(CALIDADES_RELOJ),
  saturado: z.boolean(),
});
export type Evento = z.infer<typeof esquemaEvento>;

export const MOTIVOS_RECHAZO = [
  "formato",
  "version",
  "identificador",
  "fuera_de_rango",
  "reloj",
  "nodo_desconocido",
  "nodo_no_asignado",
  "colision",
] as const;
export type MotivoRechazo = (typeof MOTIVOS_RECHAZO)[number];

export const esquemaRespuesta = z.discriminatedUnion("resultado", [
  z.object({ v: z.literal(VERSION_PROTOCOLO), id: z.string(), resultado: z.literal("guardado") }),
  z.object({
    v: z.literal(VERSION_PROTOCOLO),
    id: z.string(),
    resultado: z.literal("rechazado"),
    motivo: z.enum(MOTIVOS_RECHAZO),
  }),
]);
export type Respuesta = z.infer<typeof esquemaRespuesta>;

export type ResultadoValidacion =
  | { ok: true; evento: Evento }
  /** `id` es `null` cuando no se puede responder al gateway. */
  | { ok: false; motivo: MotivoRechazo; id: string | null };

/** Prefijo que debe tener el `id` de los eventos de un nodo. */
export function prefijoId(macNodo: string): string {
  return macNodo.replaceAll(":", "").toLowerCase() + "-";
}

/**
 * Valida lo que se puede comprobar sin base de datos. Las comprobaciones de
 * nodo y de colisión las hace el backend.
 * `ahoraS` es la hora actual en segundos Unix.
 */
export function validarEvento(texto: string, ahoraS: number): ResultadoValidacion {
  let datos: unknown;
  try {
    datos = JSON.parse(texto);
  } catch {
    return { ok: false, motivo: "formato", id: null };
  }
  if (typeof datos !== "object" || datos === null || Array.isArray(datos)) {
    return { ok: false, motivo: "formato", id: null };
  }
  const campos = datos as Record<string, unknown>;
  const id =
    typeof campos.id === "string" && campos.id.length <= LARGO_MAXIMO_ID_DEVUELTO
      ? campos.id
      : null;
  const rechazar = (motivo: MotivoRechazo): ResultadoValidacion => ({ ok: false, motivo, id });

  if (typeof campos.v === "number" && campos.v !== VERSION_PROTOCOLO) return rechazar("version");

  const leido = esquemaEvento.safeParse(datos);
  if (!leido.success) {
    const soloElId = leido.error.issues.every((i) => i.path[0] === "id");
    return rechazar(soloElId && id !== null ? "identificador" : "formato");
  }
  const evento = leido.data;

  if (!evento.id.startsWith(prefijoId(evento.nodo))) return rechazar("identificador");
  if (evento.saturado && evento.tipo !== "impacto") return rechazar("formato");
  if (!valorValido(evento.tipo, evento.valor)) return rechazar("fuera_de_rango");
  if (evento.ts < TS_MINIMO || evento.ts > ahoraS + TOLERANCIA_FUTURO_S) return rechazar("reloj");

  return { ok: true, evento };
}

type Contenido = Pick<Evento, "nodo" | "tipo" | "valor" | "saturado">;

/**
 * Distingue un reenvío de una colisión de `id`. La hora no cuenta: un reenvío
 * puede traerla recalculada.
 */
export function mismoContenido(a: Contenido, b: Contenido): boolean {
  return a.nodo === b.nodo && a.tipo === b.tipo && a.valor === b.valor && a.saturado === b.saturado;
}
