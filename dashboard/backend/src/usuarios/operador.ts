import type { BaseDeDatos } from "../db.js";
import { hashClave, verificarClave } from "../contrasenas.js";

/**
 * Las variables de entorno mandan sobre la cuenta del operador: se crea si no
 * existe, y cambiar la clave o el usuario allí se aplica al arrancar. Así se
 * puede recuperar el acceso desde el servidor.
 */
export async function asegurarOperador(bd: BaseDeDatos, usuario: string, clave: string) {
  const actual = await bd.usuario.findUnique({ where: { usuario } });
  if (actual && actual.rol !== "operador") {
    throw new Error(`OPERADOR_USUARIO: «${usuario}» ya es un cliente`);
  }

  if (!actual) {
    await bd.usuario.create({
      data: { usuario, rol: "operador", claveHash: await hashClave(clave) },
    });
  } else if (!actual.activo || !(await verificarClave(clave, actual.claveHash))) {
    await bd.usuario.update({
      where: { id: actual.id },
      data: {
        activo: true,
        claveHash: await hashClave(clave),
        versionSesion: { increment: 1 },
      },
    });
  }

  // Solo hay un operador: si cambió el nombre, el anterior queda sin acceso.
  await bd.usuario.updateMany({
    where: { rol: "operador", activo: true, usuario: { not: usuario } },
    data: { activo: false, versionSesion: { increment: 1 } },
  });
}
