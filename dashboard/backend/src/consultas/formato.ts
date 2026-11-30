/** Cómo se escriben los datos fuera de la web: CSV y correos. */
import { type TipoEvento, ZONA_HORARIA } from "@iot/compartido";

export const TIPOS: Record<TipoEvento, [nombre: string, unidad: string]> = {
  temperatura: ["temperatura", "°C"],
  apertura: ["apertura", "cm"],
  impacto: ["impacto", "g"],
  error_sensor: ["error de sensor", ""],
};

/** El valor de un error de sensor es el código del que falló. */
export const SENSORES: Record<number, string> = { 1: "DHT22", 2: "MPU6050", 3: "HC-SR04" };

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
export function fechaEnColombia(iso: string | Date): string {
  const partes = Object.fromEntries(
    partesDeFecha.formatToParts(new Date(iso)).map((p) => [p.type, p.value]),
  );
  const { year, month, day, hour, minute, second } = partes;
  return `${year}-${month}-${day} ${hour}:${minute}:${second}`;
}
