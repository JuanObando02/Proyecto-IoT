import { esquemaEstado } from "@iot/compartido";
import type { BaseDeDatos } from "../db.js";
import type { Prisma } from "../generado/prisma/client.js";

/**
 * Guarda el último `estado` de un gateway. Devuelve `false` si se ignoró.
 *
 * `retenido` indica que el broker lo entrega por la suscripción y puede ser
 * viejo: no cuenta como una conexión reciente.
 */
export async function procesarEstado(
  bd: BaseDeDatos,
  macGateway: string,
  carga: Buffer,
  { retenido = false, ahora = new Date() } = {},
): Promise<boolean> {
  let datos: unknown;
  try {
    datos = JSON.parse(carga.toString("utf8"));
  } catch {
    return false;
  }
  const leido = esquemaEstado.safeParse(datos);
  if (!leido.success) return false;

  const gateway = await bd.gateway.findUnique({ where: { mac: macGateway } });
  if (!gateway) return false;

  const estado = leido.data;
  // El last will solo dice que se cayó: se conserva el resto de lo último visto.
  const ultimoEstado = (
    estado.enLinea ? estado : { ...(gateway.ultimoEstado as Prisma.JsonObject | null), ...estado }
  ) as Prisma.InputJsonObject;

  await bd.gateway.update({
    where: { id: gateway.id },
    data: {
      ultimoEstado,
      ...(estado.enLinea && !retenido && { ultimaConexion: ahora, firmware: estado.firmware }),
    },
  });
  return true;
}
