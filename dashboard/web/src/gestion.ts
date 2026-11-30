/** Listas de gestión que se recargan después de cada cambio. */
import { api, type Peticion } from "./api";
import { useConsulta } from "./datos";
import type { Aviso } from "./enVivo";

interface Opciones {
  /** Nombre de la lista en la respuesta, si no es el del recurso. */
  campo?: string;
  alAvisar?: (aviso: Aviso) => boolean;
  cadaMs?: number;
}

/** `GET /api/<recurso>`, que responde `{ <campo>: [...] }`. */
export function useLista<T>(recurso: string, opciones: Opciones = {}) {
  const { datos, error, recargar } = useConsulta(
    recurso,
    async () => (await api<Record<string, T[]>>(`/api/${recurso}`))[opciones.campo ?? recurso]!,
    {
      alAvisar: (a) => a.nombre === "listo" || (opciones.alAvisar?.(a) ?? false),
      ...(opciones.cadaMs && { cadaMs: opciones.cadaMs }),
    },
  );

  /** Hace un cambio y vuelve a leer la lista, haya salido bien o no. */
  async function cambiar(ruta: string, peticion: Peticion = { metodo: "POST" }) {
    try {
      await api(`/api/${ruta}`, peticion);
    } finally {
      await recargar();
    }
  }

  return { lista: datos, error, recargar, cambiar };
}
