/** Servicio para el broker, en un puerto que no se publica. */
import {
  CABECERA_SECRETO_INTERNO,
  esquemaAutenticacion,
  RUTA_AUTENTICACION_MQTT,
} from "@iot/compartido";
import express from "express";
import { iguales, resumen } from "../claves.js";
import type { BaseDeDatos } from "../db.js";
import { ErrorHttp } from "../errores.js";
import { manejarErrores, validar } from "./comun.js";

export function crearAppInterna({ bd, secreto }: { bd: BaseDeDatos; secreto: string }) {
  const app = express();
  app.disable("x-powered-by");

  app.use((peticion, _respuesta, siguiente) => {
    const recibido = peticion.get(CABECERA_SECRETO_INTERNO);
    if (!recibido || !iguales(recibido, secreto)) {
      throw new ErrorHttp(401, "Secreto interno incorrecto");
    }
    siguiente();
  });
  app.use(express.json({ limit: "4kb" }));

  app.post(RUTA_AUTENTICACION_MQTT, async (peticion, respuesta) => {
    const { mac, clave } = validar(esquemaAutenticacion, peticion.body);
    const gateway = await bd.gateway.findUnique({
      where: { mac },
      select: { estado: true, claveHash: true },
    });
    const aprobado = gateway?.estado === "aprobado" && iguales(gateway.claveHash, resumen(clave));
    respuesta.json({ aprobado });
  });

  app.use(manejarErrores);
  return app;
}
