/** `GET /api/en-vivo`: avisos por *Server-Sent Events*. */
import type { RequestHandler } from "express";
import type { BaseDeDatos } from "../db.js";
import type { Aviso, Novedades } from "../envivo/novedades.js";
import { ErrorHttp } from "../errores.js";
import { usuarioDe } from "./sesion.js";

/** Con más datos sin recibir que esto, la conexión se corta y se reintenta. */
const MAXIMO_PENDIENTE = 256 * 1024;

const formatear = ({ nombre, datos }: Aviso) =>
  `event: ${nombre}\ndata: ${JSON.stringify(datos)}\n\n`;

/** Va después de `requiereSesion`. */
export function enVivo(bd: BaseDeDatos, novedades: Novedades, latidoMs = 25_000): RequestHandler {
  return async (peticion, respuesta) => {
    const usuario = usuarioDe(respuesta);
    let abierta = false;
    let revocada = false;

    const escribir = (trozo: string) => {
      if (!abierta || respuesta.writableEnded || respuesta.destroyed) return;
      if (respuesta.writableLength > MAXIMO_PENDIENTE) return void respuesta.destroy();
      respuesta.write(trozo);
    };

    const baja = novedades.suscribir({
      usuario,
      enviar: (aviso) => escribir(formatear(aviso)),
      cerrar() {
        if (abierta) respuesta.end();
        else revocada = true;
      },
    });
    let latido: NodeJS.Timeout | undefined;
    respuesta.on("close", () => {
      clearInterval(latido);
      baja();
    });

    // Se comprueba otra vez ya suscrito: así no se escapa una cuenta que se
    // desactive entre la comprobación de la sesión y la suscripción.
    const fila = await bd.usuario.findUnique({ where: { id: usuario.id } });
    if (revocada || !fila?.activo || fila.versionSesion !== peticion.session?.version) {
      throw new ErrorHttp(401, "Inicia sesión");
    }
    if (respuesta.destroyed) return;

    respuesta.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store",
      // Para que un proxy no acumule los avisos antes de entregarlos.
      "x-accel-buffering": "no",
    });
    abierta = true;
    escribir(`retry: 3000\n${formatear({ nombre: "listo", datos: {} })}`);
    // Un comentario periódico evita que se cierre por inactividad.
    latido = setInterval(() => escribir(": latido\n\n"), latidoMs);
  };
}
