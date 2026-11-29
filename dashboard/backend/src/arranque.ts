import { VERSION_PROTOCOLO } from "@iot/compartido";

export function mensajeArranque(): string {
  return `backend: protocolo v${VERSION_PROTOCOLO}`;
}
