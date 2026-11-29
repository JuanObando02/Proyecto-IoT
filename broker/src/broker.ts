import { createServer, type AddressInfo, type Server } from "node:net";
import { esquemaDesconectar, TEMA_DESCONECTAR } from "@iot/compartido";
import { Aedes, type AuthenticateError, type Client } from "aedes";
import type { VerificarGateway } from "./backend.js";
import type { ConfigBroker } from "./config.js";
import { autenticar, type Entrada, type Identidad } from "./identidad.js";
import { ConexionLimitada } from "./limite.js";
import { puedePublicar, puedeRecibir, puedeSuscribirse } from "./permisos.js";

/** Códigos de CONNACK de MQTT 3.1.1. */
const CONNACK = { no_disponible: 3, no_autorizado: 5 } as const;

const MAXIMO_CONEXIONES = 200;

export interface BrokerEnMarcha {
  puertoDispositivos: number;
  puertoPlataforma: number;
  cerrar(): Promise<void>;
}

export interface OpcionesBroker {
  config: ConfigBroker;
  verificarGateway: VerificarGateway;
  registrar?: (mensaje: string) => void;
}

export async function iniciarBroker(opciones: OpcionesBroker): Promise<BrokerEnMarcha> {
  const { config, verificarGateway, registrar = console.log } = opciones;
  const entradas = new WeakMap<object, Entrada>();
  const identidades = new WeakMap<Client, Identidad>();
  const conectados = new Map<string, Client>();
  // Órdenes de desconexión recibidas por MAC, para anular también las
  // autenticaciones que estaban en curso cuando llegó la orden.
  const ordenes = new Map<string, number>();
  const ordenesAlConectar = new WeakMap<Client, number>();

  const aedes = new Aedes({
    connectTimeout: 10_000,
    maxTopicLevels: 8,
    authenticate(cliente, usuario, clave, listo) {
      const entrada = entradas.get(cliente.conn);
      if (!entrada) return listo(null, false);
      ordenesAlConectar.set(cliente, ordenes.get(cliente.id) ?? 0);
      const intento = {
        entrada,
        clientId: cliente.id,
        usuario,
        clave: clave?.toString("utf8"),
        sesionLimpia: cliente.clean,
      };
      autenticar(intento, {
        clavePlataforma: config.clavePlataforma,
        claveMonitor: config.claveMonitor,
        verificarGateway,
      }).then((resultado) => {
        if (resultado.ok) {
          identidades.set(cliente, resultado.identidad);
          return listo(null, true);
        }
        registrar(
          `conexión rechazada (${entrada}) de ${JSON.stringify(cliente.id)}: ${resultado.detalle}`,
        );
        const error = new Error(resultado.detalle) as AuthenticateError;
        error.returnCode = CONNACK[resultado.causa];
        listo(error, false);
      });
    },
    // También se aplica a los last will.
    authorizePublish(cliente, paquete, listo) {
      const identidad = cliente && identidades.get(cliente);
      const permitido =
        identidad &&
        puedePublicar(identidad, {
          tema: paquete.topic,
          retenido: paquete.retain,
          bytes: Buffer.byteLength(paquete.payload),
        });
      if (permitido) return listo(null);
      const quien = JSON.stringify(cliente?.id ?? null);
      registrar(`publicación denegada a ${quien} en ${JSON.stringify(paquete.topic)}`);
      listo(new Error("publicación no autorizada"));
    },
    authorizeSubscribe(cliente, suscripcion, listo) {
      const identidad = identidades.get(cliente);
      if (identidad && puedeSuscribirse(identidad, suscripcion.topic)) {
        return listo(null, suscripcion);
      }
      const tema = JSON.stringify(suscripcion.topic);
      registrar(`suscripción denegada a ${JSON.stringify(cliente.id)} en ${tema}`);
      listo(null, null);
    },
    authorizeForward(cliente, paquete) {
      const identidad = identidades.get(cliente);
      return identidad && puedeRecibir(identidad, paquete.topic) ? paquete : null;
    },
  });

  aedes.on("clientReady", (cliente) => {
    registrar(`conectado ${cliente.id}`);
    conectados.set(cliente.id, cliente);
    if ((ordenes.get(cliente.id) ?? 0) !== ordenesAlConectar.get(cliente)) cliente.close();
  });
  aedes.on("clientDisconnect", (cliente) => {
    registrar(`desconectado ${cliente.id}`);
    if (conectados.get(cliente.id) === cliente) conectados.delete(cliente.id);
  });
  // Los rechazos de autenticación ya quedan registrados arriba.
  aedes.on("clientError", (cliente, error) => {
    if (identidades.has(cliente)) registrar(`error de ${cliente.id}: ${error.message}`);
  });
  await aedes.listen();

  // Solo la plataforma puede publicar en este tema (ver permisos).
  const desconectar = (carga: string) => {
    const orden = esquemaDesconectar.safeParse(leerJson(carga));
    if (!orden.success) return registrar("orden de desconexión mal formada");
    const { mac } = orden.data;
    ordenes.set(mac, (ordenes.get(mac) ?? 0) + 1);
    const cliente = conectados.get(mac);
    if (!cliente) return;
    registrar(`desconexión ordenada de ${mac}`);
    cliente.close();
  };
  await new Promise<void>((listo) => {
    aedes.subscribe(
      TEMA_DESCONECTAR,
      (paquete, entregado) => {
        desconectar(paquete.payload.toString());
        entregado();
      },
      () => listo(),
    );
  });

  const abrir = (entrada: Entrada, puerto: number) => {
    const servidor = createServer((socket) => {
      const conexion = new ConexionLimitada(socket, () =>
        registrar(`paquete demasiado grande desde ${socket.remoteAddress} (${entrada})`),
      );
      entradas.set(conexion, entrada);
      aedes.handle(conexion);
    });
    servidor.maxConnections = MAXIMO_CONEXIONES;
    return escuchar(servidor, puerto);
  };
  const dispositivos = await abrir("dispositivos", config.puertoDispositivos);
  const plataforma = await abrir("plataforma", config.puertoPlataforma);

  return {
    puertoDispositivos: puertoDe(dispositivos),
    puertoPlataforma: puertoDe(plataforma),
    async cerrar() {
      const cerrados = [dispositivos, plataforma].map(
        (servidor) => new Promise<void>((listo) => servidor.close(() => listo())),
      );
      await new Promise<void>((listo) => aedes.close(() => listo()));
      await Promise.all(cerrados);
    },
  };
}

function escuchar(servidor: Server, puerto: number): Promise<Server> {
  return new Promise((listo, fallar) => {
    servidor.once("error", fallar);
    servidor.listen(puerto, () => {
      servidor.off("error", fallar);
      listo(servidor);
    });
  });
}

function leerJson(texto: string): unknown {
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

const puertoDe = (servidor: Server) => (servidor.address() as AddressInfo).port;
