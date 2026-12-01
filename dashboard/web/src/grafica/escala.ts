/** Cálculos de la gráfica de temperatura, separados del dibujo. */
import { RANGO_TEMPERATURA, type RangoTemperatura, SIN_DATOS_RECIENTES_S } from "@iot/compartido";

export interface Lectura {
  t: number;
  valor: number;
  alerta: boolean;
}

/** Un paso «redondo» que dé unas pocas marcas en el eje. */
export function marcas(minimo: number, maximo: number, cuantas = 6): number[] {
  const bruto = (maximo - minimo) / cuantas;
  const paso = [1, 2, 5, 10, 20, 50].find((p) => p >= bruto) ?? 100;
  const primera = Math.ceil(minimo / paso) * paso;
  return Array.from(
    { length: Math.floor((maximo - primera) / paso) + 1 },
    (_nada, i) => primera + i * paso,
  );
}

/** El eje vertical siempre muestra el rango completo, con un grado de aire. */
export function dominio(
  lecturas: Lectura[],
  rango: RangoTemperatura = RANGO_TEMPERATURA,
): [number, number] {
  const valores = lecturas.map((l) => l.valor);
  const minimo = Math.min(rango.minimo, ...valores);
  const maximo = Math.max(rango.maximo, ...valores);
  return [Math.floor(minimo - 1), Math.ceil(maximo + 1)];
}

/**
 * Parte la serie donde falten datos: una línea que cruzara el hueco inventaría
 * temperaturas que nadie midió.
 */
export function tramos(lecturas: Lectura[]): Lectura[][] {
  const partes: Lectura[][] = [];
  for (const lectura of lecturas) {
    const tramo = partes.at(-1);
    const anterior = tramo?.at(-1);
    if (anterior && lectura.t - anterior.t <= SIN_DATOS_RECIENTES_S * 1000) tramo!.push(lectura);
    else partes.push([lectura]);
  }
  return partes;
}

/** La lectura más cercana a un instante; `lecturas` va en orden de tiempo. */
export function masCercana(lecturas: Lectura[], t: number): number {
  let mejor = 0;
  for (let i = 1; i < lecturas.length; i++) {
    if (Math.abs(lecturas[i]!.t - t) < Math.abs(lecturas[mejor]!.t - t)) mejor = i;
  }
  return mejor;
}
