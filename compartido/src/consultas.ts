/** Consultas y actualización en vivo entre el backend y la web. */
import { z } from "zod";
import type { VistaMonitoreo } from "./envios.js";
import type { CalidadReloj, MotivoRechazo } from "./eventos.js";
import { LIMITES_VALOR, type RangoTemperatura, TIPOS_EVENTO, type TipoEvento } from "./reglas.js";

export const LIMITE_HISTORIAL = { porDefecto: 50, maximo: 1000 } as const;

const limiteDeRango = z
  .number()
  .min(LIMITES_VALOR.temperatura.minimo)
  .max(LIMITES_VALOR.temperatura.maximo);

/** El rango de temperatura que elige el operador, igual para todos los envíos. */
export const esquemaRango = z
  .strictObject({ minimo: limiteDeRango, maximo: limiteDeRango })
  .refine((r) => r.minimo < r.maximo, { path: ["maximo"] });

const esquemaFecha = z.iso
  .datetime({ offset: true })
  .transform((texto) => new Date(texto))
  .refine((fecha) => fecha.getUTCFullYear() >= 1970);

const filtros = {
  monitoreoId: z.coerce.number().int().positive().max(2_147_483_647).optional(),
  tipo: z.enum(TIPOS_EVENTO).optional(),
  /** `alertas=1`: solo las alertas. */
  alertas: z.enum(["0", "1"]).optional(),
  /** `sinMonitoreo=1`: los que no corresponden a ningún monitoreo. */
  sinMonitoreo: z.enum(["0", "1"]).optional(),
  /** Sobre la hora de medición: `desde` incluido, `hasta` excluido. */
  desde: esquemaFecha.optional(),
  hasta: esquemaFecha.optional(),
};

/**
 * Parámetros de la exportación a CSV. Un parámetro desconocido es un error: si
 * se ignorara, una errata devolvería más datos de los pedidos.
 */
export const esquemaFiltroEventos = z.strictObject(filtros);
export type FiltroEventos = z.output<typeof esquemaFiltroEventos>;

/** Parámetros del historial paginado. */
export const esquemaPaginaEventos = z.strictObject({
  ...filtros,
  limite: z.coerce
    .number()
    .int()
    .min(1)
    .max(LIMITE_HISTORIAL.maximo)
    .default(LIMITE_HISTORIAL.porDefecto),
  /** El `siguiente` de la página anterior. */
  cursor: z
    .string()
    .regex(/^\d{1,13}_[0-9a-f-]{1,30}$/)
    .optional(),
});
export type PaginaPedida = z.output<typeof esquemaPaginaEventos>;

export interface VistaEvento {
  id: string;
  tipo: TipoEvento;
  valor: number;
  alerta: boolean;
  saturado: boolean;
  medidoEn: string;
  recibidoEn: string;
  calidadReloj: CalidadReloj;
  nodo: { id: number; codigo: string };
  /** `null` si no corresponde a ningún monitoreo; esos solo los ve el operador. */
  monitoreo: {
    id: number;
    pedido: { id: number; codigo: string };
    nevera: { id: number; codigo: string; etiqueta: string };
  } | null;
}

export interface PaginaEventos {
  /** Del más reciente al más antiguo, según la hora de medición. */
  eventos: VistaEvento[];
  /** `null` en la última página. */
  siguiente: string | null;
}

/** Parámetros de la lista de mensajes rechazados. */
export const esquemaPaginaRechazados = z.strictObject({
  limite: z.coerce.number().int().min(1).max(200).default(LIMITE_HISTORIAL.porDefecto),
  /** El `siguiente` de la página anterior. */
  cursor: z.coerce.number().int().positive().max(2_147_483_647).optional(),
});

/** Un mensaje de un gateway que no se pudo guardar como evento. */
export interface VistaRechazado {
  id: number;
  recibidoEn: string;
  motivo: MotivoRechazo;
  /** `null` si el mensaje no traía uno legible. */
  eventoId: string | null;
  /** El mensaje tal como llegó. */
  carga: string;
  gateway: { mac: string; nombre: string | null };
}

export interface PaginaRechazados {
  /** Del más reciente al más antiguo. */
  rechazados: VistaRechazado[];
  siguiente: number | null;
}

/** Estado actual de un monitoreo. */
export interface VistaResumen {
  monitoreo: VistaMonitoreo;
  /** Última temperatura medida. */
  temperatura: { valor: number; medidoEn: string; alerta: boolean } | null;
  /** El impacto medido más recientemente; la web decide cuánto destacarlo. */
  ultimoImpacto: { valor: number; medidoEn: string; saturado: boolean } | null;
  /** La apertura medida más recientemente. El nodo no informa del cierre. */
  ultimaApertura: { medidoEn: string } | null;
  /** Solo en monitoreos abiertos. La web lo recalcula con el paso del tiempo. */
  sinDatosRecientes: boolean;
  /** Eventos de alerta del monitoreo, por tipo. */
  alertas: Record<TipoEvento, number>;
  /** Solo lo recibe el operador; `null` si el nodo no tiene gateway. */
  gatewayEnLinea?: boolean | null;
}

/**
 * Avisos de `GET /api/en-vivo`, por nombre de evento SSE. Los perdidos no se
 * repiten: tras conectar o reconectar (`listo`) hay que volver a consultar.
 */
export interface AvisosEnVivo {
  listo: Record<string, never>;
  evento: VistaEvento;
  /** Un monitoreo empezó o terminó. */
  monitoreo: { id: number };
  /** Llegó el estado de un gateway; solo para el operador. */
  gateway: { mac: string };
  /** El operador cambió el rango de temperatura. */
  rango: RangoTemperatura;
}
