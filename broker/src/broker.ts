import { createServer, type AddressInfo, type Server } from "node:net";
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

  const aedes = new Aedes({
    connectTimeout: 10_000,
    maxTopicLevels: 8,
    authenticate(cliente, usuario, clave, listo) {
      const entrada = entradas.get(cliente.conn);
      if (!entrada) return listo(null, false);
      autenticar(
        { entrada, clientId: cliente.id, usuario, clave: clave?.toString("utf8") },
        { clavePlataforma: config.clavePlataforma, verificarGateway },
      ).then((resultado) => {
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

  aedes.on("clientReady", (cliente) => registrar(`conectado ${cliente.id}`));
  aedes.on("clientDisconnect", (cliente) => registrar(`desconectado ${cliente.id}`));
  // Los rechazos de autenticación ya quedan registrados arriba.
  aedes.on("clientError", (cliente, error) => {
    if (identidades.has(cliente)) registrar(`error de ${cliente.id}: ${error.message}`);
  });
  await aedes.listen();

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

const puertoDe = (servidor: Server) => (servidor.address() as AddressInfo).port;
