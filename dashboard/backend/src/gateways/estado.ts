/** Qué se sabe de un gateway a partir de lo último que contó. */
import { esquemaEstado, GATEWAY_SIN_NOTICIAS_S, type SaludGateway } from "@iot/compartido";

type Gateway = { ultimaConexion: Date | null; ultimoEstado: unknown };

/**
 * En línea: lo último que dijo no fue que se caía y ha dado noticias hace poco.
 * Hacen falta las dos cosas, porque un estado viejo puede seguir diciendo que sí.
 */
export function gatewayEnLinea({ ultimaConexion, ultimoEstado }: Gateway, ahora: Date): boolean {
  if ((ultimoEstado as { enLinea?: boolean } | null)?.enLinea === false) return false;
  if (!ultimaConexion) return false;
  return ahora.getTime() - ultimaConexion.getTime() <= GATEWAY_SIN_NOTICIAS_S * 1000;
}

/** Los datos del último estado completo; `null` si nunca envió uno. */
export function saludDe({ ultimoEstado }: Gateway): SaludGateway | null {
  // Tras una caída se conservan los datos anteriores, con `enLinea` en falso.
  const leido = esquemaEstado.safeParse({ ...(ultimoEstado as object | null), enLinea: true });
  if (!leido.success || !leido.data.enLinea) return null;
  const { cola, rssiWifi, hora, nodosNoVistos } = leido.data;
  return { cola, rssiWifi, hora, nodosNoVistos };
}
