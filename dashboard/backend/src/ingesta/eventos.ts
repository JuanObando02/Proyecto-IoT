// Reglas de entrega de docs/PROTOCOLO.md (sección 3.2): responder solo después
// de guardar, y no responder ante un fallo temporal.
import {
  esAlerta,
  type Evento,
  mismoContenido,
  type MotivoRechazo,
  type Respuesta,
  TAMANO_MAXIMO_MENSAJE,
  validarEvento,
  VERSION_PROTOCOLO,
} from "@iot/compartido";
import { leerRango } from "../ajustes/rango.js";
import type { BaseDeDatos } from "../db.js";
import { Prisma } from "../generado/prisma/client.js";

const guardado = (id: string): Respuesta => ({ v: VERSION_PROTOCOLO, id, resultado: "guardado" });

/** PostgreSQL no admite el carácter nulo en un texto. */
const legible = (texto: string) => texto.replaceAll("\u0000", "\\0");

/**
 * Procesa un mensaje publicado en `eventos` por un gateway.
 *
 * Devuelve la respuesta que hay que enviarle, o `null` si no se le puede
 * responder. Un fallo temporal (la base caída) sale como excepción: tampoco se
 * responde y el gateway reintenta.
 */
export async function procesarEvento(
  bd: BaseDeDatos,
  macGateway: string,
  carga: Buffer,
  ahora = new Date(),
  /** Se llama solo cuando se crea una fila, no ante un reenvío. */
  alGuardar: (id: string) => void = () => {},
): Promise<Respuesta | null> {
  const gateway = await bd.gateway.findUnique({
    where: { mac: macGateway },
    select: { id: true, estado: true },
  });
  // Un mensaje que llega cuando ya no está aprobado se deja sin respuesta.
  if (gateway?.estado !== "aprobado") return null;
  await bd.gateway.update({ where: { id: gateway.id }, data: { ultimaConexion: ahora } });

  const texto = carga.toString("utf8");
  const validado =
    carga.length > TAMANO_MAXIMO_MENSAJE
      ? ({ ok: false, motivo: "formato", id: null } as const)
      : validarEvento(texto, Math.floor(ahora.getTime() / 1000));

  const rechazar = async (motivo: MotivoRechazo, id: string | null): Promise<Respuesta | null> => {
    const datos = { gatewayId: gateway.id, motivo, carga: legible(texto) };
    // El reenvío de un rechazo cuya respuesta se perdió no crea otra fila.
    if (!(await bd.mensajeRechazado.findFirst({ where: datos, select: { id: true } }))) {
      await bd.mensajeRechazado.create({
        data: { ...datos, eventoId: id === null ? null : legible(id).slice(0, 100) },
      });
    }
    if (id === null) return null;
    return { v: VERSION_PROTOCOLO, id, resultado: "rechazado", motivo };
  };

  if (!validado.ok) return rechazar(validado.motivo, validado.id);
  const { evento } = validado;

  // Va antes de mirar el nodo: un reenvío de algo ya guardado se confirma
  // aunque el nodo haya cambiado de gateway desde entonces.
  const repetido = await comparar(bd, evento);
  if (repetido) return repetido === "igual" ? guardado(evento.id) : rechazar("colision", evento.id);

  const nodo = await bd.nodo.findUnique({ where: { mac: evento.nodo } });
  if (!nodo?.activo) return rechazar("nodo_desconocido", evento.id);
  if (nodo.gatewayId !== gateway.id) return rechazar("nodo_no_asignado", evento.id);

  const medidoEn = new Date(evento.ts * 1000);
  // Se asocia por la hora de medición (inicio incluido, fin excluido), aunque
  // el monitoreo ya haya terminado. Con la hora puesta por el gateway no se
  // sabe cuándo se midió, así que no se asocia.
  const sesion =
    evento.calidadReloj === "recepcion_gateway"
      ? null
      : await bd.sesion.findFirst({
          where: {
            nodoId: nodo.id,
            inicio: { lte: medidoEn },
            OR: [{ fin: null }, { fin: { gt: medidoEn } }],
          },
          select: { id: true },
        });

  try {
    await bd.evento.create({
      data: {
        id: evento.id,
        nodoId: nodo.id,
        gatewayId: gateway.id,
        sesionId: sesion?.id ?? null,
        tipo: evento.tipo,
        valor: evento.valor,
        medidoEn,
        recibidoEn: ahora,
        calidadReloj: evento.calidadReloj,
        alerta: esAlerta(evento.tipo, evento.valor, await leerRango(bd)),
        saturado: evento.saturado,
      },
    });
  } catch (error) {
    const yaEsta = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
    if (!yaEsta) throw error;
    // Llegó dos veces a la vez.
    return (await comparar(bd, evento)) === "igual"
      ? guardado(evento.id)
      : rechazar("colision", evento.id);
  }
  alGuardar(evento.id);
  return guardado(evento.id);
}

/** Qué hay ya guardado con ese `id`. */
async function comparar(bd: BaseDeDatos, evento: Evento) {
  const previo = await bd.evento.findUnique({
    where: { id: evento.id },
    include: { nodo: { select: { mac: true } } },
  });
  if (!previo) return null;
  const contenido = { ...previo, nodo: previo.nodo.mac };
  return mismoContenido(contenido, evento) ? "igual" : "distinto";
}
