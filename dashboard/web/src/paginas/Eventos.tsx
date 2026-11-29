/** Alertas e historial: la misma lista filtrable. */
import { TIPOS_EVENTO, type TipoEvento, type VistaMonitoreo } from "@iot/compartido";
import { useSearchParams } from "react-router";
import { api } from "../api";
import { Cargando } from "../componentes/Cargando";
import { Pagina } from "../componentes/Pagina";
import { TablaEventos } from "../componentes/TablaEventos";
import { consultaDe, type Filtro, useConsulta, useEventos } from "../datos";
import { inicioDeDia, NOMBRES_TIPO } from "../formato";

const FORMATO_DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Los filtros viven en la dirección: se pueden enlazar y volver atrás. */
function useFiltros(base: Filtro) {
  const [parametros, setParametros] = useSearchParams();
  const leer = (nombre: string) => parametros.get(nombre) ?? "";
  const monitoreoId = Number(leer("monitoreoId"));
  const tipo = TIPOS_EVENTO.find((t) => t === leer("tipo"));
  const dia = (nombre: string) => (FORMATO_DIA.test(leer(nombre)) ? leer(nombre) : "");
  const desde = dia("desde");
  const hasta = dia("hasta");

  const filtro: Filtro = {
    ...base,
    ...(Number.isSafeInteger(monitoreoId) && monitoreoId > 0 && { monitoreoId }),
    ...(tipo && { tipo: tipo as TipoEvento }),
    ...(desde && { desde: inicioDeDia(desde) }),
    // El día elegido como final se incluye entero.
    ...(hasta && { hasta: inicioDeDia(hasta, true) }),
  };

  function cambiar(nombre: string, valor: string) {
    setParametros(
      (antes) => {
        const nuevos = new URLSearchParams(antes);
        if (valor) nuevos.set(nombre, valor);
        else nuevos.delete(nombre);
        return nuevos;
      },
      { replace: true },
    );
  }

  return { filtro, valores: { monitoreoId: leer("monitoreoId"), tipo, desde, hasta }, cambiar };
}

interface Props {
  titulo: string;
  descripcion: string;
  base: Filtro;
}

function ListaDeEventos({ titulo, descripcion, base }: Props) {
  const { filtro, valores, cambiar } = useFiltros(base);
  const { eventos, siguiente, cargando, error, cargarMas } = useEventos(filtro);
  const monitoreos = useConsulta(
    "monitoreos",
    () => api<{ monitoreos: VistaMonitoreo[] }>("/api/monitoreos"),
    { alAvisar: (a) => a.nombre === "monitoreo" },
  );

  return (
    <Pagina
      titulo={titulo}
      descripcion={descripcion}
      acciones={
        <a className="boton" href={`/api/eventos/csv${consultaDe(filtro)}`} download>
          Descargar CSV
        </a>
      }
    >
      <div className="filtros">
        <label>
          Monitoreo
          <select
            value={valores.monitoreoId}
            onChange={(e) => cambiar("monitoreoId", e.target.value)}
          >
            <option value="">Todos</option>
            {monitoreos.datos?.monitoreos.map((m) => (
              <option key={m.id} value={m.id}>
                {m.pedido.codigo} · {m.nevera.etiqueta}
                {m.fin ? " (finalizado)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label>
          Tipo
          <select value={valores.tipo ?? ""} onChange={(e) => cambiar("tipo", e.target.value)}>
            <option value="">Todos</option>
            {TIPOS_EVENTO.map((t) => (
              <option key={t} value={t}>
                {NOMBRES_TIPO[t]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Desde
          <input
            type="date"
            value={valores.desde}
            onChange={(e) => cambiar("desde", e.target.value)}
          />
        </label>
        <label>
          Hasta
          <input
            type="date"
            value={valores.hasta}
            onChange={(e) => cambiar("hasta", e.target.value)}
          />
        </label>
      </div>
      {error && <Cargando error={error} />}
      {cargando ? (
        <Cargando />
      ) : eventos.length === 0 ? (
        <p className="tarjeta vacio">No hay eventos con estos filtros.</p>
      ) : (
        <TablaEventos eventos={eventos} />
      )}
      {siguiente && (
        <button className="boton mas" onClick={() => void cargarMas()}>
          Cargar más
        </button>
      )}
    </Pagina>
  );
}

export const Alertas = () => (
  <ListaDeEventos
    key="alertas"
    titulo="Alertas"
    descripcion="Temperaturas fuera de rango, aperturas, impactos y fallos de sensor."
    base={{ alertas: "1" }}
  />
);

export const Historial = () => (
  <ListaDeEventos
    key="historial"
    titulo="Historial"
    descripcion="Todo lo medido, ordenado por la hora de medición."
    base={{}}
  />
);
