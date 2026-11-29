/** Valores fijos del proyecto. */
export const TIPOS_EVENTO = ["temperatura", "apertura", "impacto", "error_sensor"] as const;
export type TipoEvento = (typeof TIPOS_EVENTO)[number];

/** Rango de conservación en °C, con los límites incluidos. */
export const RANGO_TEMPERATURA = { minimo: 2, maximo: 8 } as const;

export const INTERVALO_TEMPERATURA_S = 120;

/** Sin temperatura durante más de este tiempo, una nevera está «sin datos recientes». */
export const SIN_DATOS_RECIENTES_S = 360;

/** Valores que un sensor puede reportar; fuera de esto el evento se rechaza. */
export const LIMITES_VALOR: Record<TipoEvento, { minimo: number; maximo: number }> = {
  temperatura: { minimo: -40, maximo: 80 },
  apertura: { minimo: 0, maximo: 500 },
  impacto: { minimo: 3, maximo: 28 },
  error_sensor: { minimo: 1, maximo: 3 },
};

export function valorValido(tipo: TipoEvento, valor: number): boolean {
  const { minimo, maximo } = LIMITES_VALOR[tipo];
  if (!Number.isFinite(valor) || valor < minimo || valor > maximo) return false;
  // El valor de un error es el código del sensor, no una medida.
  return tipo !== "error_sensor" || Number.isInteger(valor);
}

export function esAlerta(tipo: TipoEvento, valor: number): boolean {
  if (tipo !== "temperatura") return true;
  return valor < RANGO_TEMPERATURA.minimo || valor > RANGO_TEMPERATURA.maximo;
}
