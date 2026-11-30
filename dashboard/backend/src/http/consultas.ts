import { once } from "node:events";
import {
  esquemaFiltroEventos,
  esquemaPaginaEventos,
  esquemaPaginaRechazados,
  type FiltroEventos,
} from "@iot/compartido";
import { type Response, Router } from "express";
import { ENCABEZADO_CSV, lineaCsv } from "../consultas/csv.js";
import type { consultasDeEventos } from "../consultas/eventos.js";
import type { consultasDeRechazados } from "../consultas/rechazados.js";
import type { consultasDeResumen } from "../consultas/resumen.js";
import type { gestionDeMonitoreos } from "../envios/monitoreos.js";
import { validar } from "./comun.js";
import { usuarioDe } from "./sesion.js";

export function rutasDeResumen(resumen: ReturnType<typeof consultasDeResumen>) {
  const rutas = Router();
  rutas.get("/", async (_peticion, respuesta) => {
    respuesta.json({ monitoreos: await resumen.abiertos(usuarioDe(respuesta)) });
  });
  return rutas;
}

export function rutasDeRechazados(rechazados: ReturnType<typeof consultasDeRechazados>) {
  const rutas = Router();
  rutas.get("/", async (peticion, respuesta) => {
    respuesta.json(await rechazados.pagina(validar(esquemaPaginaRechazados, peticion.query)));
  });
  return rutas;
}

/** Espera a que el navegador reciba lo escrito, o a que abandone la descarga. */
async function vaciado(respuesta: Response) {
  const abandono = new AbortController();
  const alCerrar = () => abandono.abort();
  respuesta.once("close", alCerrar);
  await once(respuesta, "drain", { signal: abandono.signal }).catch(() => {});
  respuesta.off("close", alCerrar);
}

export function rutasDeEventos(
  eventos: ReturnType<typeof consultasDeEventos>,
  monitoreos: ReturnType<typeof gestionDeMonitoreos>,
) {
  const rutas = Router();

  /** Pedir un monitoreo ajeno responde 404, no una lista vacía. */
  async function comprobar({ monitoreoId }: FiltroEventos, respuesta: Response) {
    const quien = usuarioDe(respuesta);
    if (monitoreoId) await monitoreos.obtener(monitoreoId, quien);
    return quien;
  }

  rutas.get("/", async (peticion, respuesta) => {
    const { limite, cursor, ...filtro } = validar(esquemaPaginaEventos, peticion.query);
    const quien = await comprobar(filtro, respuesta);
    respuesta.json(await eventos.pagina(quien, filtro, { limite, cursor }));
  });

  rutas.get("/csv", async (peticion, respuesta) => {
    const filtro = validar(esquemaFiltroEventos, peticion.query);
    const quien = await comprobar(filtro, respuesta);
    const nombre = filtro.monitoreoId ? `eventos-monitoreo-${filtro.monitoreoId}` : "eventos";
    const empezar = () => {
      if (respuesta.headersSent) return;
      respuesta.attachment(`${nombre}.csv`);
      respuesta.write(ENCABEZADO_CSV);
    };
    // Los encabezados salen con el primer lote: si la base falla antes, la
    // respuesta es un error normal y no un archivo a medias.
    for await (const lote of eventos.lotes(quien, filtro)) {
      empezar();
      if (respuesta.destroyed) return;
      if (!respuesta.write(lote.map(lineaCsv).join(""))) await vaciado(respuesta);
    }
    empezar();
    respuesta.end();
  });

  return rutas;
}
