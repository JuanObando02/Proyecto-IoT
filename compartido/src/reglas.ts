/** Valores fijos del proyecto. */
export const TIPOS_EVENTO = ["temperatura", "apertura", "impacto", "error_sensor"] as const;
export type TipoEvento = (typeof TIPOS_EVENTO)[number];

/** Límites incluidos, en °C. */
export interface RangoTemperatura {
  minimo: number;
  maximo: number;
}

/** Rango de conservación de fábrica; el operador lo puede cambiar en la web. */
export const RANGO_TEMPERATURA = { minimo: 2, maximo: 8 } as const;

export const INTERVALO_TEMPERATURA_S = 30;

/** Cuánto tiempo destaca la web un impacto o una apertura, desde que se midió. */
export const AVISO_RECIENTE_S = 300;

/** Sin temperatura durante más de este tiempo, una nevera está «sin datos recientes». */
export const SIN_DATOS_RECIENTES_S = 360;

/** `referencia`: la última temperatura, o el inicio del monitoreo si no hay ninguna. */
export function sinDatosRecientes(referencia: Date, ahora: Date): boolean {
  return ahora.getTime() - referencia.getTime() > SIN_DATOS_RECIENTES_S * 1000;
}

/**
 * Un gateway publica su estado cada 60 s: sin noticias durante más de este
 * tiempo se considera desconectado.
 */
export const GATEWAY_SIN_NOTICIAS_S = 180;

/** Zona en la que se escriben las fechas de los archivos exportados. */
export const ZONA_HORARIA = "America/Bogota";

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

export function esAlerta(
  tipo: TipoEvento,
  valor: number,
  rango: RangoTemperatura = RANGO_TEMPERATURA,
): boolean {
  if (tipo !== "temperatura") return true;
  return valor < rango.minimo || valor > rango.maximo;
}
