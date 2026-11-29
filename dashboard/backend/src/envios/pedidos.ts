import type { EdicionPedido, NuevoPedido, VistaPedido, VistaSesion } from "@iot/compartido";
import type { BaseDeDatos } from "../db.js";
import { ErrorHttp, sinDuplicar } from "../errores.js";
import type { Prisma } from "../generado/prisma/client.js";

export const RESUMEN_CLIENTE = { select: { id: true, usuario: true, nombre: true } } as const;

const CON_CLIENTE = {
  cliente: RESUMEN_CLIENTE,
  _count: { select: { sesiones: true } },
} satisfies Prisma.PedidoInclude;

type Fila = Prisma.PedidoGetPayload<{ include: typeof CON_CLIENTE }>;

const vista = ({ id, codigo, origen, destino, creadoEn, cliente, _count }: Fila): VistaPedido => ({
  id,
  codigo,
  origen,
  destino,
  creadoEn: creadoEn.toISOString(),
  cliente,
  monitoreos: _count.sesiones,
});

export function gestionDePedidos(bd: BaseDeDatos) {
  return {
    /** El operador ve todos; un cliente, solo los suyos. */
    async listar(quien: VistaSesion) {
      const filas = await bd.pedido.findMany({
        where: quien.rol === "operador" ? {} : { clienteId: quien.id },
        include: CON_CLIENTE,
        orderBy: { id: "desc" },
      });
      return filas.map(vista);
    },

    async crear(datos: NuevoPedido) {
      const cliente = await bd.usuario.findUnique({ where: { id: datos.clienteId } });
      if (cliente?.rol !== "cliente") throw new ErrorHttp(404, "Ese cliente no existe");
      if (!cliente.activo) throw new ErrorHttp(409, "Ese cliente está desactivado");
      const creado = bd.pedido.create({ data: datos, include: CON_CLIENTE });
      return vista(await sinDuplicar(creado, "Ya existe un pedido con ese código"));
    },

    async editar(id: number, { origen, destino }: EdicionPedido) {
      if (!(await bd.pedido.findUnique({ where: { id } }))) {
        throw new ErrorHttp(404, "Ese pedido no existe");
      }
      return vista(
        await bd.pedido.update({
          where: { id },
          data: { ...(origen && { origen }), ...(destino && { destino }) },
          include: CON_CLIENTE,
        }),
      );
    },
  };
}
