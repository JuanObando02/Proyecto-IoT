// CSV para abrir directamente en Excel con la configuración regional de
// Colombia: separado por «;», decimales con coma y UTF-8 con marca de orden.
import { type TipoEvento, type VistaEvento, ZONA_HORARIA } from "@iot/compartido";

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

const TIPOS: Record<TipoEvento, [nombre: string, unidad: string]> = {
  temperatura: ["temperatura", "°C"],
  apertura: ["apertura", "cm"],
  impacto: ["impacto", "g"],
  error_sensor: ["error de sensor", ""],
};

/** El valor de un error de sensor es el código del que falló. */
const SENSORES: Record<number, string> = { 1: "DHT22", 2: "MPU6050", 3: "HC-SR04" };

const CALIDADES = {
  sincronizado: "sincronizado",
  estimado: "estimado",
  recepcion_gateway: "hora de llegada al gateway",
} as const;

const partesDeFecha = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONA_HORARIA,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** `2026-11-29 10:00:00`, en hora de Colombia. */
function fecha(iso: string): string {
  const partes = Object.fromEntries(
    partesDeFecha.formatToParts(new Date(iso)).map((p) => [p.type, p.value]),
  );
  const { year, month, day, hour, minute, second } = partes;
  return `${year}-${month}-${day} ${hour}:${minute}:${second}`;
}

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
    fecha(e.medidoEn),
    tipo,
    String(e.valor).replace(".", ","),
    e.tipo === "error_sensor" ? (SENSORES[e.valor] ?? "") : unidad,
    e.alerta ? "sí" : "no",
    e.saturado ? "sí" : "no",
    CALIDADES[e.calidadReloj],
    texto(e.monitoreo?.pedido.codigo ?? ""),
    texto(e.monitoreo?.nevera.codigo ?? ""),
    texto(e.nodo.codigo),
    fecha(e.recibidoEn),
    e.id,
  ]);
}
