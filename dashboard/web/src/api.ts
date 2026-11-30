/** Peticiones a la API del backend. La sesión viaja en una cookie. */
import { ajustarReloj } from "./reloj";

export class ErrorApi extends Error {
  /** `estado` 0: no se pudo llegar al servidor. */
  constructor(
    readonly estado: number,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

const alPerderSesion = new Set<() => void>();

/** Se llama cuando el servidor responde que ya no hay sesión. */
export function vigilarSesion(aviso: () => void) {
  alPerderSesion.add(aviso);
  return () => void alPerderSesion.delete(aviso);
}

export interface Peticion {
  metodo?: "GET" | "POST" | "PATCH" | "DELETE";
  cuerpo?: unknown;
  senal?: AbortSignal;
}

const RUTA_SESION = "/api/sesion";

export async function api<T>(ruta: string, peticion: Peticion = {}): Promise<T> {
  const metodo = peticion.metodo ?? (peticion.cuerpo === undefined ? "GET" : "POST");
  const conCuerpo = metodo === "POST" || metodo === "PATCH";
  let respuesta: Response;
  try {
    respuesta = await fetch(ruta, {
      method: metodo,
      // El backend exige este tipo en todo POST.
      ...(conCuerpo && {
        headers: { "content-type": "application/json" },
        body: JSON.stringify(peticion.cuerpo ?? {}),
      }),
      ...(peticion.senal && { signal: peticion.senal }),
    });
  } catch (error) {
    if (peticion.senal?.aborted) throw error;
    throw new ErrorApi(0, "No hay conexión con el servidor");
  }
  ajustarReloj(respuesta.headers.get("date"));
  if (respuesta.ok) {
    return (respuesta.status === 204 ? undefined : await respuesta.json()) as T;
  }
  const detalle = (await respuesta.json().catch(() => ({}))) as { error?: string };
  // Un 401 al intentar entrar es una clave equivocada, no una sesión perdida.
  const intentoDeEntrada = ruta === RUTA_SESION && metodo === "POST";
  if (respuesta.status === 401 && !intentoDeEntrada) {
    for (const aviso of alPerderSesion) aviso();
  }
  throw new ErrorApi(respuesta.status, detalle.error ?? `El servidor falló (${respuesta.status})`);
}
