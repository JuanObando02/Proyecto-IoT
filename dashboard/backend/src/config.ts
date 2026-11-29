export interface ConfigBackend {
  urlBaseDeDatos: string;
  /** Puerto web y API; en producción detrás de Traefik. */
  puerto: number;
  /** Puerto para el broker; no se publica fuera de la red interna. */
  puertoInterno: number;
  secretoInterno: string;
}

const LARGO_MINIMO_SECRETO = 16;

export function leerConfig(entorno: Record<string, string | undefined>): ConfigBackend {
  const urlBaseDeDatos = entorno.DATABASE_URL;
  if (!urlBaseDeDatos) throw new Error("DATABASE_URL es obligatoria");
  const secretoInterno = entorno.INTERNO_SECRETO ?? "";
  if (secretoInterno.length < LARGO_MINIMO_SECRETO) {
    throw new Error(`INTERNO_SECRETO debe tener al menos ${LARGO_MINIMO_SECRETO} caracteres`);
  }
  return {
    urlBaseDeDatos,
    secretoInterno,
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
