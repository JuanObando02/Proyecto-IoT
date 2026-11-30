/** Envío de correos con la API de Resend. */

export interface Correo {
  para: string;
  asunto: string;
  texto: string;
  html: string;
}

/** `clave` identifica el envío: repetirlo con la misma no manda otro correo. */
export type Enviar = (correo: Correo, clave: string) => Promise<void>;

export interface OpcionesResend {
  claveApi: string;
  /** Por ejemplo `FríoTrack <avisos@dominio>`; el dominio debe estar verificado. */
  remitente: string;
  url?: string;
  esperaMs?: number;
}

export function enviarConResend(opciones: OpcionesResend): Enviar {
  const {
    claveApi,
    remitente,
    url = "https://api.resend.com/emails",
    esperaMs = 10_000,
  } = opciones;

  return async ({ para, asunto, texto, html }, clave) => {
    const respuesta = await fetch(url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${claveApi}`,
        "content-type": "application/json",
        "idempotency-key": clave,
      },
      body: JSON.stringify({ from: remitente, to: [para], subject: asunto, text: texto, html }),
      signal: AbortSignal.timeout(esperaMs),
    });
    if (respuesta.ok) return;
    const detalle = (await respuesta.json().catch(() => ({}))) as { message?: string };
    throw new Error(`Resend respondió ${respuesta.status}: ${detalle.message ?? "sin detalle"}`);
  };
}
