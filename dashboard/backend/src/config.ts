import { fileURLToPath } from "node:url";
import { esquemaClaveUsuario, esquemaNombreUsuario, LARGO_MINIMO_CLAVE } from "@iot/compartido";

export interface ConfigBackend {
  urlBaseDeDatos: string;
  /** Puerto web y API; en producción detrás de Traefik. */
  puerto: number;
  /** Puerto para el broker; no se publica fuera de la red interna. */
  puertoInterno: number;
  secretoInterno: string;
  secretoSesion: string;
  /** La cookie de sesión solo viaja por HTTPS. */
  cookieSegura: boolean;
  operador: { usuario: string; clave: string };
  /** Entrada interna del broker. */
  urlMqtt: string;
  claveMqtt: string;
  /** Carpeta de la web compilada. */
  directorioWeb: string;
  /** Sin `RESEND_API_KEY` no se envían avisos. */
  correo?: { claveApi: string; remitente: string } | undefined;
  nombreApp: string;
  /** Dirección pública de la web, para los enlaces de los correos. */
  urlWeb?: string | undefined;
}

const LARGO_MINIMO_SECRETO = 16;
const LARGO_MINIMO_SECRETO_SESION = 32;

export function leerConfig(entorno: Record<string, string | undefined>): ConfigBackend {
  const urlBaseDeDatos = entorno.DATABASE_URL;
  if (!urlBaseDeDatos) throw new Error("DATABASE_URL es obligatoria");
  const secretoInterno = entorno.INTERNO_SECRETO ?? "";
  if (secretoInterno.length < LARGO_MINIMO_SECRETO) {
    throw new Error(`INTERNO_SECRETO debe tener al menos ${LARGO_MINIMO_SECRETO} caracteres`);
  }
  const secretoSesion = entorno.SESION_SECRETO ?? "";
  if (secretoSesion.length < LARGO_MINIMO_SECRETO_SESION) {
    throw new Error(`SESION_SECRETO debe tener al menos ${LARGO_MINIMO_SECRETO_SESION} caracteres`);
  }
  const usuario = esquemaNombreUsuario.safeParse(entorno.OPERADOR_USUARIO || "operador");
  if (!usuario.success) {
    throw new Error("OPERADOR_USUARIO: de 3 a 50 letras, números, punto, guion o guion bajo");
  }
  const clave = esquemaClaveUsuario.safeParse(entorno.OPERADOR_CLAVE);
  if (!clave.success) {
    throw new Error(`OPERADOR_CLAVE debe tener al menos ${LARGO_MINIMO_CLAVE} caracteres`);
  }
  const claveMqtt = entorno.MQTT_PLATAFORMA_CLAVE ?? "";
  if (claveMqtt.length < LARGO_MINIMO_SECRETO) {
    throw new Error(`MQTT_PLATAFORMA_CLAVE debe tener al menos ${LARGO_MINIMO_SECRETO} caracteres`);
  }
  const urlMqtt = entorno.MQTT_URL || "mqtt://broker:1884";
  if (!URL.canParse(urlMqtt) || !/^mqtts?:/.test(urlMqtt)) {
    throw new Error("MQTT_URL debe ser una dirección mqtt o mqtts");
  }
  const claveApi = entorno.RESEND_API_KEY?.trim();
  const remitente = entorno.CORREO_REMITENTE?.trim();
  if (claveApi && !remitente) {
    throw new Error("CORREO_REMITENTE es obligatoria si se define RESEND_API_KEY");
  }
  const urlWeb = entorno.URL_WEB?.trim() || undefined;
  if (urlWeb && !(URL.canParse(urlWeb) && /^https?:/.test(urlWeb))) {
    throw new Error("URL_WEB debe ser una dirección http o https");
  }
  return {
    correo: claveApi ? { claveApi, remitente: remitente! } : undefined,
    nombreApp: entorno.NOMBRE_APP?.trim() || "FríoTrack",
    urlWeb,
    urlMqtt,
    claveMqtt,
    directorioWeb: entorno.WEB_DIR || fileURLToPath(new URL("../../web/dist", import.meta.url)),
    urlBaseDeDatos,
    secretoInterno,
    secretoSesion,
    cookieSegura: entorno.NODE_ENV === "production",
    operador: { usuario: usuario.data, clave: clave.data },
    puerto: puerto(entorno, "PUERTO", 3000),
    puertoInterno: puerto(entorno, "PUERTO_INTERNO", 3001),
  };
}

function puerto(entorno: Record<string, string | undefined>, nombre: string, defecto: number) {
  const valor = Number(entorno[nombre] || defecto);
  if (!Number.isInteger(valor) || valor < 1 || valor > 65535) {
    throw new Error(`${nombre} debe ser un puerto válido`);
  }
  return valor;
}
