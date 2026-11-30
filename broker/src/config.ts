export interface ConfigBroker {
  /** Entrada de gateways (en producción, detrás de Traefik en el 8883). */
  puertoDispositivos: number;
  /** Entrada del backend; no se publica fuera de la red interna. */
  puertoPlataforma: number;
  /** Puerto interno del backend, por ejemplo `http://dashboard:3001`. */
  urlBackend: string;
  secretoInterno: string;
  clavePlataforma: string;
  /** Sin clave, el usuario `monitor` no existe. */
  claveMonitor?: string | undefined;
}

const LARGO_MINIMO_SECRETO = 16;

export function leerConfig(entorno: Record<string, string | undefined>): ConfigBroker {
  return {
    puertoDispositivos: puerto(entorno, "MQTT_PUERTO_DISPOSITIVOS", 1883),
    puertoPlataforma: puerto(entorno, "MQTT_PUERTO_PLATAFORMA", 1884),
    urlBackend: url(entorno, "BACKEND_URL", "http://dashboard:3001"),
    secretoInterno: secreto(entorno, "INTERNO_SECRETO"),
    clavePlataforma: secreto(entorno, "MQTT_PLATAFORMA_CLAVE"),
    claveMonitor: entorno.MQTT_MONITOR_CLAVE ? secreto(entorno, "MQTT_MONITOR_CLAVE") : undefined,
  };
}

function puerto(entorno: Record<string, string | undefined>, nombre: string, defecto: number) {
  const valor = Number(entorno[nombre] || defecto);
  if (!Number.isInteger(valor) || valor < 1 || valor > 65535) {
    throw new Error(`${nombre} debe ser un puerto válido`);
  }
  return valor;
}

function url(entorno: Record<string, string | undefined>, nombre: string, defecto: string) {
  const valor = entorno[nombre] || defecto;
  if (!URL.canParse(valor) || !/^https?:/.test(valor)) {
    throw new Error(`${nombre} debe ser una URL http o https`);
  }
  return valor;
}

function secreto(entorno: Record<string, string | undefined>, nombre: string) {
  const valor = entorno[nombre] ?? "";
  if (valor.length < LARGO_MINIMO_SECRETO) {
    throw new Error(`${nombre} debe tener al menos ${LARGO_MINIMO_SECRETO} caracteres`);
  }
  return valor;
}
