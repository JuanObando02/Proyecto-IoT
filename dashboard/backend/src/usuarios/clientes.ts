import type { NuevoCliente, VistaCliente } from "@iot/compartido";
import { hashClave } from "../contrasenas.js";
import type { BaseDeDatos } from "../db.js";
import { ErrorHttp, sinDuplicar } from "../errores.js";
import type { Prisma } from "../generado/prisma/client.js";

const CAMPOS = {
  id: true,
  usuario: true,
  nombre: true,
  activo: true,
  creadoEn: true,
  _count: { select: { pedidos: true } },
} satisfies Prisma.UsuarioSelect;

type Fila = Prisma.UsuarioGetPayload<{ select: typeof CAMPOS }>;

const vista = ({ _count, creadoEn, ...resto }: Fila): VistaCliente => ({
  ...resto,
  creadoEn: creadoEn.toISOString(),
  pedidos: _count.pedidos,
});

/** Gestión de cuentas de cliente. La del operador no se toca desde aquí. */
export function gestionDeClientes(bd: BaseDeDatos) {
  async function cambiar(id: number, datos: Prisma.UsuarioUpdateInput) {
    const { count } = await bd.usuario.updateMany({
      where: { id, rol: "cliente" },
      data: datos,
    });
    if (!count) throw new ErrorHttp(404, "Ese cliente no existe");
    return vista(await bd.usuario.findUniqueOrThrow({ where: { id }, select: CAMPOS }));
  }

  return {
    async listar(): Promise<VistaCliente[]> {
      const filas = await bd.usuario.findMany({
        where: { rol: "cliente" },
        select: CAMPOS,
        orderBy: { usuario: "asc" },
      });
      return filas.map(vista);
    },

    async crear({ usuario, nombre, clave }: NuevoCliente) {
      const claveHash = await hashClave(clave);
      const fila = await sinDuplicar(
        bd.usuario.create({
          data: { usuario, nombre: nombre ?? null, rol: "cliente", claveHash },
          select: CAMPOS,
        }),
        "Ese nombre de usuario ya existe",
      );
      return vista(fila);
    },

    renombrar: (id: number, nombre: string | null) => cambiar(id, { nombre }),

    async restablecerClave(id: number, clave: string) {
      return cambiar(id, {
        claveHash: await hashClave(clave),
        versionSesion: { increment: 1 },
      });
    },

    desactivar: (id: number) => cambiar(id, { activo: false, versionSesion: { increment: 1 } }),

    reactivar: (id: number) => cambiar(id, { activo: true }),
  };
}
