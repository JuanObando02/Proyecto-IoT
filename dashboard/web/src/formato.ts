/** Cómo se escriben fechas y valores. Siempre en hora de Colombia. */
import { type TipoEvento, type VistaEvento, ZONA_HORARIA } from "@iot/compartido";

/** Colombia no cambia de hora: sirve para convertir los días de los filtros. */
const DESFASE = "-05:00";

const fecha = (opciones: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("es-CO", { timeZone: ZONA_HORARIA, hourCycle: "h23", ...opciones });

const completa = fecha({
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});
const soloHora = fecha({ hour: "2-digit", minute: "2-digit" });
const diaYHora = fecha({ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export const fechaHora = (iso: string | number) => completa.format(new Date(iso));
export const horaCorta = (iso: string | number) => soloHora.format(new Date(iso));
export const diaHora = (iso: string | number) => diaYHora.format(new Date(iso));

export function hace(iso: string, ahora: Date): string {
  const minutos = Math.floor((ahora.getTime() - new Date(iso).getTime()) / 60_000);
  if (minutos < 1) return "hace un momento";
  if (minutos < 60) return `hace ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 48) return `hace ${horas} h`;
  return `hace ${Math.floor(horas / 24)} días`;
}

/** Inicio del día `AAAA-MM-DD`, o del siguiente. */
export function inicioDeDia(dia: string, siguiente = false): string {
  const momento = new Date(`${dia}T00:00:00${DESFASE}`);
  if (siguiente) momento.setUTCDate(momento.getUTCDate() + 1);
  return momento.toISOString();
}

const decimal = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });
const unDecimal = new Intl.NumberFormat("es-CO", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export const numero = (valor: number) => decimal.format(valor);
export const grados = (valor: number) => `${unDecimal.format(valor)} °C`;

export const NOMBRES_TIPO: Record<TipoEvento, string> = {
  temperatura: "Temperatura",
  apertura: "Apertura",
  impacto: "Impacto",
  error_sensor: "Error de sensor",
};

const SENSORES: Record<number, string> = {
  1: "DHT22 (temperatura)",
  2: "MPU6050 (impactos)",
  3: "HC-SR04 (aperturas)",
};

export function valorDe({
  tipo,
  valor,
  saturado,
}: Pick<VistaEvento, "tipo" | "valor" | "saturado">): string {
  if (tipo === "temperatura") return grados(valor);
  if (tipo === "apertura") return `${numero(valor)} cm`;
  if (tipo === "impacto") return `${numero(valor)} g${saturado ? " o más" : ""}`;
  return SENSORES[valor] ?? `Sensor ${valor}`;
}

/** Aviso cuando la hora del evento no es la que midió el nodo. */
export function notaDeReloj({ calidadReloj }: VistaEvento): string | null {
  if (calidadReloj === "estimado") return "hora estimada";
  if (calidadReloj === "recepcion_gateway") return "hora de llegada";
  return null;
}
