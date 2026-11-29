import { createHash, timingSafeEqual } from "node:crypto";

/** SHA-256 en hexadecimal; es lo único que se guarda de una clave de gateway. */
export function resumen(texto: string): string {
  return createHash("sha256").update(texto).digest("hex");
}

/** Compara en tiempo constante, sobre los resúmenes para igualar longitudes. */
export function iguales(a: string, b: string): boolean {
  return timingSafeEqual(Buffer.from(resumen(a), "hex"), Buffer.from(resumen(b), "hex"));
}

/**
 * Parte visible del resumen. El gateway muestra la misma por el monitor serie,
 * para comprobar qué clave se está aprobando.
 */
export function huella(claveHash: string): string {
  return claveHash.slice(0, 8);
}
