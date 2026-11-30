/** API que llega desde internet: registro de gateways, sesión y gestión. */
import { esquemaRegistro } from "@iot/compartido";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { consultasDeEventos } from "../consultas/eventos.js";
import { consultasDeRechazados } from "../consultas/rechazados.js";
import { consultasDeResumen } from "../consultas/resumen.js";
import type { BaseDeDatos } from "../db.js";
import { gestionDeMonitoreos } from "../envios/monitoreos.js";
import { gestionDeNeveras } from "../envios/neveras.js";
import { gestionDeNodos } from "../envios/nodos.js";
import { gestionDePedidos } from "../envios/pedidos.js";
import { crearNovedades, type Novedades } from "../envivo/novedades.js";
import { ErrorHttp } from "../errores.js";
import { gestionDeGateways } from "../gateways/gestion.js";
import { registrarGateway } from "../gateways/registro.js";
import type { Mensajeria } from "../mensajeria.js";
import { gestionDeClientes } from "../usuarios/clientes.js";
import { exigirJson, manejarErrores, validar, validarId } from "./comun.js";
import { rutasDeEventos, rutasDeRechazados, rutasDeResumen } from "./consultas.js";
import { rutasDeMonitoreos, rutasDeNeveras, rutasDeNodos, rutasDePedidos } from "./envios.js";
import { enVivo } from "./envivo.js";
import { rutasDeGateways } from "./gateways.js";
import { rutasDeRango } from "./rango.js";
import {
  cookieDeSesion,
  type OpcionesSesion,
  requiereOperador,
  requiereSesion,
  rutasDeSesion,
  usuarioDe,
} from "./sesion.js";
import { rutasDeUsuarios } from "./usuarios.js";
import { cabecerasDeSeguridad, servirWeb } from "./web.js";

export interface OpcionesAppPublica {
  bd: BaseDeDatos;
  mensajeria: Mensajeria;
  sesion: OpcionesSesion;
  /** Carpeta con la web compilada; sin ella solo hay API. */
  web?: string | undefined;
  /** Compartidas con la ingesta para avisar en vivo de lo que llega. */
  novedades?: Novedades;
  /** Cada cuánto se envía algo por una conexión en vivo sin avisos. */
  latidoMs?: number;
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
    latidoMs,
    novedades = crearNovedades(bd, registrar),
  } = opciones;

  const app = express();
  app.disable("x-powered-by");
  // Un solo proxy delante (Traefik): la IP real es la última de X-Forwarded-For.
  app.set("trust proxy", 1);
  app.use(cabecerasDeSeguridad({ soloHttps: sesion.segura }));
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
  const clientes = gestionDeClientes(bd, novedades.cerrarUsuario);
  app.use("/api/usuarios", soloOperador, rutasDeUsuarios(clientes));

  const nodos = gestionDeNodos(bd, mensajeria, registrar);
  app.use("/api/nodos", soloOperador, rutasDeNodos(nodos));
  app.use("/api/neveras", soloOperador, rutasDeNeveras(gestionDeNeveras(bd)));
  const rechazados = rutasDeRechazados(consultasDeRechazados(bd));
  app.use("/api/rechazados", soloOperador, rechazados);

  const conSesion = requiereSesion(bd);
  app.use("/api/rango", conSesion, rutasDeRango(bd, novedades, registrar));
  app.use("/api/pedidos", conSesion, rutasDePedidos(gestionDePedidos(bd)));
  const monitoreos = gestionDeMonitoreos(bd, { alCambiar: novedades.monitoreoCambiado });
  const resumen = consultasDeResumen(bd, monitoreos);
  app.get("/api/monitoreos/:id/resumen", conSesion, async (peticion, respuesta) => {
    const id = validarId(peticion.params.id);
    respuesta.json(await resumen.uno(id, usuarioDe(respuesta)));
  });
  app.use("/api/monitoreos", conSesion, rutasDeMonitoreos(monitoreos));
  app.use("/api/resumen", conSesion, rutasDeResumen(resumen));
  app.use("/api/eventos", conSesion, rutasDeEventos(consultasDeEventos(bd), monitoreos));
  app.get("/api/en-vivo", conSesion, enVivo(bd, novedades, latidoMs));

  if (opciones.web) app.use(servirWeb(opciones.web));

  app.use(() => {
    throw new ErrorHttp(404, "Ruta no encontrada");
  });
  app.use(manejarErrores);
  return app;
}
