import type { EdicionCliente, NuevoCliente, VistaCliente } from "@iot/compartido";
import { hashClave } from "../contrasenas.js";
import type { BaseDeDatos } from "../db.js";
import { ErrorHttp, sinDuplicar } from "../errores.js";
import type { Prisma } from "../generado/prisma/client.js";

const CAMPOS = {
  id: true,
  usuario: true,
  nombre: true,
  correo: true,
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
export function gestionDeClientes(bd: BaseDeDatos, alRevocar: (id: number) => void = () => {}) {
  async function cambiar(id: number, datos: Prisma.UsuarioUpdateInput) {
    const { count } = await bd.usuario.updateMany({
      where: { id, rol: "cliente" },
      data: datos,
    });
    if (!count) throw new ErrorHttp(404, "Ese cliente no existe");
    return vista(await bd.usuario.findUniqueOrThrow({ where: { id }, select: CAMPOS }));
  }

  /** Cambia la cuenta e invalida lo que tuviera abierto. */
  async function revocar(id: number, datos: Prisma.UsuarioUpdateInput) {
    const resultado = await cambiar(id, { ...datos, versionSesion: { increment: 1 } });
    alRevocar(id);
    return resultado;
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

    async crear({ usuario, nombre, correo, clave }: NuevoCliente) {
      const claveHash = await hashClave(clave);
      const fila = await sinDuplicar(
        bd.usuario.create({
          data: {
            usuario,
            nombre: nombre ?? null,
            correo: correo ?? null,
            rol: "cliente",
            claveHash,
          },
          select: CAMPOS,
        }),
        "Ese nombre de usuario ya existe",
      );
      return vista(fila);
    },

    /** Solo cambia lo que venga. */
    editar: (id: number, { nombre, correo }: EdicionCliente) =>
      cambiar(id, {
        ...(nombre !== undefined && { nombre }),
        ...(correo !== undefined && { correo }),
      }),

    async restablecerClave(id: number, clave: string) {
      return revocar(id, { claveHash: await hashClave(clave) });
    },

    desactivar: (id: number) => revocar(id, { activo: false }),

    reactivar: (id: number) => cambiar(id, { activo: true }),
  };
}
