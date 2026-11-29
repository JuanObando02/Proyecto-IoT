/** En qué situación está un monitoreo en un instante dado. */
import { sinDatosRecientes, type VistaResumen } from "@iot/compartido";

export type Situacion = "en-rango" | "fuera-de-rango" | "sin-datos" | "esperando" | "finalizado";

export const SITUACIONES: Record<
  Situacion,
  { texto: string; tono: "bien" | "mal" | "aviso" | "" }
> = {
  "en-rango": { texto: "En rango", tono: "bien" },
  "fuera-de-rango": { texto: "Fuera de rango", tono: "mal" },
  "sin-datos": { texto: "Sin datos recientes", tono: "aviso" },
  esperando: { texto: "Esperando lectura", tono: "" },
  finalizado: { texto: "Finalizado", tono: "" },
};

export function situacionDe({ monitoreo, temperatura }: VistaResumen, ahora: Date): Situacion {
  if (monitoreo.fin) return "finalizado";
  const referencia = new Date(temperatura?.medidoEn ?? monitoreo.inicio);
  if (sinDatosRecientes(referencia, ahora)) return "sin-datos";
  if (!temperatura) return "esperando";
  return temperatura.alerta ? "fuera-de-rango" : "en-rango";
}
