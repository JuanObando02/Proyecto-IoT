import { esquemaCambioClave, esquemaEdicionCliente, esquemaNuevoCliente } from "@iot/compartido";
import { Router } from "express";
import type { gestionDeClientes } from "../usuarios/clientes.js";
import { validar, validarId } from "./comun.js";

export function rutasDeUsuarios(gestion: ReturnType<typeof gestionDeClientes>) {
  const rutas = Router();
  rutas.get("/", async (_peticion, respuesta) => {
    respuesta.json({ clientes: await gestion.listar() });
  });
  rutas.post("/", async (peticion, respuesta) => {
    const datos = validar(esquemaNuevoCliente, peticion.body);
    respuesta.status(201).json(await gestion.crear(datos));
  });
  rutas.patch("/:id", async (peticion, respuesta) => {
    const datos = validar(esquemaEdicionCliente, peticion.body);
    respuesta.json(await gestion.editar(validarId(peticion.params.id), datos));
  });
  rutas.post("/:id/clave", async (peticion, respuesta) => {
    const { clave } = validar(esquemaCambioClave, peticion.body);
    respuesta.json(await gestion.restablecerClave(validarId(peticion.params.id), clave));
  });
  rutas.post("/:id/desactivar", async (peticion, respuesta) => {
    respuesta.json(await gestion.desactivar(validarId(peticion.params.id)));
  });
  rutas.post("/:id/reactivar", async (peticion, respuesta) => {
    respuesta.json(await gestion.reactivar(validarId(peticion.params.id)));
  });
  return rutas;
}
