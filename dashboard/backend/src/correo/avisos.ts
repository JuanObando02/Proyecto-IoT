// Avisa por correo al cliente cuando aparece una alerta en uno de sus envíos.
// Solo la primera de cada tipo en cada monitoreo: el resto se ve en la web.
import type { RangoTemperatura, TipoEvento } from "@iot/compartido";
import { leerRango } from "../ajustes/rango.js";
import { fechaEnColombia, SENSORES } from "../consultas/formato.js";
import type { BaseDeDatos } from "../db.js";
import type { Correo, Enviar } from "./resend.js";

export interface DatosDelAviso {
  tipo: TipoEvento;
  valor: number;
  medidoEn: Date;
  monitoreoId: number;
  pedido: { codigo: string; origen: string; destino: string };
  nevera: { codigo: string; etiqueta: string };
  /** El vigente al enviar el aviso. */
  rango: RangoTemperatura;
}

export interface Presentacion {
  nombreApp: string;
  /** Dirección de la web, para enlazar el monitoreo. */
  urlWeb?: string | undefined;
}

const numero = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });

type Descripcion = (valor: number, rango: RangoTemperatura) => [titulo: string, detalle: string];

const QUE_PASO: Record<TipoEvento, Descripcion> = {
  temperatura: (v, { minimo, maximo }) => [
    "Temperatura fuera de rango",
    `${numero.format(v)} °C (el rango es de ${numero.format(minimo)} a ${numero.format(maximo)} °C)`,
  ],
  apertura: (v) => ["Se abrió la nevera", `Tapa a ${numero.format(v)} cm`],
  impacto: (v) => ["Impacto detectado", `${numero.format(v)} g`],
  error_sensor: (v) => ["Falla de un sensor", `Sensor ${SENSORES[v] ?? v}`],
};

const escapar = (texto: string) => texto.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function redactar(
  aviso: DatosDelAviso,
  { nombreApp, urlWeb }: Presentacion,
): Omit<Correo, "para"> {
  const [titulo, detalle] = QUE_PASO[aviso.tipo](aviso.valor, aviso.rango);
  const { pedido, nevera } = aviso;
  const enlace = urlWeb && new URL(`/monitoreos/${aviso.monitoreoId}`, urlWeb).href;
  const filas: [string, string][] = [
    ["Detalle", detalle],
    ["Medido", `${fechaEnColombia(aviso.medidoEn)} (hora de Colombia)`],
    ["Pedido", `${pedido.codigo}: ${pedido.origen} → ${pedido.destino}`],
    ["Nevera", `${nevera.etiqueta} (${nevera.codigo})`],
  ];
  const nota =
    "Solo se envía el primer aviso de cada tipo en cada monitoreo. El resto se ve en la web.";
  return {
    asunto: `${nombreApp}: ${titulo.toLowerCase()} en ${nevera.etiqueta} (${pedido.codigo})`,
    texto: [
      titulo,
      "",
      ...filas.map(([nombre, valor]) => `${nombre}: ${valor}`),
      ...(enlace ? ["", `Ver el envío: ${enlace}`] : []),
      "",
      nota,
    ].join("\n"),
    html: [
      `<h2>${escapar(titulo)}</h2>`,
      "<table>",
      ...filas.map(
        ([nombre, valor]) => `<tr><td><b>${nombre}</b></td><td>${escapar(valor)}</td></tr>`,
      ),
      "</table>",
      enlace ? `<p><a href="${escapar(enlace)}">Ver el envío</a></p>` : "",
      `<p><small>${nota}</small></p>`,
    ].join(""),
  };
}

export interface OpcionesAvisos extends Presentacion {
  bd: BaseDeDatos;
  enviar: Enviar;
  registrar?: (mensaje: string) => void;
  /** Tras un envío fallido no se intenta ningún otro durante este tiempo. */
  pausaMs?: number;
}

export function crearAvisosPorCorreo(opciones: OpcionesAvisos) {
  const { bd, enviar, registrar = console.log, pausaMs = 60_000 } = opciones;
  let pausadoHasta = 0;

  async function avisar(eventoId: string) {
    if (Date.now() < pausadoHasta) return;
    const evento = await bd.evento.findUnique({
      where: { id: eventoId },
      include: { sesion: { include: { nevera: true, pedido: { include: { cliente: true } } } } },
    });
    if (!evento?.alerta || !evento.sesion) return;
    const { sesion, tipo } = evento;
    const { cliente } = sesion.pedido;
    if (!cliente.activo || !cliente.correo) return;

    // Quien consigue anotar el aviso es quien lo envía: así sale una sola vez,
    // también tras reiniciar.
    const anotado = { sesionId: sesion.id, tipo };
    const { count } = await bd.avisoCorreo.createMany({
      data: [{ ...anotado, eventoId }],
      skipDuplicates: true,
    });
    if (!count) return;

    try {
      const correo = redactar(
        {
          tipo,
          valor: evento.valor,
          medidoEn: evento.medidoEn,
          monitoreoId: sesion.id,
          pedido: sesion.pedido,
          nevera: sesion.nevera,
          rango: await leerRango(bd),
        },
        opciones,
      );
      await enviar({ para: cliente.correo, ...correo }, `aviso-${eventoId}`);
    } catch (error) {
      // La siguiente alerta de este tipo lo volverá a intentar.
      await bd.avisoCorreo.deleteMany({ where: anotado });
      pausadoHasta = Date.now() + pausaMs;
      throw error;
    }
    registrar(`Correo: aviso de ${tipo} del monitoreo ${sesion.id} enviado`);
  }

  // De uno en uno, para no pasar el límite de peticiones del servicio.
  let fila = Promise.resolve();

  return {
    /** No devuelve nada que esperar: la ingesta no depende del correo. */
    eventoGuardado(id: string) {
      fila = fila
        .then(() => avisar(id))
        .catch((error: Error) => registrar(`Correo: no se envió un aviso: ${error.message}`));
    },
    /** Se resuelve cuando termina lo pendiente. */
    esperar: () => fila,
  };
}

export type AvisosPorCorreo = ReturnType<typeof crearAvisosPorCorreo>;
