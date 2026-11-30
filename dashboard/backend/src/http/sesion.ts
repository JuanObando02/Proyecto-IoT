/** Sesión en una cookie firmada, comprobada contra la base en cada petición. */
import { esquemaInicioSesion, type VistaSesion } from "@iot/compartido";
import cookieSession from "cookie-session";
import { type RequestHandler, type Response, Router } from "express";
import { rateLimit } from "express-rate-limit";
import { hashClave, verificarClave } from "../contrasenas.js";
import type { BaseDeDatos } from "../db.js";
import { ErrorHttp } from "../errores.js";
import { validar } from "./comun.js";

const DURACION_MS = 7 * 24 * 60 * 60 * 1000;

export interface OpcionesSesion {
  secreto: string;
  /** La cookie solo viaja por HTTPS (producción). */
  segura: boolean;
}

export function cookieDeSesion({ secreto, segura }: OpcionesSesion): RequestHandler {
  return cookieSession({
    name: "sesion",
    keys: [secreto],
    httpOnly: true,
    sameSite: "strict",
    secure: segura,
    maxAge: DURACION_MS,
  });
}

/** Exige una sesión vigente y deja al usuario disponible en la respuesta. */
export function requiereSesion(bd: BaseDeDatos): RequestHandler {
  return async (peticion, respuesta, siguiente) => {
    const { id, version } = peticion.session ?? {};
    const fila = typeof id === "number" ? await bd.usuario.findUnique({ where: { id } }) : null;
    if (!fila?.activo || fila.versionSesion !== version) {
      peticion.session = null;
      throw new ErrorHttp(401, "Inicia sesión");
    }
    const { usuario, nombre, rol } = fila;
    respuesta.locals.usuario = { id: fila.id, usuario, nombre, rol } satisfies VistaSesion;
    siguiente();
  };
}

export const usuarioDe = (respuesta: Response) => respuesta.locals.usuario as VistaSesion;

/** Va después de `requiereSesion`. */
export const requiereOperador: RequestHandler = (_peticion, respuesta, siguiente) => {
  if (usuarioDe(respuesta).rol !== "operador") {
    throw new ErrorHttp(403, "Solo el operador puede hacer esto");
  }
  siguiente();
};

export function rutasDeSesion(
  bd: BaseDeDatos,
  opciones: { intentosFallidos: number; registrar: (mensaje: string) => void },
) {
  const rutas = Router();
  const limite = rateLimit({
    windowMs: 15 * 60_000,
    limit: opciones.intentosFallidos,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Demasiados intentos fallidos; espera unos minutos" },
  });
  // Se verifica contra este cuando el usuario no existe, para que la respuesta
  // tarde lo mismo y no revele qué nombres están registrados.
  const relleno = hashClave("usuario inexistente");

  rutas.post("/", limite, async (peticion, respuesta) => {
    const { usuario, clave } = validar(esquemaInicioSesion, peticion.body);
    const fila = await bd.usuario.findUnique({ where: { usuario } });
    const correcta = await verificarClave(clave, fila?.claveHash ?? (await relleno));
    if (!fila?.activo || !correcta) {
      opciones.registrar(`Inicio de sesión fallido desde ${peticion.ip}`);
      throw new ErrorHttp(401, "Usuario o contraseña incorrectos");
    }
    peticion.session = { id: fila.id, version: fila.versionSesion };
    const { id, nombre, rol } = fila;
    respuesta.json({ id, usuario, nombre, rol } satisfies VistaSesion);
  });

  rutas.get("/", requiereSesion(bd), (_peticion, respuesta) => {
    respuesta.json(usuarioDe(respuesta));
  });

  rutas.delete("/", (peticion, respuesta) => {
    peticion.session = null;
    respuesta.status(204).end();
  });

  return rutas;
}
