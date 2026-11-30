// Registro de gateways: la tabla de la sección 2 de docs/PROTOCOLO.md.
import type { EstadoRegistro, Registro } from "@iot/compartido";
import { iguales, resumen } from "../claves.js";
import type { BaseDeDatos } from "../db.js";
import { ErrorHttp } from "../errores.js";
import { Prisma } from "../generado/prisma/client.js";

/** Tope de gateways sin aprobar, para que nadie llene la base con MAC inventadas. */
export const MAXIMO_PENDIENTES = 50;

export interface ResultadoRegistro {
  codigo: 200 | 202 | 403;
  estado: EstadoRegistro;
}

export async function registrarGateway(
  bd: BaseDeDatos,
  { mac, clave, firmware }: Registro,
): Promise<ResultadoRegistro> {
  const claveHash = resumen(clave);

  // Cada cambio exige que la fila siga como se leyó: el registro no tiene
  // autenticación y no debe pisar una aprobación hecha en ese instante. Si la
  // fila cambió, se vuelve a leer.
  for (let intento = 0; intento < 3; intento++) {
    const gateway = await bd.gateway.findUnique({ where: { mac } });

    if (!gateway) {
      const pendientes = await bd.gateway.count({ where: { estado: "pendiente" } });
      if (pendientes >= MAXIMO_PENDIENTES) {
        throw new ErrorHttp(429, "Hay demasiados gateways pendientes de aprobación");
      }
      try {
        await bd.gateway.create({ data: { mac, claveHash, firmware: firmware ?? null } });
      } catch (error) {
        if (yaExiste(error)) continue;
        throw error;
      }
      return { codigo: 202, estado: "pendiente" };
    }

    if (gateway.estado === "desactivado") return { codigo: 403, estado: "desactivado" };

    if (gateway.estado === "pendiente") {
      // Una clave distinta reemplaza a la anterior: se reflasheó sin aprobar.
      const { count } = await bd.gateway.updateMany({
        where: { id: gateway.id, estado: "pendiente" },
        data: { claveHash, ...(firmware && { firmware }) },
      });
      if (count) return { codigo: 202, estado: "pendiente" };
      continue;
    }

    const mismaClave = iguales(gateway.claveHash, claveHash);
    const { count } = await bd.gateway.updateMany({
      where: { id: gateway.id, estado: "aprobado", claveHash: gateway.claveHash },
      // Con otra clave, la vigente sigue activa hasta que se apruebe el cambio.
      data: mismaClave
        ? { clavePendienteHash: null, ...(firmware && { firmware }) }
        : { clavePendienteHash: claveHash },
    });
    if (!count) continue;
    return mismaClave
      ? { codigo: 200, estado: "aprobado" }
      : { codigo: 202, estado: "cambio_pendiente" };
  }
  throw new ErrorHttp(409, "El registro cambió mientras se procesaba; reintentar");
}

const yaExiste = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
