import type { VistaGateway } from "@iot/compartido";
import { huella } from "../claves.js";
import type { BaseDeDatos } from "../db.js";
import { ErrorHttp } from "../errores.js";
import type { Prisma } from "../generado/prisma/client.js";
import type { Mensajeria } from "../mensajeria.js";

const CON_NODOS = {
  nodos: {
    select: { id: true, mac: true, codigo: true, activo: true },
    orderBy: { codigo: "asc" },
  },
} satisfies Prisma.GatewayInclude;

type Fila = Prisma.GatewayGetPayload<{ include: typeof CON_NODOS }>;

/** Lo que sale por la API: nunca los resúmenes completos de las claves. */
function vista(g: Fila): VistaGateway {
  return {
    id: g.id,
    mac: g.mac,
    nombre: g.nombre,
    estado: g.estado,
    huella: huella(g.claveHash),
    huellaPendiente: g.clavePendienteHash && huella(g.clavePendienteHash),
    firmware: g.firmware,
    ultimaConexion: g.ultimaConexion?.toISOString() ?? null,
    creadoEn: g.creadoEn.toISOString(),
    nodos: g.nodos,
  };
}

export function gestionDeGateways(
  bd: BaseDeDatos,
  mensajeria: Mensajeria,
  registrar: (mensaje: string) => void = console.log,
) {
  async function buscar(id: number) {
    const gateway = await bd.gateway.findUnique({ where: { id }, include: CON_NODOS });
    if (!gateway) throw new ErrorHttp(404, "Ese gateway no existe");
    return gateway;
  }

  /** Aplica el cambio solo si la fila sigue como se leyó. */
  async function cambiar(
    id: number,
    condicion: Prisma.GatewayWhereInput,
    datos: Prisma.GatewayUpdateManyMutationInput,
  ) {
    const { count } = await bd.gateway.updateMany({ where: { ...condicion, id }, data: datos });
    if (!count) throw new ErrorHttp(409, "El gateway cambió; vuelve a cargar la lista");
    return vista(await buscar(id));
  }

  /**
   * El cambio ya está guardado: un fallo al avisar por MQTT se registra y no
   * deshace la operación. La configuración se republica al reconectar.
   */
  async function avisar(...avisos: (() => Promise<void>)[]) {
    for (const aviso of avisos) {
      await aviso().catch((error: Error) => registrar(`Aviso MQTT fallido: ${error.message}`));
    }
  }

  return {
    async listar(): Promise<VistaGateway[]> {
      const filas = await bd.gateway.findMany({ include: CON_NODOS, orderBy: { id: "asc" } });
      return filas.map(vista);
    },

    async aprobar(id: number, huellaVista: string) {
      const g = await buscar(id);
      if (g.estado !== "pendiente") throw new ErrorHttp(409, "El gateway no está pendiente");
      exigirHuella(g.claveHash, huellaVista);
      const resultado = await cambiar(
        id,
        { estado: "pendiente", claveHash: g.claveHash },
        { estado: "aprobado" },
      );
      await avisar(() => mensajeria.publicarConfig(g.mac));
      return resultado;
    },

    async aprobarClave(id: number, huellaVista: string) {
      const g = await buscar(id);
      const nueva = g.clavePendienteHash;
      if (!nueva) throw new ErrorHttp(409, "No hay un cambio de clave pendiente");
      exigirHuella(nueva, huellaVista);
      const resultado = await cambiar(
        id,
        { clavePendienteHash: nueva },
        { claveHash: nueva, clavePendienteHash: null },
      );
      // La conexión vigente usa la clave anterior.
      await avisar(() => mensajeria.desconectar(g.mac));
      return resultado;
    },

    async rechazarClave(id: number) {
      const g = await buscar(id);
      if (!g.clavePendienteHash) throw new ErrorHttp(409, "No hay un cambio de clave pendiente");
      return cambiar(
        id,
        { clavePendienteHash: g.clavePendienteHash },
        { clavePendienteHash: null },
      );
    },

    async renombrar(id: number, nombre: string | null) {
      await buscar(id);
      return cambiar(id, {}, { nombre });
    },

    async desactivar(id: number) {
      const g = await buscar(id);
      if (g.estado === "desactivado") throw new ErrorHttp(409, "El gateway ya está desactivado");
      const resultado = await cambiar(
        id,
        { estado: g.estado },
        { estado: "desactivado", clavePendienteHash: null },
      );
      await avisar(
        () => mensajeria.desconectar(g.mac),
        () => mensajeria.borrarConfig(g.mac),
      );
      return resultado;
    },

    /** Vuelve aprobado con la clave que tenía; la retoma al reiniciar. */
    async reactivar(id: number) {
      const g = await buscar(id);
      if (g.estado !== "desactivado") throw new ErrorHttp(409, "El gateway no está desactivado");
      const resultado = await cambiar(id, { estado: "desactivado" }, { estado: "aprobado" });
      await avisar(() => mensajeria.publicarConfig(g.mac));
      return resultado;
    },
  };
}

function exigirHuella(claveHash: string, huellaVista: string) {
  if (huella(claveHash) !== huellaVista) {
    throw new ErrorHttp(409, "La clave cambió desde que se mostró; revisa la huella");
  }
}
