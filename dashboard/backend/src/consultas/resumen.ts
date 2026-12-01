/** Estado actual de cada monitoreo. */
import {
  sinDatosRecientes,
  TIPOS_EVENTO,
  type TipoEvento,
  type VistaMonitoreo,
  type VistaResumen,
  type VistaSesion,
} from "@iot/compartido";
import type { BaseDeDatos } from "../db.js";
import type { gestionDeMonitoreos } from "../envios/monitoreos.js";
import { gatewayEnLinea } from "../gateways/estado.js";

const sinAlertas = () =>
  Object.fromEntries(TIPOS_EVENTO.map((tipo) => [tipo, 0])) as Record<TipoEvento, number>;

export function consultasDeResumen(
  bd: BaseDeDatos,
  monitoreos: ReturnType<typeof gestionDeMonitoreos>,
  ahora: () => Date = () => new Date(),
) {
  async function resumir(lista: VistaMonitoreo[]): Promise<VistaResumen[]> {
    const ids = lista.map((m) => m.id);
    const macs = lista.flatMap((m) => m.equipo?.gateway?.mac ?? []);
    const [conteos, temperaturas, impactos, aperturas, gateways] = await Promise.all([
      bd.evento.groupBy({
        by: ["sesionId", "tipo"],
        where: { sesionId: { in: ids }, alerta: true },
        _count: { _all: true },
      }),
      Promise.all(
        ids.map((sesionId) =>
          bd.evento.findFirst({
            where: { sesionId, tipo: "temperatura" },
            orderBy: [{ medidoEn: "desc" }, { id: "desc" }],
            select: { valor: true, medidoEn: true, alerta: true },
          }),
        ),
      ),
      Promise.all(
        ids.map((sesionId) =>
          bd.evento.findFirst({
            where: { sesionId, tipo: "impacto" },
            orderBy: [{ medidoEn: "desc" }, { id: "desc" }],
            select: { valor: true, medidoEn: true, saturado: true },
          }),
        ),
      ),
      Promise.all(
        ids.map((sesionId) =>
          bd.evento.findFirst({
            where: { sesionId, tipo: "apertura" },
            orderBy: [{ medidoEn: "desc" }, { id: "desc" }],
            select: { medidoEn: true },
          }),
        ),
      ),
      bd.gateway.findMany({
        where: { mac: { in: macs } },
        select: { mac: true, ultimaConexion: true, ultimoEstado: true },
      }),
    ]);

    const instante = ahora();
    return lista.map((monitoreo, i) => {
      const ultima = temperaturas[i];
      const impacto = impactos[i];
      const apertura = aperturas[i];
      const alertas = sinAlertas();
      for (const conteo of conteos) {
        if (conteo.sesionId === monitoreo.id) alertas[conteo.tipo] = conteo._count._all;
      }
      const gateway = gateways.find((g) => g.mac === monitoreo.equipo?.gateway?.mac);
      return {
        monitoreo,
        temperatura: ultima ? { ...ultima, medidoEn: ultima.medidoEn.toISOString() } : null,
        ultimoImpacto: impacto ? { ...impacto, medidoEn: impacto.medidoEn.toISOString() } : null,
        ultimaApertura: apertura ? { medidoEn: apertura.medidoEn.toISOString() } : null,
        sinDatosRecientes:
          monitoreo.fin === null &&
          sinDatosRecientes(ultima?.medidoEn ?? new Date(monitoreo.inicio), instante),
        alertas,
        ...(monitoreo.equipo && {
          gatewayEnLinea: gateway ? gatewayEnLinea(gateway, instante) : null,
        }),
      };
    });
  }

  return {
    /** Los monitoreos abiertos que puede ver quien pregunta. */
    async abiertos(quien: VistaSesion) {
      return resumir(await monitoreos.listar(quien, { soloAbiertos: true }));
    },

    async uno(id: number, quien: VistaSesion) {
      const [resumen] = await resumir([await monitoreos.obtener(id, quien)]);
      return resumen!;
    },
  };
}
