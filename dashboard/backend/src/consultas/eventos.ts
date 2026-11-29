/** Historial de eventos, con el alcance de quien consulta. */
import type { FiltroEventos, PaginaEventos, VistaEvento, VistaSesion } from "@iot/compartido";
import type { BaseDeDatos } from "../db.js";
import { alcance } from "../envios/monitoreos.js";
import type { Prisma } from "../generado/prisma/client.js";

export const CON_RELACIONES = {
  nodo: { select: { id: true, codigo: true } },
  sesion: {
    select: {
      id: true,
      pedido: { select: { id: true, codigo: true, clienteId: true } },
      nevera: { select: { id: true, codigo: true, etiqueta: true } },
    },
  },
} satisfies Prisma.EventoInclude;

export type FilaEvento = Prisma.EventoGetPayload<{ include: typeof CON_RELACIONES }>;

export function vistaDeEvento(fila: FilaEvento): VistaEvento {
  const { id, tipo, valor, alerta, saturado, calidadReloj, nodo, sesion } = fila;
  return {
    id,
    tipo,
    valor,
    alerta,
    saturado,
    calidadReloj,
    medidoEn: fila.medidoEn.toISOString(),
    recibidoEn: fila.recibidoEn.toISOString(),
    nodo,
    monitoreo: sesion && {
      id: sesion.id,
      pedido: { id: sesion.pedido.id, codigo: sesion.pedido.codigo },
      nevera: sesion.nevera,
    },
  };
}

/** Un cliente solo ve eventos de sus monitoreos; nunca los que no tienen uno. */
function condiciones(quien: VistaSesion, filtro: FiltroEventos): Prisma.EventoWhereInput[] {
  const { monitoreoId, tipo, alertas, sinMonitoreo, desde, hasta } = filtro;
  return [
    quien.rol === "operador" ? {} : { sesion: alcance(quien) },
    {
      ...(monitoreoId && { sesionId: monitoreoId }),
      ...(tipo && { tipo }),
      ...(alertas === "1" && { alerta: true }),
    },
    // Va aparte para no pisar el filtro por monitoreo.
    {
      ...(sinMonitoreo === "1" && { sesionId: null }),
      ...((desde || hasta) && {
        medidoEn: { ...(desde && { gte: desde }), ...(hasta && { lt: hasta }) },
      }),
    },
  ];
}

type Sentido = "asc" | "desc";
type Posicion = Pick<FilaEvento, "medidoEn" | "id">;

/** Lo que va después de una posición. El `id` desempata los de la misma hora. */
function despuesDe({ medidoEn, id }: Posicion, sentido: Sentido): Prisma.EventoWhereInput {
  const mas = sentido === "asc" ? "gt" : "lt";
  return { OR: [{ medidoEn: { [mas]: medidoEn } }, { medidoEn, id: { [mas]: id } }] };
}

export function consultasDeEventos(bd: BaseDeDatos) {
  const buscar = (
    quien: VistaSesion,
    filtro: FiltroEventos,
    sentido: Sentido,
    cuantos: number,
    posicion?: Posicion,
  ) =>
    bd.evento.findMany({
      where: {
        AND: [...condiciones(quien, filtro), posicion ? despuesDe(posicion, sentido) : {}],
      },
      include: CON_RELACIONES,
      orderBy: [{ medidoEn: sentido }, { id: sentido }],
      take: cuantos,
    });

  return {
    async pagina(
      quien: VistaSesion,
      filtro: FiltroEventos,
      { limite, cursor }: { limite: number; cursor?: string | undefined },
    ): Promise<PaginaEventos> {
      const [ms, id] = cursor?.split("_") ?? [];
      const posicion = id ? { medidoEn: new Date(Number(ms)), id } : undefined;
      // Se pide uno de más para saber si queda otra página.
      const filas = await buscar(quien, filtro, "desc", limite + 1, posicion);
      const visibles = filas.slice(0, limite);
      const ultima = visibles.at(-1);
      return {
        eventos: visibles.map(vistaDeEvento),
        siguiente:
          filas.length > limite && ultima ? `${ultima.medidoEn.getTime()}_${ultima.id}` : null,
      };
    },

    /** Todos los que cumplen el filtro, del más antiguo al más reciente, por lotes. */
    async *lotes(quien: VistaSesion, filtro: FiltroEventos, tamano = 1000) {
      let posicion: Posicion | undefined;
      for (;;) {
        const filas: FilaEvento[] = await buscar(quien, filtro, "asc", tamano, posicion);
        if (filas.length) yield filas.map(vistaDeEvento);
        if (filas.length < tamano) return;
        posicion = filas.at(-1);
      }
    },
  };
}
