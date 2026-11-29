import { createHash, timingSafeEqual } from "node:crypto";
import { esMac, normalizarMac, USUARIO_MONITOR, USUARIO_PLATAFORMA } from "@iot/compartido";
import type { VerificarGateway } from "./backend.js";

export type Entrada = "dispositivos" | "plataforma";

export type Identidad =
  { tipo: "gateway"; mac: string } | { tipo: "plataforma" } | { tipo: "monitor" };

export interface Intento {
  entrada: Entrada;
  clientId: string;
  usuario: string | undefined;
  clave: string | undefined;
  sesionLimpia: boolean;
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
  opciones: {
    clavePlataforma: string;
    claveMonitor?: string | undefined;
    verificarGateway: VerificarGateway;
  },
): Promise<Resultado> {
  const { entrada, clientId, usuario, clave } = intento;
  const rechazar = (detalle: string): Resultado => ({
    ok: false,
    causa: "no_autorizado",
    detalle,
  });

  if (!usuario || !clave) return rechazar("sin usuario o clave");
  // Una sesión persistente acumularía mensajes en la memoria del broker.
  if (!intento.sesionLimpia) return rechazar("se exige sesión limpia");

  if (entrada === "plataforma") {
    if (usuario !== USUARIO_PLATAFORMA || clientId !== USUARIO_PLATAFORMA) {
      return rechazar("por esta entrada solo se admite la plataforma");
    }
    if (!iguales(clave, opciones.clavePlataforma)) return rechazar("clave incorrecta");
    return { ok: true, identidad: { tipo: "plataforma" } };
  }

  if (usuario === USUARIO_MONITOR) {
    if (!opciones.claveMonitor) return rechazar("el monitor está desactivado");
    // Con el client ID de otro cliente lo desconectaría.
    if (clientId === USUARIO_PLATAFORMA || normalizarMac(clientId)) {
      return rechazar("client ID reservado");
    }
    if (!iguales(clave, opciones.claveMonitor)) return rechazar("clave incorrecta");
    return { ok: true, identidad: { tipo: "monitor" } };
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
