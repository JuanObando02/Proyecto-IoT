import { z } from "zod";

export const ROLES = ["operador", "cliente"] as const;
export type Rol = (typeof ROLES)[number];

export const LARGO_MINIMO_CLAVE = 12;

export const esquemaNombreUsuario = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,50}$/);

export const esquemaClaveUsuario = z.string().min(LARGO_MINIMO_CLAVE).max(128);

const esquemaNombrePersona = z
  .string()
  .trim()
  .max(100)
  .nullable()
  .transform((nombre) => nombre || null);

/** Dirección para los avisos; vacía equivale a no tenerla. */
const esquemaCorreo = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.union([z.literal(""), z.email().max(254)]))
  .nullable()
  .transform((correo) => correo || null);

/** Al iniciar sesión no se exigen las reglas de creación, solo límites. */
export const esquemaInicioSesion = z.object({
  usuario: z.string().trim().toLowerCase().max(50),
  clave: z.string().max(128),
});

export const esquemaNuevoCliente = z.object({
  usuario: esquemaNombreUsuario,
  nombre: esquemaNombrePersona.optional(),
  correo: esquemaCorreo.optional(),
  clave: esquemaClaveUsuario,
});
export type NuevoCliente = z.output<typeof esquemaNuevoCliente>;

export const esquemaEdicionCliente = z
  .object({ nombre: esquemaNombrePersona.optional(), correo: esquemaCorreo.optional() })
  .refine((datos) => Object.values(datos).some((v) => v !== undefined));
export type EdicionCliente = z.output<typeof esquemaEdicionCliente>;
export const esquemaCambioClave = z.object({ clave: esquemaClaveUsuario });

/** Quien tiene la sesión abierta. */
export interface VistaSesion {
  id: number;
  usuario: string;
  nombre: string | null;
  rol: Rol;
}

export interface VistaCliente {
  id: number;
  usuario: string;
  nombre: string | null;
  /** Adonde llegan los avisos de sus envíos. */
  correo: string | null;
  activo: boolean;
  creadoEn: string;
  pedidos: number;
}
