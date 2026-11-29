import { z } from "zod";
import type { EstadoGateway } from "./gateway.js";
import { normalizarMac } from "./mac.js";

const texto = (maximo: number) => z.string().trim().min(1).max(maximo);
const esquemaCodigo = texto(50);
const esquemaIdNumerico = z.int().positive().max(2_147_483_647);

/** Admite lo que escribe una persona (minúsculas, guiones) y lo normaliza. */
const esquemaMacEscrita = z.string().transform((escrita, contexto) => {
  const mac = normalizarMac(escrita);
  if (mac) return mac;
  contexto.addIssue({ code: "custom", message: "MAC no válida" });
  return z.NEVER;
});

const conAlgunCambio = (datos: object) => Object.values(datos).some((v) => v !== undefined);

export const esquemaNuevoNodo = z.object({
  mac: esquemaMacEscrita,
  codigo: esquemaCodigo,
  gatewayId: esquemaIdNumerico.nullable().optional(),
});
export type NuevoNodo = z.output<typeof esquemaNuevoNodo>;

/** La MAC no se edita: otro aparato es otro nodo. */
export const esquemaEdicionNodo = z
  .object({ codigo: esquemaCodigo.optional(), gatewayId: esquemaIdNumerico.nullable().optional() })
  .refine(conAlgunCambio);
export type EdicionNodo = z.output<typeof esquemaEdicionNodo>;

export const esquemaNuevaNevera = z.object({ codigo: esquemaCodigo, etiqueta: texto(100) });
export type NuevaNevera = z.output<typeof esquemaNuevaNevera>;

export const esquemaEdicionNevera = z
  .object({ codigo: esquemaCodigo.optional(), etiqueta: texto(100).optional() })
  .refine(conAlgunCambio);
export type EdicionNevera = z.output<typeof esquemaEdicionNevera>;

export const esquemaNuevoPedido = z.object({
  codigo: esquemaCodigo,
  clienteId: esquemaIdNumerico,
  origen: texto(100),
  destino: texto(100),
});
export type NuevoPedido = z.output<typeof esquemaNuevoPedido>;

export const esquemaEdicionPedido = z
  .object({ origen: texto(100).optional(), destino: texto(100).optional() })
  .refine(conAlgunCambio);
export type EdicionPedido = z.output<typeof esquemaEdicionPedido>;

/** Inicio de un monitoreo (la «sesión» que asocia pedido, nevera y nodo). */
export const esquemaNuevoMonitoreo = z.object({
  pedidoId: esquemaIdNumerico,
  neveraId: esquemaIdNumerico,
  nodoId: esquemaIdNumerico,
});
export type NuevoMonitoreo = z.output<typeof esquemaNuevoMonitoreo>;

export interface VistaNodo {
  id: number;
  mac: string;
  codigo: string;
  activo: boolean;
  gateway: { id: number; mac: string; nombre: string | null; estado: EstadoGateway } | null;
  monitoreoAbiertoId: number | null;
}

export interface VistaNevera {
  id: number;
  codigo: string;
  etiqueta: string;
  monitoreoAbiertoId: number | null;
}

export interface ResumenCliente {
  id: number;
  usuario: string;
  nombre: string | null;
}

export interface VistaPedido {
  id: number;
  codigo: string;
  origen: string;
  destino: string;
  creadoEn: string;
  cliente: ResumenCliente;
  monitoreos: number;
}

export interface VistaMonitoreo {
  id: number;
  inicio: string;
  /** `null` mientras está abierto. */
  fin: string | null;
  pedido: { id: number; codigo: string; origen: string; destino: string; cliente: ResumenCliente };
  nevera: { id: number; codigo: string; etiqueta: string };
  nodo: { id: number; codigo: string };
  /** Equipo del vehículo; solo lo recibe el operador. */
  equipo?: { nodoMac: string; gateway: { mac: string; nombre: string | null } | null };
}
