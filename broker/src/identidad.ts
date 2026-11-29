import { createHash, timingSafeEqual } from "node:crypto";
import { esMac, USUARIO_PLATAFORMA } from "@iot/compartido";
import type { VerificarGateway } from "./backend.js";

export type Entrada = "dispositivos" | "plataforma";

export type Identidad = { tipo: "gateway"; mac: string } | { tipo: "plataforma" };

export interface Intento {
  entrada: Entrada;
  clientId: string;
  usuario: string | undefined;
  clave: string | undefined;
}

export type Resultado =
  | { ok: true; identidad: Identidad }
  /** `no_disponible`: no se pudo consultar al backend; el cliente debe reintentar. */
  | { ok: false; causa: "no_autorizado" | "no_disponible"; detalle: string };

const FORMATO_CLAVE = /^[0-9a-f]{64}$/;

const resumen = (texto: string) => createHash("sha256").update(texto).digest();
const iguales = (a: string, b: string) => timingSafeEqual(resumen(a), resumen(b));

export async function autenticar(
  intento: Intento,
  opciones: { clavePlataforma: string; verificarGateway: VerificarGateway },
): Promise<Resultado> {
  const { entrada, clientId, usuario, clave } = intento;
  const rechazar = (detalle: string): Resultado => ({
    ok: false,
    causa: "no_autorizado",
    detalle,
  });

  if (!usuario || !clave) return rechazar("sin usuario o clave");

  if (entrada === "plataforma") {
    if (usuario !== USUARIO_PLATAFORMA || clientId !== USUARIO_PLATAFORMA) {
      return rechazar("por esta entrada solo se admite la plataforma");
    }
    if (!iguales(clave, opciones.clavePlataforma)) return rechazar("clave incorrecta");
    return { ok: true, identidad: { tipo: "plataforma" } };
  }

  if (!esMac(usuario)) return rechazar("el usuario no es una MAC");
  if (clientId !== usuario) return rechazar("el client ID no coincide con el usuario");
  if (!FORMATO_CLAVE.test(clave)) return rechazar("la clave no tiene el formato esperado");

  try {
    if (!(await opciones.verificarGateway(usuario, clave))) {
      return rechazar("gateway no aprobado o clave incorrecta");
    }
  } catch (error) {
    return { ok: false, causa: "no_disponible", detalle: (error as Error).message };
  }
  return { ok: true, identidad: { tipo: "gateway", mac: usuario } };
}
