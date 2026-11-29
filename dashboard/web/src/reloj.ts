/**
 * La hora según el servidor: un equipo con el reloj mal puesto no debe ver
 * todas las neveras «sin datos recientes».
 */
import { useEffect, useState } from "react";

let desfaseMs = 0;

/** Se llama con la cabecera `date` de cada respuesta. */
export function ajustarReloj(fecha: string | null) {
  const servidor = fecha ? Date.parse(fecha) : Number.NaN;
  if (Number.isNaN(servidor)) return;
  const desfase = servidor - Date.now();
  // La cabecera solo trae segundos: las diferencias pequeñas no se corrigen.
  desfaseMs = Math.abs(desfase) > 5000 ? desfase : 0;
}

export const ahora = () => new Date(Date.now() + desfaseMs);

/** La hora actual, renovada cada cierto tiempo para que la pantalla avance. */
export function useAhora(cadaMs = 15_000) {
  const [instante, setInstante] = useState(ahora);
  useEffect(() => {
    const reloj = setInterval(() => setInstante(ahora()), cadaMs);
    return () => clearInterval(reloj);
  }, [cadaMs]);
  return instante;
}
