import { esquemaAprobacion, esquemaEdicionGateway } from "@iot/compartido";
import { Router } from "express";
import type { gestionDeGateways } from "../gateways/gestion.js";
import { validar, validarId } from "./comun.js";

export function rutasDeGateways(gestion: ReturnType<typeof gestionDeGateways>) {
  const rutas = Router();
  rutas.get("/", async (_peticion, respuesta) => {
    respuesta.json({ gateways: await gestion.listar() });
  });
  rutas.patch("/:id", async (peticion, respuesta) => {
    const { nombre } = validar(esquemaEdicionGateway, peticion.body);
    respuesta.json(await gestion.renombrar(validarId(peticion.params.id), nombre));
  });
  rutas.post("/:id/aprobar", async (peticion, respuesta) => {
    const { huella } = validar(esquemaAprobacion, peticion.body);
    respuesta.json(await gestion.aprobar(validarId(peticion.params.id), huella));
  });
  rutas.post("/:id/clave/aprobar", async (peticion, respuesta) => {
    const { huella } = validar(esquemaAprobacion, peticion.body);
    respuesta.json(await gestion.aprobarClave(validarId(peticion.params.id), huella));
  });
  rutas.post("/:id/clave/rechazar", async (peticion, respuesta) => {
    respuesta.json(await gestion.rechazarClave(validarId(peticion.params.id)));
  });
  rutas.post("/:id/desactivar", async (peticion, respuesta) => {
    respuesta.json(await gestion.desactivar(validarId(peticion.params.id)));
  });
  rutas.post("/:id/reactivar", async (peticion, respuesta) => {
    respuesta.json(await gestion.reactivar(validarId(peticion.params.id)));
  });
  return rutas;
}
