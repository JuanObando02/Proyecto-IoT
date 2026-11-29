import {
  type EdicionNodo,
  MAXIMO_NODOS_POR_GATEWAY,
  type NuevoNodo,
  type VistaNodo,
} from "@iot/compartido";
import type { BaseDeDatos } from "../db.js";
import { ErrorHttp, sinDuplicar } from "../errores.js";
import type { Prisma } from "../generado/prisma/client.js";
import { avisar, type Mensajeria } from "../mensajeria.js";

const CON_RELACIONES = {
  gateway: { select: { id: true, mac: true, nombre: true, estado: true } },
  sesiones: { where: { fin: null }, select: { id: true } },
} satisfies Prisma.NodoInclude;

type Fila = Prisma.NodoGetPayload<{ include: typeof CON_RELACIONES }>;

const vista = ({ id, mac, codigo, activo, gateway, sesiones }: Fila): VistaNodo => ({
  id,
  mac,
  codigo,
  activo,
  gateway,
  monitoreoAbiertoId: sesiones[0]?.id ?? null,
});

const REPETIDO = "Ya existe un nodo con esa MAC o ese código";

export function gestionDeNodos(
  bd: BaseDeDatos,
  mensajeria: Mensajeria,
  registrar: (mensaje: string) => void,
) {
  async function buscar(id: number) {
    const nodo = await bd.nodo.findUnique({ where: { id }, include: CON_RELACIONES });
    if (!nodo) throw new ErrorHttp(404, "Ese nodo no existe");
    return nodo;
  }

  /** Lee y bloquea el nodo hasta que termine la transacción. */
  async function bloquear(tx: Prisma.TransactionClient, id: number) {
    await tx.$queryRaw`SELECT id FROM nodos WHERE id = ${id} FOR UPDATE`;
    const nodo = await tx.nodo.findUnique({ where: { id } });
    if (!nodo) throw new ErrorHttp(404, "Ese nodo no existe");
    return nodo;
  }

  /**
   * Comprueba que quepa un nodo activo más. Bloquea la fila del gateway hasta
   * terminar la transacción, para que dos asignaciones a la vez no lo excedan.
   */
  async function exigirCupo(tx: Prisma.TransactionClient, gatewayId: number) {
    const filas = await tx.$queryRaw<unknown[]>`
      SELECT id FROM gateways WHERE id = ${gatewayId} FOR UPDATE`;
    if (!filas.length) throw new ErrorHttp(404, "Ese gateway no existe");
    const ocupados = await tx.nodo.count({ where: { gatewayId, activo: true } });
    if (ocupados >= MAXIMO_NODOS_POR_GATEWAY) {
      throw new ErrorHttp(409, `Un gateway admite hasta ${MAXIMO_NODOS_POR_GATEWAY} nodos`);
    }
  }

  /** Publica la configuración de los gateways aprobados cuya lista cambió. */
  async function publicar(...gateways: Fila["gateway"][]) {
    const macs = new Set(gateways.flatMap((g) => (g?.estado === "aprobado" ? [g.mac] : [])));
    await avisar(registrar, ...[...macs].map((mac) => () => mensajeria.publicarConfig(mac)));
  }

  return {
    async listar() {
      const filas = await bd.nodo.findMany({
        include: CON_RELACIONES,
        orderBy: { codigo: "asc" },
      });
      return filas.map(vista);
    },

    async crear({ mac, codigo, gatewayId = null }: NuevoNodo) {
      const { id } = await sinDuplicar(
        bd.$transaction(async (tx) => {
          if (gatewayId !== null) await exigirCupo(tx, gatewayId);
          return tx.nodo.create({ data: { mac, codigo, gatewayId }, select: { id: true } });
        }),
        REPETIDO,
      );
      const nodo = await buscar(id);
      await publicar(nodo.gateway);
      return vista(nodo);
    },

    async editar(id: number, { codigo, gatewayId }: EdicionNodo) {
      const antes = await buscar(id);
      await sinDuplicar(
        bd.$transaction(async (tx) => {
          const actual = await bloquear(tx, id);
          const cambiaGateway = gatewayId !== undefined && gatewayId !== actual.gatewayId;
          if (cambiaGateway && gatewayId !== null && actual.activo) {
            await exigirCupo(tx, gatewayId);
          }
          await tx.nodo.update({
            where: { id },
            data: {
              ...(codigo !== undefined && { codigo }),
              ...(gatewayId !== undefined && { gatewayId }),
            },
            select: { id: true },
          });
        }),
        REPETIDO,
      );
      const despues = await buscar(id);
      await publicar(antes.gateway, despues.gateway);
      return vista(despues);
    },

    async desactivar(id: number) {
      await bd.$transaction(async (tx) => {
        const actual = await bloquear(tx, id);
        if (!actual.activo) throw new ErrorHttp(409, "El nodo ya está desactivado");
        if (await tx.sesion.count({ where: { nodoId: id, fin: null } })) {
          throw new ErrorHttp(409, "Finaliza primero el monitoreo abierto de este nodo");
        }
        await tx.nodo.update({ where: { id }, data: { activo: false }, select: { id: true } });
      });
      const nodo = await buscar(id);
      await publicar(nodo.gateway);
      return vista(nodo);
    },

    async reactivar(id: number) {
      await bd.$transaction(async (tx) => {
        const actual = await bloquear(tx, id);
        if (actual.activo) throw new ErrorHttp(409, "El nodo ya está activo");
        if (actual.gatewayId !== null) await exigirCupo(tx, actual.gatewayId);
        await tx.nodo.update({ where: { id }, data: { activo: true }, select: { id: true } });
      });
      const nodo = await buscar(id);
      await publicar(nodo.gateway);
      return vista(nodo);
    },
  };
}
