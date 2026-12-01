/** Un backend de mentira para las pruebas de la web: responde a `fetch`. */
import type { VistaSesion } from "@iot/compartido";
import { vi } from "vitest";

export const OPERADOR: VistaSesion = { id: 1, usuario: "operador", nombre: null, rol: "operador" };
export const CLIENTE: VistaSesion = {
  id: 2,
  usuario: "lab",
  nombre: "Laboratorio Uno",
  rol: "cliente",
};

export interface Llamada {
  metodo: string;
  ruta: string;
  cuerpo: unknown;
}

type Respuesta = [estado: number, cuerpo?: unknown];
/** Clave: `MÉTODO /ruta`, sin la parte de la consulta. */
export type Rutas = Record<string, (llamada: Llamada) => Respuesta>;

export function servidorFalso(rutas: Rutas) {
  const llamadas: Llamada[] = [];
  vi.stubGlobal("fetch", async (ruta: string, opciones: RequestInit = {}) => {
    const llamada: Llamada = {
      metodo: opciones.method ?? "GET",
      ruta,
      cuerpo: typeof opciones.body === "string" ? JSON.parse(opciones.body) : undefined,
    };
    llamadas.push(llamada);
    const responder = rutas[`${llamada.metodo} ${ruta.split("?")[0]}`];
    if (!responder) throw new Error(`Petición inesperada: ${llamada.metodo} ${ruta}`);
    const [estado, cuerpo] = responder(llamada);
    return new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), { status: estado });
  });
  return { llamadas, rutas };
}

/** Rutas de sesión: entra quien diga `usuarios`, con la clave «correcta». */
export function rutasDeSesion(inicial: VistaSesion | null, ...usuarios: VistaSesion[]): Rutas {
  let actual = inicial;
  return {
    "GET /api/sesion": () => (actual ? [200, actual] : [401, { error: "Inicia sesión" }]),
    "GET /api/rango": () => [200, { minimo: 2, maximo: 8 }],
    "POST /api/sesion": ({ cuerpo }) => {
      const { usuario, clave } = cuerpo as { usuario: string; clave: string };
      const encontrado = usuarios.find((u) => u.usuario === usuario);
      if (!encontrado || clave !== "correcta") {
        return [401, { error: "Usuario o contraseña incorrectos" }];
      }
      actual = encontrado;
      return [200, actual];
    },
    "DELETE /api/sesion": () => {
      actual = null;
      return [204];
    },
  };
}

/** Hace de `EventSource`: la prueba decide qué llega. */
export class FuenteFalsa {
  static CLOSED = 2;
  static abiertas: FuenteFalsa[] = [];
  readyState = 0;
  onerror: (() => void) | null = null;
  private oyentes = new Map<string, (mensaje: { data: string }) => void>();

  constructor(readonly url: string) {
    FuenteFalsa.abiertas.push(this);
  }
  addEventListener(nombre: string, oyente: (mensaje: { data: string }) => void) {
    this.oyentes.set(nombre, oyente);
  }
  emitir(nombre: string, datos: unknown = {}) {
    this.oyentes.get(nombre)?.({ data: JSON.stringify(datos) });
  }
  close() {
    this.readyState = FuenteFalsa.CLOSED;
  }

  /** La conexión vigente. */
  static actual() {
    return FuenteFalsa.abiertas.at(-1)!;
  }
}

export function enVivoFalso() {
  FuenteFalsa.abiertas = [];
  vi.stubGlobal("EventSource", FuenteFalsa);
  return FuenteFalsa;
}
