/** El rango de temperatura vigente, que se actualiza si el operador lo cambia. */
import type { RangoTemperatura } from "@iot/compartido";
import { api } from "./api";
import { useConsulta } from "./datos";

export function useRango() {
  const { datos, error, recargar } = useConsulta(
    "rango",
    () => api<RangoTemperatura>("/api/rango"),
    { alAvisar: (a) => a.nombre === "listo" || a.nombre === "rango" },
  );
  return { rango: datos, error, recargar };
}

const numero = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });

export const textoDeRango = ({ minimo, maximo }: RangoTemperatura) =>
  `${numero.format(minimo)} a ${numero.format(maximo)} °C`;
