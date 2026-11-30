import { esquemaRango } from "@iot/compartido";
import { Router } from "express";
import { guardarRango, leerRango } from "../ajustes/rango.js";
import type { BaseDeDatos } from "../db.js";
import type { Novedades } from "../envivo/novedades.js";
import { validar } from "./comun.js";
import { requiereOperador } from "./sesion.js";

/** Cualquiera con sesión lo consulta; solo el operador lo cambia. */
export function rutasDeRango(
  bd: BaseDeDatos,
  novedades: Novedades,
  registrar: (mensaje: string) => void,
) {
  const rutas = Router();

  rutas.get("/", async (_peticion, respuesta) => {
    respuesta.json(await leerRango(bd));
  });

  rutas.patch("/", requiereOperador, async (peticion, respuesta) => {
    const rango = await guardarRango(bd, validar(esquemaRango, peticion.body));
    registrar(`Rango de temperatura: ${rango.minimo} a ${rango.maximo} °C`);
    novedades.rangoCambiado(rango);
    respuesta.json(rango);
  });

  return rutas;
}
