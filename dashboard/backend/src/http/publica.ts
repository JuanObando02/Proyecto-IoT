/** API que llega desde internet: registro de gateways y gestión. */
import { esquemaAprobacion, esquemaEdicionGateway, esquemaRegistro } from "@iot/compartido";
import express, { type RequestHandler, Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { BaseDeDatos } from "../db.js";
import { ErrorHttp } from "../errores.js";
import { gestionDeGateways } from "../gateways/gestion.js";
import { registrarGateway } from "../gateways/registro.js";
import type { Mensajeria } from "../mensajeria.js";
import { manejarErrores, validar } from "./comun.js";

export interface OpcionesAppPublica {
  bd: BaseDeDatos;
  mensajeria: Mensajeria;
  /** Deja pasar solo al operador. Sin inicio de sesión (#8) la gestión está cerrada. */
  autorizarOperador?: RequestHandler;
  registrosPorMinuto?: number;
  registrar?: (mensaje: string) => void;
}

const gestionCerrada: RequestHandler = (_peticion, respuesta) => {
  respuesta.status(503).json({ error: "La gestión requiere inicio de sesión, aún no disponible" });
};

const esquemaId = z.coerce.number().int().positive().max(2_147_483_647);

export function crearAppPublica(opciones: OpcionesAppPublica) {
  const {
    bd,
    mensajeria,
    autorizarOperador = gestionCerrada,
    registrosPorMinuto = 30,
    registrar = console.log,
  } = opciones;

  const app = express();
  app.disable("x-powered-by");
  // Un solo proxy delante (Traefik): la IP real es la última de X-Forwarded-For.
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "4kb" }));

  app.get("/api/salud", async (_peticion, respuesta) => {
    try {
      await bd.$queryRaw`SELECT 1`;
      respuesta.json({ ok: true });
    } catch {
      respuesta.status(503).json({ ok: false });
    }
  });

  const limite = rateLimit({
    windowMs: 60_000,
    limit: registrosPorMinuto,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Demasiados intentos; reintentar más tarde" },
  });
  app.post("/api/gateways/registro", limite, async (peticion, respuesta) => {
    const datos = validar(esquemaRegistro, peticion.body);
    const { codigo, estado } = await registrarGateway(bd, datos);
    registrar(`Registro de ${datos.mac}: ${estado}`);
    respuesta.status(codigo).json({ estado });
  });

  const gestion = gestionDeGateways(bd, mensajeria, registrar);
  const gateways = Router();
  gateways.use(autorizarOperador);
  gateways.get("/", async (_peticion, respuesta) => {
    respuesta.json({ gateways: await gestion.listar() });
  });
  gateways.patch("/:id", async (peticion, respuesta) => {
    const { nombre } = validar(esquemaEdicionGateway, peticion.body);
    respuesta.json(await gestion.renombrar(validar(esquemaId, peticion.params.id), nombre));
  });
  gateways.post("/:id/aprobar", async (peticion, respuesta) => {
    const { huella } = validar(esquemaAprobacion, peticion.body);
    respuesta.json(await gestion.aprobar(validar(esquemaId, peticion.params.id), huella));
  });
  gateways.post("/:id/clave/aprobar", async (peticion, respuesta) => {
    const { huella } = validar(esquemaAprobacion, peticion.body);
    respuesta.json(await gestion.aprobarClave(validar(esquemaId, peticion.params.id), huella));
  });
  gateways.post("/:id/clave/rechazar", async (peticion, respuesta) => {
    respuesta.json(await gestion.rechazarClave(validar(esquemaId, peticion.params.id)));
  });
  gateways.post("/:id/desactivar", async (peticion, respuesta) => {
    respuesta.json(await gestion.desactivar(validar(esquemaId, peticion.params.id)));
  });
  gateways.post("/:id/reactivar", async (peticion, respuesta) => {
    respuesta.json(await gestion.reactivar(validar(esquemaId, peticion.params.id)));
  });
  app.use("/api/gateways", gateways);

  app.use(() => {
    throw new ErrorHttp(404, "Ruta no encontrada");
  });
  app.use(manejarErrores);
  return app;
}
