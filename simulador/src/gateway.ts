/**
 * Un gateway que cumple docs/PROTOCOLO.md sin placa: se registra, se conecta,
 * recibe su configuración, publica su estado y entrega eventos de uno en uno.
 */
import { createHash } from "node:crypto";
import {
  type CalidadReloj,
  type Config,
  type EstadoRegistro,
  esquemaConfig,
  esquemaRespuesta,
  type Evento,
  prefijoId,
  type Respuesta,
  temaGateway,
  type TipoEvento,
  VERSION_PROTOCOLO,
} from "@iot/compartido";
import mqtt, { type MqttClient } from "mqtt";

export interface OpcionesGateway {
  mac: string;
  /** 32 bytes en hexadecimal. */
  clave: string;
  /** Por ejemplo `https://friotrack.example` o `http://127.0.0.1:3000`. */
  urlApi: string;
  /** `mqtt://…:1883` en local, `mqtts://…:8883` en producción. */
  urlMqtt: string;
  firmware?: string;
  /** Sin respuesta en este tiempo, el evento se vuelve a publicar. */
  esperaRespuestaMs?: number;
  intervaloEstadoMs?: number;
  reconexionMs?: number;
  registrar?: (mensaje: string) => void;
}

export interface Medida {
  nodo: string;
  tipo: TipoEvento;
  valor: number;
  saturado?: boolean;
  /** Segundos Unix; por defecto, ahora. */
  ts?: number;
  calidadReloj?: CalidadReloj;
}

/** La parte de la clave que se muestra en la web al aprobar. */
export const huellaDe = (clave: string) =>
  createHash("sha256").update(clave).digest("hex").slice(0, 8);

const hex8 = (numero: number) => numero.toString(16).padStart(8, "0");

interface Pendiente {
  evento: Evento;
  entregado: (respuesta: Respuesta) => void;
}

export function crearGatewaySimulado(opciones: OpcionesGateway) {
  const {
    mac,
    clave,
    urlApi,
    urlMqtt,
    firmware = "sim-1.0.0",
    esperaRespuestaMs = 10_000,
    intervaloEstadoMs = 60_000,
    reconexionMs = 5000,
    registrar = () => {},
  } = opciones;

  const arranque = hex8(Math.floor(Math.random() * 0x1_0000_0000));
  const encendido = Date.now();
  let secuencia = 0;
  let nodos: Config["nodos"] = [];
  let cliente: MqttClient | undefined;
  /** El primero es el único en vuelo. */
  const cola: Pendiente[] = [];
  let reintento: NodeJS.Timeout | undefined;
  let latido: NodeJS.Timeout | undefined;
  let publicaciones = 0;

  async function registrarse(): Promise<EstadoRegistro> {
    const respuesta = await fetch(new URL("/api/gateways/registro", urlApi), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mac, clave, firmware }),
      signal: AbortSignal.timeout(15_000),
    });
    const cuerpo = (await respuesta.json()) as { estado?: EstadoRegistro; error?: string };
    if (!cuerpo.estado) {
      throw new Error(`Registro rechazado (${respuesta.status}): ${cuerpo.error}`);
    }
    return cuerpo.estado;
  }

  function enviar() {
    clearTimeout(reintento);
    const primero = cola[0];
    if (!primero || !cliente?.connected) return;
    publicaciones += 1;
    cliente.publish(temaGateway(mac, "eventos"), JSON.stringify(primero.evento), { qos: 1 });
    reintento = setTimeout(enviar, esperaRespuestaMs);
  }

  function publicarEstado() {
    if (!cliente?.connected) return;
    const estado = {
      v: VERSION_PROTOCOLO,
      enLinea: true,
      firmware,
      uptimeS: Math.floor((Date.now() - encendido) / 1000),
      rssiWifi: -55,
      cola: cola.length,
      memoriaLibre: 120_000,
      hora: "ntp",
      nodosNoVistos: [],
    };
    cliente.publish(temaGateway(mac, "estado"), JSON.stringify(estado), { qos: 1, retain: true });
  }

  function recibir(tema: string, carga: Buffer) {
    if (tema === temaGateway(mac, "config")) {
      // Un retenido vacío borra la configuración.
      const leida = carga.length ? esquemaConfig.safeParse(JSON.parse(carga.toString())) : null;
      if (leida && !leida.success) return registrar("Configuración no válida; se ignora");
      nodos = leida ? leida.data.nodos : [];
      registrar(`Configuración: ${nodos.map((n) => n.codigo).join(", ") || "sin nodos"}`);
      return;
    }
    const respuesta = esquemaRespuesta.safeParse(JSON.parse(carga.toString()));
    if (!respuesta.success || respuesta.data.id !== cola[0]?.evento.id) return;
    cola.shift()!.entregado(respuesta.data);
    enviar();
  }

  /** Se resuelve con la primera conexión; si falla, sigue reintentando. */
  function conectar(): Promise<void> {
    const nuevo = mqtt.connect(urlMqtt, {
      clientId: mac,
      username: mac,
      password: clave,
      protocolVersion: 4,
      clean: true,
      reconnectPeriod: reconexionMs,
      reconnectOnConnackError: true,
      will: {
        topic: temaGateway(mac, "estado"),
        payload: Buffer.from(JSON.stringify({ v: VERSION_PROTOCOLO, enLinea: false })),
        qos: 1,
        retain: true,
      },
    });
    cliente = nuevo;
    nuevo.on("error", (error) => registrar(`MQTT: ${error.message}`));
    nuevo.on("message", (tema, carga) => {
      try {
        recibir(tema, carga);
      } catch (error) {
        registrar(`Mensaje ilegible en ${tema}: ${(error as Error).message}`);
      }
    });
    return new Promise((listo) => {
      nuevo.on("connect", () => {
        const temas = [temaGateway(mac, "config"), temaGateway(mac, "respuesta")];
        nuevo.subscribe(temas, { qos: 1 }, (error) => {
          if (error) return registrar(`MQTT: no se pudo suscribir: ${error.message}`);
          registrar("MQTT: conectado");
          publicarEstado();
          clearInterval(latido);
          latido = setInterval(publicarEstado, intervaloEstadoMs);
          enviar();
          listo();
        });
      });
    });
  }

  return {
    mac,
    huella: huellaDe(clave),
    registrar: registrarse,
    conectar,

    /** Encola un evento. Se resuelve cuando la aplicación responde. */
    publicar(medida: Medida): Promise<Respuesta> {
      secuencia += 1;
      const evento: Evento = {
        v: VERSION_PROTOCOLO,
        id: `${prefijoId(medida.nodo)}${arranque}-${hex8(secuencia)}`,
        nodo: medida.nodo,
        tipo: medida.tipo,
        valor: medida.valor,
        ts: medida.ts ?? Math.floor(Date.now() / 1000),
        calidadReloj: medida.calidadReloj ?? "sincronizado",
        saturado: medida.saturado ?? false,
      };
      return new Promise((entregado) => {
        cola.push({ evento, entregado });
        if (cola.length === 1) enviar();
      });
    },

    nodos: () => nodos,
    conectado: () => cliente?.connected ?? false,
    pendientes: () => cola.length,
    /** Veces que se publicó un evento, contando los reintentos. */
    publicaciones: () => publicaciones,

    /** Apagado ordenado: avisa de que se va. */
    async detener() {
      clearTimeout(reintento);
      clearInterval(latido);
      if (!cliente) return;
      const saliente = cliente;
      cliente = undefined;
      if (saliente.connected) {
        const despedida = JSON.stringify({ v: VERSION_PROTOCOLO, enLinea: false });
        await saliente.publishAsync(temaGateway(mac, "estado"), despedida, {
          qos: 1,
          retain: true,
        });
      }
      await saliente.endAsync(!saliente.connected);
    },
  };
}

export type GatewaySimulado = ReturnType<typeof crearGatewaySimulado>;
