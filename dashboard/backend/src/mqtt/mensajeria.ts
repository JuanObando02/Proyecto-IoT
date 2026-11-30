/** Configuración retenida y órdenes de desconexión (docs/PROTOCOLO.md, 3.3 y 3.5). */
import { type Config, TEMA_DESCONECTAR, temaGateway, VERSION_PROTOCOLO } from "@iot/compartido";
import type { MqttClient } from "mqtt";
import type { BaseDeDatos } from "../db.js";
import type { Mensajeria } from "../mensajeria.js";

export interface OpcionesMensajeria {
  cliente: Pick<MqttClient, "connected" | "publishAsync">;
  bd: BaseDeDatos;
  registrar: (mensaje: string) => void;
  /** Máximo que se espera la confirmación del broker. */
  esperaMs?: number;
  /** Pausa antes de repetir una sincronización que falló. */
  reintentoMs?: number;
}

export function crearMensajeria(opciones: OpcionesMensajeria) {
  const { cliente, bd, registrar, esperaMs = 5000, reintentoMs = 5000 } = opciones;

  async function publicar(tema: string, carga: string, retain: boolean) {
    // Sin conexión no se encola: quien hizo el cambio no debe quedarse
    // esperando, y al reconectar se sincroniza todo.
    if (!cliente.connected) throw new Error("sin conexión con el broker");
    let reloj: NodeJS.Timeout | undefined;
    const vencido = new Promise<never>((_listo, fallar) => {
      reloj = setTimeout(() => fallar(new Error("el broker no confirmó a tiempo")), esperaMs);
    });
    try {
      await Promise.race([cliente.publishAsync(tema, carga, { qos: 1, retain }), vencido]);
    } finally {
      clearTimeout(reloj);
    }
  }

  // Una publicación a la vez por gateway, leyendo la base dentro del turno:
  // así la última publicada es siempre la del estado más reciente.
  const filas = new Map<string, Promise<unknown>>();
  function sincronizar(mac: string): Promise<void> {
    const turno = (filas.get(mac) ?? Promise.resolve())
      .catch(() => {})
      .then(async () => {
        const gateway = await bd.gateway.findUnique({
          where: { mac },
          select: {
            estado: true,
            nodos: {
              where: { activo: true },
              select: { mac: true, codigo: true },
              orderBy: { codigo: "asc" },
            },
          },
        });
        const config: Config | null =
          gateway?.estado === "aprobado" ? { v: VERSION_PROTOCOLO, nodos: gateway.nodos } : null;
        // Un retenido vacío borra la configuración anterior.
        await publicar(temaGateway(mac, "config"), config ? JSON.stringify(config) : "", true);
      })
      .finally(() => {
        if (filas.get(mac) === turno) filas.delete(mac);
      });
    filas.set(mac, turno);
    return turno;
  }

  /** Órdenes que no se pudieron entregar; se repiten al reconectar. */
  const porDesconectar = new Set<string>();
  async function desconectar(mac: string) {
    porDesconectar.add(mac);
    await publicar(TEMA_DESCONECTAR, JSON.stringify({ mac }), false);
    porDesconectar.delete(mac);
  }

  /** Deja el broker de acuerdo con la base, que pudo cambiar mientras no se veían. */
  async function sincronizarTodo() {
    const gateways = await bd.gateway.findMany({
      where: { estado: { in: ["aprobado", "desactivado"] } },
      select: { mac: true, estado: true },
    });
    for (const { mac, estado } of gateways) {
      if (estado === "desactivado") porDesconectar.add(mac);
    }
    for (const mac of porDesconectar) await desconectar(mac);
    for (const { mac } of gateways) await sincronizar(mac);
  }

  let reloj: NodeJS.Timeout | undefined;
  /** Se llama en cada conexión; repite hasta lograrlo mientras siga conectado. */
  async function alConectar() {
    clearTimeout(reloj);
    try {
      await sincronizarTodo();
    } catch (error) {
      registrar(`MQTT: no se pudo sincronizar: ${(error as Error).message}`);
      if (cliente.connected) reloj = setTimeout(alConectar, reintentoMs);
    }
  }

  const mensajeria: Mensajeria = {
    publicarConfig: sincronizar,
    borrarConfig: sincronizar,
    desconectar,
  };

  return {
    mensajeria,
    alConectar,
    cerrar: () => clearTimeout(reloj),
  };
}
