// CSV para abrir directamente en Excel con la configuración regional de
// Colombia: separado por «;», decimales con coma y UTF-8 con marca de orden.
import type { VistaEvento } from "@iot/compartido";
import { fechaEnColombia, SENSORES, TIPOS } from "./formato.js";

const COLUMNAS = [
  "fecha",
  "tipo",
  "valor",
  "unidad",
  "alerta",
  "saturado",
  "calidad del reloj",
  "pedido",
  "nevera",
  "nodo",
  "recibido",
  "id",
];

const CALIDADES = {
  sincronizado: "sincronizado",
  estimado: "estimado",
  recepcion_gateway: "hora de llegada al gateway",
} as const;

/**
 * Un texto escrito por una persona. Si Excel pudiera tomarlo como fórmula se le
 * antepone un apóstrofo.
 */
function texto(valor: string): string {
  const seguro = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
  return /[";\r\n]/.test(seguro) ? `"${seguro.replaceAll('"', '""')}"` : seguro;
}

const linea = (celdas: string[]) => celdas.join(";") + "\r\n";

export const ENCABEZADO_CSV = "﻿" + linea(COLUMNAS);

export function lineaCsv(e: VistaEvento): string {
  const [tipo, unidad] = TIPOS[e.tipo];
  return linea([
    fechaEnColombia(e.medidoEn),
    tipo,
    String(e.valor).replace(".", ","),
    e.tipo === "error_sensor" ? (SENSORES[e.valor] ?? "") : unidad,
    e.alerta ? "sí" : "no",
    e.saturado ? "sí" : "no",
    CALIDADES[e.calidadReloj],
    texto(e.monitoreo?.pedido.codigo ?? ""),
    texto(e.monitoreo?.nevera.codigo ?? ""),
    texto(e.nodo.codigo),
    fechaEnColombia(e.recibidoEn),
    e.id,
  ]);
}
