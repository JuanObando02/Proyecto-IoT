/** Mensajes que la ingesta no pudo guardar. Solo para el operador. */
import type { MotivoRechazo, PaginaRechazados } from "@iot/compartido";
import type { BaseDeDatos } from "../db.js";

export function consultasDeRechazados(bd: BaseDeDatos) {
  return {
    async pagina({ limite, cursor }: { limite: number; cursor?: number | undefined }) {
      // Se pide uno de más para saber si queda otra página.
      const filas = await bd.mensajeRechazado.findMany({
        ...(cursor && { where: { id: { lt: cursor } } }),
        include: { gateway: { select: { mac: true, nombre: true } } },
        orderBy: { id: "desc" },
        take: limite + 1,
      });
      const visibles = filas.slice(0, limite);
      return {
        rechazados: visibles.map(({ id, recibidoEn, motivo, eventoId, carga, gateway }) => ({
          id,
          recibidoEn: recibidoEn.toISOString(),
          motivo: motivo as MotivoRechazo,
          eventoId,
          carga,
          gateway,
        })),
        siguiente: filas.length > limite ? visibles.at(-1)!.id : null,
      } satisfies PaginaRechazados;
    },
  };
}
