// Reparte lo que acaba de pasar entre las sesiones web abiertas. Vive en la
// memoria del backend: hay una sola instancia.
import type { AvisosEnVivo, RangoTemperatura, VistaSesion } from "@iot/compartido";
import { CON_RELACIONES, vistaDeEvento } from "../consultas/eventos.js";
import type { BaseDeDatos } from "../db.js";

export type Aviso = {
  [N in keyof AvisosEnVivo]: { nombre: N; datos: AvisosEnVivo[N] };
}[keyof AvisosEnVivo];

export interface Suscriptor {
  usuario: VistaSesion;
  enviar(aviso: Aviso): void;
  cerrar(): void;
}

export function crearNovedades(
  bd: BaseDeDatos,
  registrar: (mensaje: string) => void = console.log,
) {
  const suscriptores = new Set<Suscriptor>();

  /** El operador recibe todo; un cliente, solo lo que lleva su `id`. */
  function difundir(aviso: Aviso, clienteId: number | null) {
    for (const suscriptor of suscriptores) {
      const { id, rol } = suscriptor.usuario;
      if (rol === "operador" || id === clienteId) suscriptor.enviar(aviso);
    }
  }

  // Los eventos se anuncian en el orden en que se guardaron.
  let fila = Promise.resolve();

  return {
    suscribir(suscriptor: Suscriptor) {
      suscriptores.add(suscriptor);
      return () => void suscriptores.delete(suscriptor);
    },

    /** No devuelve nada que esperar: la ingesta no depende de la web. */
    eventoGuardado(id: string) {
      if (!suscriptores.size) return;
      fila = fila
        .then(async () => {
          const evento = await bd.evento.findUnique({ where: { id }, include: CON_RELACIONES });
          if (!evento) return;
          difundir(
            { nombre: "evento", datos: vistaDeEvento(evento) },
            evento.sesion?.pedido.clienteId ?? null,
          );
        })
        .catch((error: Error) => registrar(`En vivo: no se anunció un evento: ${error.message}`));
    },

    monitoreoCambiado(id: number, clienteId: number) {
      difundir({ nombre: "monitoreo", datos: { id } }, clienteId);
    },

    gatewayCambiado(mac: string) {
      difundir({ nombre: "gateway", datos: { mac } }, null);
    },

    /** Lo reciben todos: también los clientes ven el rango. */
    rangoCambiado(rango: RangoTemperatura) {
      for (const suscriptor of suscriptores) suscriptor.enviar({ nombre: "rango", datos: rango });
    },

    /** Al desactivar una cuenta o cambiar su clave. */
    cerrarUsuario(id: number) {
      for (const suscriptor of suscriptores) {
        if (suscriptor.usuario.id === id) suscriptor.cerrar();
      }
    },

    cerrar() {
      for (const suscriptor of suscriptores) suscriptor.cerrar();
    },

    /** Conexiones abiertas. */
    abiertas: () => suscriptores.size,
  };
}

export type Novedades = ReturnType<typeof crearNovedades>;
