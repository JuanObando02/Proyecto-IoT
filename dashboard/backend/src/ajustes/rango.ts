/** El rango de temperatura vigente, igual para todos los envíos. */
import { RANGO_TEMPERATURA, type RangoTemperatura } from "@iot/compartido";
import type { BaseDeDatos } from "../db.js";

export async function leerRango(bd: BaseDeDatos): Promise<RangoTemperatura> {
  const fila = await bd.ajustes.findUnique({ where: { id: 1 } });
  if (!fila) return { ...RANGO_TEMPERATURA };
  return { minimo: fila.temperaturaMinima, maximo: fila.temperaturaMaxima };
}

/** Vale para las lecturas que se guarden desde ahora. */
export async function guardarRango(bd: BaseDeDatos, { minimo, maximo }: RangoTemperatura) {
  const datos = { temperaturaMinima: minimo, temperaturaMaxima: maximo };
  await bd.ajustes.upsert({ where: { id: 1 }, create: { id: 1, ...datos }, update: datos });
  return { minimo, maximo };
}
