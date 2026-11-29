import {
  analizarTema,
  FILTRO_ESTADO,
  FILTRO_EVENTOS,
  TAMANO_MAXIMO_MENSAJE,
  TEMA_DESCONECTAR,
  temaGateway,
  type Canal,
} from "@iot/compartido";
import type { Identidad } from "./identidad.js";

const PUBLICA: Record<Identidad["tipo"], readonly Canal[]> = {
  gateway: ["eventos", "estado"],
  plataforma: ["respuesta", "config"],
  monitor: [],
};
const ADMITE_RETENIDO: readonly Canal[] = ["config", "estado"];

export function puedePublicar(
  identidad: Identidad,
  mensaje: { tema: string; retenido: boolean; bytes: number },
): boolean {
  const { tema, retenido, bytes } = mensaje;
  if (bytes > TAMANO_MAXIMO_MENSAJE) return false;
  if (identidad.tipo === "plataforma" && tema === TEMA_DESCONECTAR) return !retenido;

  const destino = analizarTema(tema);
  if (!destino || !PUBLICA[identidad.tipo].includes(destino.canal)) return false;
  if (identidad.tipo === "gateway" && destino.mac !== identidad.mac) return false;
  return !retenido || ADMITE_RETENIDO.includes(destino.canal);
}

/**
 * El monitor observa todo salvo `$SYS`. Los demás solo admiten los filtros
 * exactos del protocolo.
 */
export function puedeSuscribirse(identidad: Identidad, filtro: string): boolean {
  if (identidad.tipo === "monitor") return !filtro.startsWith("$");
  if (identidad.tipo === "plataforma") {
    return filtro === FILTRO_EVENTOS || filtro === FILTRO_ESTADO;
  }
  return (
    filtro === temaGateway(identidad.mac, "respuesta") ||
    filtro === temaGateway(identidad.mac, "config")
  );
}

/** Segunda barrera, al entregar cada mensaje. */
export function puedeRecibir(identidad: Identidad, tema: string): boolean {
  if (identidad.tipo === "monitor") return !tema.startsWith("$");
  const origen = analizarTema(tema);
  if (!origen) return false;
  if (identidad.tipo === "plataforma") {
    return origen.canal === "eventos" || origen.canal === "estado";
  }
  return origen.mac === identidad.mac && puedeSuscribirse(identidad, tema);
}
