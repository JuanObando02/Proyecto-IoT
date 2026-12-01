/** Un monitoreo: su estado, la temperatura en el tiempo y sus eventos. */
import {
  AVISO_RECIENTE_S,
  LIMITE_HISTORIAL,
  type PaginaEventos,
  type VistaResumen,
} from "@iot/compartido";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../api";
import { Cargando } from "../componentes/Cargando";
import { Icono } from "../componentes/Icono";
import { Pagina } from "../componentes/Pagina";
import { Pastilla } from "../componentes/Pastilla";
import { TablaEventos } from "../componentes/TablaEventos";
import { consultaDe, cumple, type Filtro, useConsulta } from "../datos";
import type { Aviso } from "../enVivo";
import { situacionDe, SITUACIONES } from "../estado";
import { fechaHora, grados, hace, valorDe } from "../formato";
import { GraficaTemperatura } from "../grafica/GraficaTemperatura";
import { useRango } from "../rango";
import { ahora as horaActual, useAhora } from "../reloj";
import { EstadoDeGateway, textoDeAlertas } from "./Resumen";

const PERIODOS = [
  { nombre: "1 hora", horas: 1 },
  { nombre: "6 horas", horas: 6 },
  { nombre: "24 horas", horas: 24 },
  { nombre: "Todo", horas: 0 },
] as const;

function Temperatura({ id, abierto }: { id: number; abierto: boolean }) {
  // Un monitoreo terminado puede ser antiguo: se muestra entero.
  const [elegido, setElegido] = useState<number | null>(null);
  const horas = elegido ?? (abierto ? 6 : 0);
  const { rango } = useRango();

  const { datos, error } = useConsulta(
    `temperatura-${id}-${horas}`,
    () =>
      api<PaginaEventos>(
        `/api/eventos${consultaDe(
          {
            monitoreoId: id,
            tipo: "temperatura",
            ...(horas && {
              desde: new Date(horaActual().getTime() - horas * 3600_000).toISOString(),
            }),
          },
          { limite: LIMITE_HISTORIAL.maximo },
        )}`,
      ),
    {
      alAvisar: (a) =>
        a.nombre === "listo" ||
        (a.nombre === "evento" && a.datos.tipo === "temperatura" && a.datos.monitoreo?.id === id),
      cadaMs: 60_000,
    },
  );
  const lecturas = datos?.eventos
    .map((e) => ({ t: Date.parse(e.medidoEn), valor: e.valor, alerta: e.alerta }))
    .reverse();

  return (
    <section className="tarjeta">
      <div className="fila titulo-seccion">
        <h2>Temperatura</h2>
        <div className="periodos" role="group" aria-label="Periodo">
          {PERIODOS.map((p) => (
            <button
              key={p.horas}
              className="boton"
              aria-pressed={horas === p.horas}
              onClick={() => setElegido(p.horas)}
            >
              {p.nombre}
            </button>
          ))}
        </div>
      </div>
      {error && <Cargando error={error} />}
      {!lecturas ? (
        !error && <Cargando />
      ) : lecturas.length === 0 ? (
        <p className="vacio">No hay lecturas de temperatura en este periodo.</p>
      ) : (
        <GraficaTemperatura lecturas={lecturas} rango={rango} />
      )}
      {datos?.siguiente && (
        <p className="suave">Se muestran las {LIMITE_HISTORIAL.maximo} lecturas más recientes.</p>
      )}
      <p>
        <Link to={`/historial?monitoreoId=${id}&tipo=temperatura`}>Ver las lecturas en tabla</Link>
      </p>
    </section>
  );
}

const POR_PAGINA = 10;

const FILTROS: { nombre: string; filtro: Filtro }[] = [
  { nombre: "Todos", filtro: {} },
  { nombre: "Alertas", filtro: { alertas: "1" } },
  { nombre: "Temperatura", filtro: { tipo: "temperatura" } },
  { nombre: "Aperturas", filtro: { tipo: "apertura" } },
  { nombre: "Impactos", filtro: { tipo: "impacto" } },
  { nombre: "Errores", filtro: { tipo: "error_sensor" } },
];

function Eventos({ id }: { id: number }) {
  const [elegido, setElegido] = useState(0);
  /** El cursor de cada página por la que se ha avanzado; la primera no tiene. */
  const [cursores, setCursores] = useState<string[]>([]);
  const cursor = cursores.at(-1);
  const filtro: Filtro = { monitoreoId: id, ...FILTROS[elegido]!.filtro };
  const consulta = consultaDe(filtro, { limite: POR_PAGINA, ...(cursor && { cursor }) });

  const { datos, error } = useConsulta(
    `eventos${consulta}`,
    () => api<PaginaEventos>(`/api/eventos${consulta}`),
    {
      // Lo nuevo entra por la primera página; las demás no se mueven.
      alAvisar: (a) =>
        a.nombre === "listo" || (!cursor && a.nombre === "evento" && cumple(a.datos, filtro)),
    },
  );
  const siguiente = datos?.siguiente;

  function filtrar(indice: number) {
    setElegido(indice);
    setCursores([]);
  }

  return (
    <section>
      <div className="fila titulo-seccion">
        <h2>Eventos</h2>
        <a className="boton" href={`/api/eventos/csv${consultaDe(filtro)}`} download>
          Descargar CSV
        </a>
      </div>
      <div className="periodos filtro-eventos" role="group" aria-label="Filtrar eventos">
        {FILTROS.map((f, i) => (
          <button
            key={f.nombre}
            className="boton"
            aria-pressed={elegido === i}
            onClick={() => filtrar(i)}
          >
            {f.nombre}
          </button>
        ))}
      </div>
      {error && <Cargando error={error} />}
      {!datos ? (
        !error && <Cargando />
      ) : datos.eventos.length === 0 ? (
        <p className="tarjeta vacio">
          {elegido ? "No hay eventos con este filtro." : "Todavía no ha llegado ningún evento."}
        </p>
      ) : (
        <TablaEventos eventos={datos.eventos} conEnvio={false} />
      )}
      {(cursor || siguiente) && (
        <nav className="paginas" aria-label="Páginas de eventos">
          <button
            className="boton"
            disabled={!cursor}
            onClick={() => setCursores(cursores.slice(0, -1))}
          >
            ← Más recientes
          </button>
          <span className="suave">Página {cursores.length + 1}</span>
          <button
            className="boton"
            disabled={!siguiente}
            onClick={() => siguiente && setCursores([...cursores, siguiente])}
          >
            Más antiguos →
          </button>
        </nav>
      )}
    </section>
  );
}

/** Nota en rojo mientras lo ocurrido sea reciente. */
function AvisoReciente({
  texto,
  medidoEn,
  instante,
}: {
  texto: string;
  medidoEn: string;
  instante: Date;
}) {
  if (instante.getTime() - Date.parse(medidoEn) > AVISO_RECIENTE_S * 1000) return null;
  return (
    <p className="aviso-reciente" role="alert">
      <Icono nombre="alerta" />
      <span>
        <strong>{texto}</strong>
        <small>{hace(medidoEn, instante)}</small>
      </span>
    </p>
  );
}

export function Monitoreo() {
  const id = Number(useParams().id);
  const instante = useAhora();
  const esDeEste = (a: Aviso) =>
    a.nombre === "listo" ||
    a.nombre === "gateway" ||
    (a.nombre === "monitoreo" && a.datos.id === id) ||
    (a.nombre === "evento" && a.datos.monitoreo?.id === id);
  const { datos, error } = useConsulta(
    `monitoreo-${id}`,
    () => api<VistaResumen>(`/api/monitoreos/${id}/resumen`),
    { alAvisar: esDeEste, cadaMs: 60_000 },
  );

  if (!datos) {
    return (
      <Pagina titulo="Monitoreo">
        <Cargando error={error} />
      </Pagina>
    );
  }
  const { monitoreo, temperatura, gatewayEnLinea, ultimoImpacto, ultimaApertura } = datos;
  const situacion = SITUACIONES[situacionDe(datos, instante)];
  const { pedido, equipo } = monitoreo;

  return (
    <Pagina
      titulo={monitoreo.nevera.etiqueta}
      descripcion={`${pedido.codigo} · ${pedido.origen} → ${pedido.destino}`}
    >
      {error && <Cargando error={error} />}
      <section className="tarjeta ficha">
        <div>
          <div className="lectura">
            <p className="temperatura">{temperatura ? grados(temperatura.valor) : "—"}</p>
            {!monitoreo.fin && ultimoImpacto && (
              <AvisoReciente
                texto={`Impacto de ${valorDe({ tipo: "impacto", ...ultimoImpacto })}`}
                medidoEn={ultimoImpacto.medidoEn}
                instante={instante}
              />
            )}
            {!monitoreo.fin && ultimaApertura && (
              <AvisoReciente
                texto="Se abrió la nevera"
                medidoEn={ultimaApertura.medidoEn}
                instante={instante}
              />
            )}
          </div>
          <p className="suave">
            {temperatura ? `Medida ${hace(temperatura.medidoEn, instante)}` : "Aún sin lecturas"}
          </p>
          <div className="fila inicio">
            <Pastilla tono={situacion.tono}>{situacion.texto}</Pastilla>
            {!monitoreo.fin && gatewayEnLinea !== undefined && (
              <EstadoDeGateway enLinea={gatewayEnLinea} />
            )}
          </div>
          <p className="detalle">{textoDeAlertas(datos)}</p>
        </div>
        <dl>
          <dt>Cliente</dt>
          <dd>{pedido.cliente.nombre ?? pedido.cliente.usuario}</dd>
          <dt>Nevera</dt>
          <dd>{monitoreo.nevera.codigo}</dd>
          <dt>Nodo</dt>
          <dd>{monitoreo.nodo.codigo}</dd>
          {equipo?.gateway && (
            <>
              <dt>Gateway</dt>
              <dd>{equipo.gateway.nombre ?? equipo.gateway.mac}</dd>
            </>
          )}
          <dt>Inicio</dt>
          <dd>{fechaHora(monitoreo.inicio)}</dd>
          {monitoreo.fin && (
            <>
              <dt>Fin</dt>
              <dd>{fechaHora(monitoreo.fin)}</dd>
            </>
          )}
        </dl>
      </section>
      <Temperatura id={id} abierto={!monitoreo.fin} />
      <Eventos id={id} />
    </Pagina>
  );
}
