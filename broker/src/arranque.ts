import { VERSION_PROTOCOLO } from "@iot/compartido";

export function mensajeArranque(): string {
  return `broker: protocolo v${VERSION_PROTOCOLO}`;
}
