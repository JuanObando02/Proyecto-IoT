/** Datos de ejemplo con la forma que entrega la API. */
import type { VistaEvento, VistaMonitoreo, VistaResumen } from "@iot/compartido";

export function evento(cambios: Partial<VistaEvento> = {}): VistaEvento {
  return {
    id: "aabbccddee01-00000001-00000001",
    tipo: "temperatura",
    valor: 5.4,
    alerta: false,
    saturado: false,
    medidoEn: new Date().toISOString(),
    recibidoEn: new Date().toISOString(),
    calidadReloj: "sincronizado",
    nodo: { id: 1, codigo: "N1" },
    monitoreo: {
      id: 7,
      pedido: { id: 3, codigo: "PED-1" },
      nevera: { id: 4, codigo: "NV-1", etiqueta: "Reactivos A" },
    },
    ...cambios,
  };
}

export function monitoreo(cambios: Partial<VistaMonitoreo> = {}): VistaMonitoreo {
  return {
    id: 7,
    inicio: new Date(Date.now() - 3600_000).toISOString(),
    fin: null,
    pedido: {
      id: 3,
      codigo: "PED-1",
      origen: "Cali",
      destino: "Pasto",
      cliente: { id: 2, usuario: "lab", nombre: "Laboratorio Uno" },
    },
    nevera: { id: 4, codigo: "NV-1", etiqueta: "Reactivos A" },
    nodo: { id: 1, codigo: "N1" },
    ...cambios,
  };
}

export function resumen(
  cambios: Partial<Omit<VistaResumen, "monitoreo">> & { monitoreo?: Partial<VistaMonitoreo> } = {},
): VistaResumen {
  const { monitoreo: propio, ...resto } = cambios;
  return {
    monitoreo: monitoreo(propio),
    temperatura: { valor: 5.4, alerta: false, medidoEn: new Date().toISOString() },
    ultimoImpacto: null,
    ultimaApertura: null,
    sinDatosRecientes: false,
    alertas: { temperatura: 0, apertura: 0, impacto: 0, error_sensor: 0 },
    ...resto,
  };
}
