import type { EdicionNevera, NuevaNevera, VistaNevera } from "@iot/compartido";
import type { BaseDeDatos } from "../db.js";
import { ErrorHttp, sinDuplicar } from "../errores.js";
import type { Prisma } from "../generado/prisma/client.js";

const CON_ABIERTA = {
  sesiones: { where: { fin: null }, select: { id: true } },
} satisfies Prisma.NeveraInclude;

type Fila = Prisma.NeveraGetPayload<{ include: typeof CON_ABIERTA }>;

const vista = ({ id, codigo, etiqueta, sesiones }: Fila): VistaNevera => ({
  id,
  codigo,
  etiqueta,
  monitoreoAbiertoId: sesiones[0]?.id ?? null,
});

const REPETIDA = "Ya existe una nevera con ese código";

export function gestionDeNeveras(bd: BaseDeDatos) {
  return {
    async listar() {
      const filas = await bd.nevera.findMany({
        include: CON_ABIERTA,
        orderBy: { codigo: "asc" },
      });
      return filas.map(vista);
    },

    async crear(datos: NuevaNevera) {
      const creada = bd.nevera.create({ data: datos, include: CON_ABIERTA });
      return vista(await sinDuplicar(creada, REPETIDA));
    },

    async editar(id: number, { codigo, etiqueta }: EdicionNevera) {
      if (!(await bd.nevera.findUnique({ where: { id } }))) {
        throw new ErrorHttp(404, "Esa nevera no existe");
      }
      const editada = bd.nevera.update({
        where: { id },
        data: { ...(codigo && { codigo }), ...(etiqueta && { etiqueta }) },
        include: CON_ABIERTA,
      });
      return vista(await sinDuplicar(editada, REPETIDA));
    },
  };
}
