/** El backend como cliente del broker, por la entrada interna. */
import {
  analizarTema,
  FILTRO_ESTADO,
  FILTRO_EVENTOS,
  temaGateway,
  USUARIO_PLATAFORMA,
} from "@iot/compartido";
import mqtt, { type MqttClient } from "mqtt";
import type { BaseDeDatos } from "../db.js";
import type { Novedades } from "../envivo/novedades.js";
import { procesarEstado } from "../ingesta/estado.js";
import { procesarEvento } from "../ingesta/eventos.js";
import type { Mensajeria } from "../mensajeria.js";
import { crearMensajeria } from "./mensajeria.js";

export interface OpcionesPlataforma {
  url: string;
  clave: string;
  bd: BaseDeDatos;
  /** A quién contar lo que llega, para la web en vivo. */
  novedades?: Novedades;
  /** Avisos por correo, si están configurados. */
  correo?: { eventoGuardado(id: string): void } | undefined;
  registrar?: (mensaje: string) => void;
  reconexionMs?: number;
}

export interface Plataforma {
  cliente: MqttClient;
  /** Se resuelve con la primera suscripción completa. */
  lista: Promise<void>;
  /** Avisos que genera la gestión: configuración y desconexión. */
  mensajeria: Mensajeria;
  cerrar(): Promise<void>;
}

export function conectarPlataforma(opciones: OpcionesPlataforma): Plataforma {
  const { url, clave, bd, novedades, correo, registrar = console.log } = opciones;
  const { reconexionMs = 2000 } = opciones;
  // Si el broker no está, se sigue intentando: la web funciona igual.
  const cliente = mqtt.connect(url, {
    clientId: USUARIO_PLATAFORMA,
    username: USUARIO_PLATAFORMA,
    password: clave,
    protocolVersion: 4,
    clean: true,
    reconnectPeriod: reconexionMs,
    reconnectOnConnackError: true,
  });

  const envios = crearMensajeria({ cliente, bd, registrar });

  let suscrita = () => {};
  const lista = new Promise<void>((listo) => (suscrita = listo));

  cliente.on("connect", () => {
    cliente.subscribe([FILTRO_EVENTOS, FILTRO_ESTADO], { qos: 1 }, (error) => {
      if (error) return registrar(`MQTT: no se pudo suscribir: ${error.message}`);
      registrar("MQTT: conectado al broker");
      suscrita();
      // El broker guarda los retenidos en memoria: tras reiniciar no tiene nada.
      void envios.alConectar();
    });
  });
  cliente.on("error", (error) => registrar(`MQTT: ${error.message}`));

  // Los mensajes de un mismo gateway se procesan en orden; los de gateways
  // distintos, en paralelo.
  const filas = new Map<string, Promise<void>>();
  const enFila = (mac: string, tarea: () => Promise<void>) => {
    const siguiente = (filas.get(mac) ?? Promise.resolve())
      .then(tarea)
      .catch((error: Error) =>
        registrar(`MQTT: sin procesar un mensaje de ${mac}: ${error.message}`),
      )
      .finally(() => {
        if (filas.get(mac) === siguiente) filas.delete(mac);
      });
    filas.set(mac, siguiente);
  };

  cliente.on("message", (tema, carga, paquete) => {
    const destino = analizarTema(tema);
    if (!destino) return;
    const { mac, canal } = destino;
    if (canal === "estado") {
      enFila(mac, async () => {
        const aceptado = await procesarEstado(bd, mac, carga, { retenido: paquete.retain });
        if (!aceptado) return registrar(`MQTT: estado ignorado de ${mac}`);
        novedades?.gatewayCambiado(mac);
      });
    } else if (canal === "eventos") {
      enFila(mac, async () => {
        const respuesta = await procesarEvento(bd, mac, carga, new Date(), (id) => {
          novedades?.eventoGuardado(id);
          correo?.eventoGuardado(id);
        });
        if (!respuesta) return registrar(`MQTT: evento de ${mac} sin respuesta`);
        if (respuesta.resultado === "rechazado") {
          registrar(`MQTT: evento de ${mac} rechazado (${respuesta.motivo})`);
        }
        await cliente.publishAsync(temaGateway(mac, "respuesta"), JSON.stringify(respuesta), {
          qos: 1,
        });
      });
    }
  });

  return {
    cliente,
    lista,
    mensajeria: envios.mensajeria,
    async cerrar() {
      envios.cerrar();
      // Sin conexión, esperar a lo pendiente no terminaría nunca.
      await cliente.endAsync(!cliente.connected);
      await Promise.all(filas.values());
    },
  };
}
