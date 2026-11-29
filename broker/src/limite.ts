/**
 * Aedes acumula en memoria un paquete completo antes de autorizarlo, y MQTT
 * admite hasta 256 MB. Sin este límite, alguien sin credenciales podría agotar
 * la memoria del broker desde internet.
 */
import { Duplex } from "node:stream";
import type { Socket } from "node:net";

/** Máximo de bytes de un paquete MQTT, sin contar su cabecera fija. */
export const MAXIMO_PAQUETE = 4096;

/** Recorre el flujo leyendo solo las cabeceras fijas de MQTT. */
export class VigilanteTamano {
  private fase: "tipo" | "longitud" | "cuerpo" = "tipo";
  private longitud = 0;
  private multiplicador = 1;
  private restantes = 0;

  constructor(private readonly maximo = MAXIMO_PAQUETE) {}

  /** `false` en cuanto un paquete declara más bytes de los permitidos. */
  admite(trozo: Uint8Array): boolean {
    let i = 0;
    while (i < trozo.length) {
      if (this.fase === "cuerpo") {
        const avance = Math.min(this.restantes, trozo.length - i);
        this.restantes -= avance;
        i += avance;
        if (this.restantes === 0) this.fase = "tipo";
        continue;
      }
      const byte = trozo[i++] as number;
      if (this.fase === "tipo") {
        this.fase = "longitud";
        this.longitud = 0;
        this.multiplicador = 1;
        continue;
      }
      // La longitud usa 7 bits por byte; el bit alto indica que sigue otro.
      this.longitud += (byte & 0x7f) * this.multiplicador;
      this.multiplicador *= 128;
      if (this.longitud > this.maximo) return false;
      if (byte & 0x80) {
        if (this.multiplicador > 128 ** 3) return false;
        continue;
      }
      this.restantes = this.longitud;
      this.fase = this.restantes > 0 ? "cuerpo" : "tipo";
    }
    return true;
  }
}

/** Envuelve un socket y lo corta si envía un paquete demasiado grande. */
export class ConexionLimitada extends Duplex {
  private readonly vigilante = new VigilanteTamano();

  constructor(
    private readonly socket: Socket,
    alExceder: () => void,
  ) {
    super();
    socket.on("data", (trozo: Buffer) => {
      if (!this.vigilante.admite(trozo)) {
        alExceder();
        this.destroy(new Error("paquete demasiado grande"));
        return;
      }
      if (!this.push(trozo)) socket.pause();
    });
    socket.on("end", () => this.push(null));
    socket.on("error", (error) => this.destroy(error));
    socket.on("close", () => {
      if (!this.destroyed && !socket.readableEnded) this.destroy(new Error("conexión cerrada"));
    });
  }

  override _read(): void {
    this.socket.resume();
  }

  override _write(
    trozo: Buffer,
    _codificacion: BufferEncoding,
    listo: (error?: Error | null) => void,
  ): void {
    this.socket.write(trozo, listo);
  }

  override _final(listo: (error?: Error | null) => void): void {
    this.socket.end(() => listo());
  }

  override _destroy(error: Error | null, listo: (error: Error | null) => void): void {
    this.socket.destroy();
    listo(error);
  }
}
