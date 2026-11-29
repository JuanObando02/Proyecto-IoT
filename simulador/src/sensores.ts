/** Lecturas inventadas pero verosímiles de un nodo dentro de una nevera. */
import { RANGO_TEMPERATURA } from "@iot/compartido";
import type { Medida } from "./gateway.js";

export interface OpcionesSensores {
  /** Provoca temperaturas fuera de rango, aperturas e impactos a menudo. */
  conAlertas?: boolean;
  /** Número entre 0 (incluido) y 1 (excluido). */
  azar?: () => number;
}

const redondear = (valor: number) => Math.round(valor * 10) / 10;

export function crearSensores({ conAlertas = false, azar = Math.random }: OpcionesSensores = {}) {
  const temperaturas = new Map<string, number>();
  const centro = (RANGO_TEMPERATURA.minimo + RANGO_TEMPERATURA.maximo) / 2;

  /** Lo que mide un nodo en un ciclo: siempre la temperatura, a veces algo más. */
  return function leer(nodo: string): Medida[] {
    const anterior = temperaturas.get(nodo) ?? centro;
    // Camina al azar, tirando suavemente hacia el centro del rango.
    let temperatura = anterior + (azar() - 0.5) * 0.8 + (centro - anterior) * 0.2;
    if (conAlertas && azar() < 0.15) temperatura = RANGO_TEMPERATURA.maximo + 0.5 + azar() * 3;
    temperatura = redondear(temperatura);
    temperaturas.set(nodo, temperatura);

    const medidas: Medida[] = [{ nodo, tipo: "temperatura", valor: temperatura }];
    if (azar() < (conAlertas ? 0.15 : 0.02)) {
      medidas.push({ nodo, tipo: "apertura", valor: redondear(16 + azar() * 20) });
    }
    if (azar() < (conAlertas ? 0.1 : 0.01)) {
      medidas.push({ nodo, tipo: "impacto", valor: redondear(3 + azar() * 5) });
    }
    return medidas;
  };
}
