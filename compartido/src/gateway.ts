import { z } from "zod";
import { esquemaMac, normalizarMac } from "./mac.js";
import { VERSION_PROTOCOLO } from "./version.js";

export const MAXIMO_NODOS_POR_GATEWAY = 8;

/** Clave del gateway: 32 bytes en hexadecimal. */
const esquemaClave = z.string().regex(/^[0-9a-f]{64}$/);

export const ESTADOS_REGISTRO = [
  "pendiente",
  "aprobado",
  "cambio_pendiente",
  "desactivado",
] as const;
export type EstadoRegistro = (typeof ESTADOS_REGISTRO)[number];

/** Cuerpo de `POST /api/gateways/registro`. Normaliza la MAC y la clave. */
export const esquemaRegistro = z.object({
  mac: z.string().transform((texto, contexto) => {
    const mac = normalizarMac(texto);
    if (mac) return mac;
    contexto.addIssue({ code: "custom", message: "MAC no válida" });
    return z.NEVER;
  }),
  clave: z.string().trim().toLowerCase().pipe(esquemaClave),
  firmware: z.string().trim().min(1).max(20).optional(),
});
export type Registro = z.infer<typeof esquemaRegistro>;

/** Autenticación interna entre el broker y el backend. */
export const CABECERA_SECRETO_INTERNO = "x-secreto-interno";
export const RUTA_AUTENTICACION_MQTT = "/interno/mqtt/auth";
export const esquemaAutenticacion = z.object({ mac: esquemaMac, clave: z.string() });
export const esquemaRespuestaAutenticacion = z.object({ aprobado: z.boolean() });

export const esquemaConfig = z.object({
  v: z.literal(VERSION_PROTOCOLO),
  nodos: z
    .array(z.object({ mac: esquemaMac, codigo: z.string().min(1).max(50) }))
    .max(MAXIMO_NODOS_POR_GATEWAY),
});
export type Config = z.infer<typeof esquemaConfig>;

export const FUENTES_HORA = ["ntp", "rtc", "ninguna"] as const;

const enteroNoNegativo = z.int().min(0);

export const esquemaEstado = z.discriminatedUnion("enLinea", [
  z.object({
    v: z.literal(VERSION_PROTOCOLO),
    enLinea: z.literal(true),
    firmware: z.string().max(20),
    uptimeS: enteroNoNegativo,
    rssiWifi: z.int(),
    cola: enteroNoNegativo,
    memoriaLibre: enteroNoNegativo,
    hora: z.enum(FUENTES_HORA),
    nodosNoVistos: z.array(esquemaMac).max(MAXIMO_NODOS_POR_GATEWAY),
  }),
  /** *Last will*. */
  z.object({ v: z.literal(VERSION_PROTOCOLO), enLinea: z.literal(false) }),
]);
export type Estado = z.infer<typeof esquemaEstado>;

export const esquemaDesconectar = z.object({ mac: esquemaMac });
export type OrdenDesconectar = z.infer<typeof esquemaDesconectar>;

export type EstadoGateway = Exclude<EstadoRegistro, "cambio_pendiente">;

/** Lo que el gateway contó en su último estado. */
export interface SaludGateway {
  /** Eventos que aún no ha entregado. */
  cola: number;
  rssiWifi: number;
  hora: (typeof FUENTES_HORA)[number];
  nodosNoVistos: string[];
}

/** Gateway como lo entrega la API de gestión. */
export interface VistaGateway {
  id: number;
  mac: string;
  nombre: string | null;
  estado: EstadoGateway;
  /** Primeros 8 caracteres del SHA-256 de la clave. */
  huella: string;
  huellaPendiente: string | null;
  firmware: string | null;
  ultimaConexion: string | null;
  enLinea: boolean;
  salud: SaludGateway | null;
  creadoEn: string;
  nodos: { id: number; mac: string; codigo: string; activo: boolean }[];
}

/** Al aprobar se indica qué clave se está viendo. */
export const esquemaAprobacion = z.object({ huella: z.string().regex(/^[0-9a-f]{8}$/) });

export const esquemaEdicionGateway = z.object({
  nombre: z
    .string()
    .trim()
    .max(50)
    .nullable()
    .transform((nombre) => nombre || null),
});
