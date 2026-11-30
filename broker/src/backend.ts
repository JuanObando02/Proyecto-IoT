import {
  CABECERA_SECRETO_INTERNO,
  esquemaRespuestaAutenticacion,
  RUTA_AUTENTICACION_MQTT,
} from "@iot/compartido";

/**
 * `true` si el gateway está aprobado y la clave es correcta. Lanza un error si
 * no se puede saber (backend caído o mal configurado).
 */
export type VerificarGateway = (mac: string, clave: string) => Promise<boolean>;

const ESPERA_MAXIMA_MS = 5000;

export function crearVerificador(opciones: {
  urlBackend: string;
  secretoInterno: string;
  esperaMaximaMs?: number;
}): VerificarGateway {
  const destino = new URL(RUTA_AUTENTICACION_MQTT, opciones.urlBackend);
  return async (mac, clave) => {
    const respuesta = await fetch(destino, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [CABECERA_SECRETO_INTERNO]: opciones.secretoInterno,
      },
      body: JSON.stringify({ mac, clave }),
      redirect: "error",
      signal: AbortSignal.timeout(opciones.esperaMaximaMs ?? ESPERA_MAXIMA_MS),
    });
    if (!respuesta.ok) throw new Error(`el backend respondió ${respuesta.status}`);
    return esquemaRespuestaAutenticacion.parse(await respuesta.json()).aprobado;
  };
}
