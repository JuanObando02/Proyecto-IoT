/** API que llega desde internet: registro de gateways, sesión y gestión. */
import { esquemaRegistro } from "@iot/compartido";
import express from "express";
import { rateLimit } from "express-rate-limit";
import type { BaseDeDatos } from "../db.js";
import { gestionDeMonitoreos } from "../envios/monitoreos.js";
import { gestionDeNeveras } from "../envios/neveras.js";
import { gestionDeNodos } from "../envios/nodos.js";
import { gestionDePedidos } from "../envios/pedidos.js";
import { ErrorHttp } from "../errores.js";
import { gestionDeGateways } from "../gateways/gestion.js";
import { registrarGateway } from "../gateways/registro.js";
import type { Mensajeria } from "../mensajeria.js";
import { gestionDeClientes } from "../usuarios/clientes.js";
import { exigirJson, manejarErrores, validar } from "./comun.js";
import { rutasDeMonitoreos, rutasDeNeveras, rutasDeNodos, rutasDePedidos } from "./envios.js";
import { rutasDeGateways } from "./gateways.js";
import {
  cookieDeSesion,
  type OpcionesSesion,
  requiereOperador,
  requiereSesion,
  rutasDeSesion,
} from "./sesion.js";
import { rutasDeUsuarios } from "./usuarios.js";

export interface OpcionesAppPublica {
  bd: BaseDeDatos;
  mensajeria: Mensajeria;
  sesion: OpcionesSesion;
  registrosPorMinuto?: number;
  /** Inicios de sesión fallidos admitidos por IP cada 15 minutos. */
  intentosFallidos?: number;
  registrar?: (mensaje: string) => void;
}

export function crearAppPublica(opciones: OpcionesAppPublica) {
  const {
    bd,
    mensajeria,
    sesion,
    registrosPorMinuto = 30,
    intentosFallidos = 10,
    registrar = console.log,
  } = opciones;

  const app = express();
  app.disable("x-powered-by");
  // Un solo proxy delante (Traefik): la IP real es la última de X-Forwarded-For.
  app.set("trust proxy", 1);
  app.use("/api", (_peticion, respuesta, siguiente) => {
    respuesta.set("cache-control", "no-store");
    siguiente();
  });
  app.use("/api", exigirJson, express.json({ limit: "4kb" }));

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
  // Sin sesión: lo llaman los gateways antes de tener ninguna autorización.
  app.post("/api/gateways/registro", limite, async (peticion, respuesta) => {
    const datos = validar(esquemaRegistro, peticion.body);
    const { codigo, estado } = await registrarGateway(bd, datos);
    registrar(`Registro de ${datos.mac}: ${estado}`);
    respuesta.status(codigo).json({ estado });
  });

  app.use("/api", cookieDeSesion(sesion));
  app.use("/api/sesion", rutasDeSesion(bd, { intentosFallidos, registrar }));

  const soloOperador = [requiereSesion(bd), requiereOperador];
  const gateways = gestionDeGateways(bd, mensajeria, registrar);
  app.use("/api/gateways", soloOperador, rutasDeGateways(gateways));
  app.use("/api/usuarios", soloOperador, rutasDeUsuarios(gestionDeClientes(bd)));

  const nodos = gestionDeNodos(bd, mensajeria, registrar);
  app.use("/api/nodos", soloOperador, rutasDeNodos(nodos));
  app.use("/api/neveras", soloOperador, rutasDeNeveras(gestionDeNeveras(bd)));

  const conSesion = requiereSesion(bd);
  app.use("/api/pedidos", conSesion, rutasDePedidos(gestionDePedidos(bd)));
  app.use("/api/monitoreos", conSesion, rutasDeMonitoreos(gestionDeMonitoreos(bd)));

  app.use(() => {
    throw new ErrorHttp(404, "Ruta no encontrada");
  });
  app.use(manejarErrores);
  return app;
}
