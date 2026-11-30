// Un monitoreo asocia un nodo y una nevera con un pedido durante un intervalo.
// No se envía nada al nodo: mide siempre, y los eventos se asocian por su hora.
import type { NuevoMonitoreo, VistaMonitoreo, VistaSesion } from "@iot/compartido";
import type { BaseDeDatos } from "../db.js";
import { ErrorHttp } from "../errores.js";
import type { Prisma } from "../generado/prisma/client.js";
import { RESUMEN_CLIENTE } from "./pedidos.js";

const CON_RELACIONES = {
  pedido: {
    select: { id: true, codigo: true, origen: true, destino: true, cliente: RESUMEN_CLIENTE },
  },
  nevera: { select: { id: true, codigo: true, etiqueta: true } },
  nodo: {
    select: {
      id: true,
      codigo: true,
      mac: true,
      gateway: { select: { mac: true, nombre: true } },
    },
  },
} satisfies Prisma.SesionInclude;

type Fila = Prisma.SesionGetPayload<{ include: typeof CON_RELACIONES }>;

function vista(fila: Fila, quien: VistaSesion): VistaMonitoreo {
  const { id, inicio, fin, pedido, nevera, nodo } = fila;
  return {
    id,
    inicio: inicio.toISOString(),
    fin: fin?.toISOString() ?? null,
    pedido,
    nevera,
    nodo: { id: nodo.id, codigo: nodo.codigo },
    ...(quien.rol === "operador" && { equipo: { nodoMac: nodo.mac, gateway: nodo.gateway } }),
  };
}

/** Lo que cada quien puede ver. */
export function alcance(quien: VistaSesion): Prisma.SesionWhereInput {
  return quien.rol === "operador" ? {} : { pedido: { clienteId: quien.id } };
}

const SOLAPES: [restriccion: string, mensaje: string][] = [
  ["sesiones_nodo_sin_solape", "Ese nodo ya está en un monitoreo"],
  ["sesiones_nevera_sin_solape", "Esa nevera ya está en un monitoreo"],
];

export interface OpcionesMonitoreos {
  ahora?: () => Date;
  /** Se llama cuando un monitoreo empieza o termina. */
  alCambiar?: (id: number, clienteId: number) => void;
}

export function gestionDeMonitoreos(bd: BaseDeDatos, opciones: OpcionesMonitoreos = {}) {
  const { ahora = () => new Date(), alCambiar = () => {} } = opciones;

  /** Un monitoreo ajeno responde igual que uno inexistente. */
  async function buscar(id: number, quien: VistaSesion) {
    const fila = await bd.sesion.findFirst({
      where: { id, ...alcance(quien) },
      include: CON_RELACIONES,
    });
    if (!fila) throw new ErrorHttp(404, "Ese monitoreo no existe");
    return fila;
  }

  return {
    async listar(quien: VistaSesion, { soloAbiertos = false } = {}) {
      const filas = await bd.sesion.findMany({
        where: { ...alcance(quien), ...(soloAbiertos && { fin: null }) },
        include: CON_RELACIONES,
        orderBy: [{ inicio: "desc" }, { id: "desc" }],
      });
      return filas.map((fila) => vista(fila, quien));
    },

    async obtener(id: number, quien: VistaSesion) {
      return vista(await buscar(id, quien), quien);
    },

    async iniciar({ pedidoId, neveraId, nodoId }: NuevoMonitoreo, quien: VistaSesion) {
      const [pedido, nevera, nodo] = await Promise.all([
        bd.pedido.findUnique({ where: { id: pedidoId } }),
        bd.nevera.findUnique({ where: { id: neveraId } }),
        bd.nodo.findUnique({ where: { id: nodoId } }),
      ]);
      if (!pedido) throw new ErrorHttp(404, "Ese pedido no existe");
      if (!nevera) throw new ErrorHttp(404, "Esa nevera no existe");
      if (!nodo) throw new ErrorHttp(404, "Ese nodo no existe");
      if (!nodo.activo) throw new ErrorHttp(409, "Ese nodo está desactivado");
      if (nodo.gatewayId === null) {
        throw new ErrorHttp(409, "Asigna el nodo a un gateway antes de monitorear");
      }

      // Los eventos traen la hora en segundos: se trunca para no dejar fuera
      // los medidos en el mismo segundo del inicio.
      const inicio = new Date(Math.floor(ahora().getTime() / 1000) * 1000);
      try {
        const { id } = await bd.$transaction(async (tx) => {
          // Reservar el nodo y la nevera pone en fila los inicios que compiten
          // por ellos: sin esto, las restricciones de exclusión provocan
          // bloqueos mutuos. El orden (nodo, nevera) debe ser siempre el mismo.
          // El nodo reservado tampoco se puede desactivar entretanto.
          await tx.$queryRaw`SELECT id FROM nodos WHERE id = ${nodoId} FOR NO KEY UPDATE`;
          await tx.$queryRaw`SELECT id FROM neveras WHERE id = ${neveraId} FOR NO KEY UPDATE`;
          const vigente = await tx.nodo.findUnique({ where: { id: nodoId } });
          if (!vigente?.activo) throw new ErrorHttp(409, "Ese nodo está desactivado");
          // Si otro monitoreo terminó dentro de ese mismo segundo, se empieza
          // donde acabó para no solaparse con él.
          const anterior = await tx.sesion.findFirst({
            where: { OR: [{ nodoId }, { neveraId }], fin: { gt: inicio } },
            orderBy: { fin: "desc" },
            select: { fin: true },
          });
          return tx.sesion.create({
            data: { pedidoId, neveraId, nodoId, inicio: anterior?.fin ?? inicio },
            select: { id: true },
          });
        });
        alCambiar(id, pedido.clienteId);
        return vista(await buscar(id, quien), quien);
      } catch (error) {
        const solape = SOLAPES.find(([restriccion]) => String(error).includes(restriccion));
        if (solape) throw new ErrorHttp(409, solape[1]);
        throw error;
      }
    },

    async finalizar(id: number, quien: VistaSesion) {
      const actual = await buscar(id, quien);
      // La base exige un fin posterior al inicio.
      const fin = new Date(Math.max(ahora().getTime(), actual.inicio.getTime() + 1));
      const { count } = await bd.sesion.updateMany({ where: { id, fin: null }, data: { fin } });
      if (!count) throw new ErrorHttp(409, "Ese monitoreo ya había finalizado");
      alCambiar(id, actual.pedido.cliente.id);
      return vista(await buscar(id, quien), quien);
    },
  };
}
