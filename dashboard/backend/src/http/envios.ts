import {
  esquemaEdicionNevera,
  esquemaEdicionNodo,
  esquemaEdicionPedido,
  esquemaNuevaNevera,
  esquemaNuevoMonitoreo,
  esquemaNuevoNodo,
  esquemaNuevoPedido,
} from "@iot/compartido";
import { Router } from "express";
import type { gestionDeMonitoreos } from "../envios/monitoreos.js";
import type { gestionDeNeveras } from "../envios/neveras.js";
import type { gestionDeNodos } from "../envios/nodos.js";
import type { gestionDePedidos } from "../envios/pedidos.js";
import { validar, validarId } from "./comun.js";
import { requiereOperador, usuarioDe } from "./sesion.js";

export function rutasDeNodos(gestion: ReturnType<typeof gestionDeNodos>) {
  const rutas = Router();
  rutas.get("/", async (_peticion, respuesta) => {
    respuesta.json({ nodos: await gestion.listar() });
  });
  rutas.post("/", async (peticion, respuesta) => {
    const datos = validar(esquemaNuevoNodo, peticion.body);
    respuesta.status(201).json(await gestion.crear(datos));
  });
  rutas.patch("/:id", async (peticion, respuesta) => {
    const datos = validar(esquemaEdicionNodo, peticion.body);
    respuesta.json(await gestion.editar(validarId(peticion.params.id), datos));
  });
  rutas.post("/:id/desactivar", async (peticion, respuesta) => {
    respuesta.json(await gestion.desactivar(validarId(peticion.params.id)));
  });
  rutas.post("/:id/reactivar", async (peticion, respuesta) => {
    respuesta.json(await gestion.reactivar(validarId(peticion.params.id)));
  });
  return rutas;
}

export function rutasDeNeveras(gestion: ReturnType<typeof gestionDeNeveras>) {
  const rutas = Router();
  rutas.get("/", async (_peticion, respuesta) => {
    respuesta.json({ neveras: await gestion.listar() });
  });
  rutas.post("/", async (peticion, respuesta) => {
    const datos = validar(esquemaNuevaNevera, peticion.body);
    respuesta.status(201).json(await gestion.crear(datos));
  });
  rutas.patch("/:id", async (peticion, respuesta) => {
    const datos = validar(esquemaEdicionNevera, peticion.body);
    respuesta.json(await gestion.editar(validarId(peticion.params.id), datos));
  });
  return rutas;
}

/** Consultar: cualquier sesión (cada quien lo suyo). Cambiar: el operador. */
export function rutasDePedidos(gestion: ReturnType<typeof gestionDePedidos>) {
  const rutas = Router();
  rutas.get("/", async (_peticion, respuesta) => {
    respuesta.json({ pedidos: await gestion.listar(usuarioDe(respuesta)) });
  });
  rutas.post("/", requiereOperador, async (peticion, respuesta) => {
    const datos = validar(esquemaNuevoPedido, peticion.body);
    respuesta.status(201).json(await gestion.crear(datos));
  });
  rutas.patch("/:id", requiereOperador, async (peticion, respuesta) => {
    const datos = validar(esquemaEdicionPedido, peticion.body);
    respuesta.json(await gestion.editar(validarId(peticion.params.id), datos));
  });
  return rutas;
}

export function rutasDeMonitoreos(gestion: ReturnType<typeof gestionDeMonitoreos>) {
  const rutas = Router();
  rutas.get("/", async (peticion, respuesta) => {
    const soloAbiertos = peticion.query.abiertos === "1";
    const monitoreos = await gestion.listar(usuarioDe(respuesta), { soloAbiertos });
    respuesta.json({ monitoreos });
  });
  rutas.get("/:id", async (peticion, respuesta) => {
    const id = validarId(peticion.params.id);
    respuesta.json(await gestion.obtener(id, usuarioDe(respuesta)));
  });
  rutas.post("/", requiereOperador, async (peticion, respuesta) => {
    const datos = validar(esquemaNuevoMonitoreo, peticion.body);
    respuesta.status(201).json(await gestion.iniciar(datos, usuarioDe(respuesta)));
  });
  rutas.post("/:id/finalizar", requiereOperador, async (peticion, respuesta) => {
    const id = validarId(peticion.params.id);
    respuesta.json(await gestion.finalizar(id, usuarioDe(respuesta)));
  });
  return rutas;
}
