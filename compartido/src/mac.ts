import { z } from "zod";

const FORMATO_MAC = /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/;

/** MAC en el formato del protocolo: mayúsculas con dos puntos. */
export const esquemaMac = z.string().regex(FORMATO_MAC);

export function esMac(texto: string): boolean {
  return FORMATO_MAC.test(texto);
}

/** Para lo que escribe una persona o reporta una biblioteca: admite minúsculas y guiones. */
export function normalizarMac(texto: string): string | null {
  const mac = texto.trim().toUpperCase().replaceAll("-", ":");
  return esMac(mac) ? mac : null;
}
