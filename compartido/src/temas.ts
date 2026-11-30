import { esMac } from "./mac.js";

export const CANALES = ["eventos", "respuesta", "config", "estado"] as const;
export type Canal = (typeof CANALES)[number];

const PREFIJO = "iot/v1/gateways";

/** El backend ordena al broker desconectar un gateway. */
export const TEMA_DESCONECTAR = "iot/v1/interno/desconectar";

/** Suscripciones del backend. */
export const FILTRO_EVENTOS = `${PREFIJO}/+/eventos`;
export const FILTRO_ESTADO = `${PREFIJO}/+/estado`;

export const USUARIO_PLATAFORMA = "plataforma";
export const USUARIO_MONITOR = "monitor";

export function temaGateway(mac: string, canal: Canal): string {
  return `${PREFIJO}/${mac}/${canal}`;
}

/** Devuelve la MAC y el canal de un tema de gateway, o `null` si no lo es. */
export function analizarTema(tema: string): { mac: string; canal: Canal } | null {
  const partes = tema.split("/");
  const [raiz, version, grupo, mac, canal] = partes;
  if (partes.length !== 5 || `${raiz}/${version}/${grupo}` !== PREFIJO) return null;
  if (!mac || !esMac(mac) || !CANALES.includes(canal as Canal)) return null;
  return { mac, canal: canal as Canal };
}
