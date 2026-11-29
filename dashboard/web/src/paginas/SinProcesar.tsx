/** Para entender por qué un dato no aparece donde se esperaba. */
import { type MotivoRechazo, normalizarMac, type PaginaRechazados } from "@iot/compartido";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../api";
import { Cargando } from "../componentes/Cargando";
import { Pagina } from "../componentes/Pagina";
import { TablaEventos } from "../componentes/TablaEventos";
import { useConsulta, useEventos } from "../datos";
import { fechaHora } from "../formato";

const MOTIVOS: Record<MotivoRechazo, string> = {
  formato: "El mensaje no se entiende: no es JSON o le faltan campos",
  version: "Usa una versión del protocolo que no se admite",
  identificador: "El identificador del evento está mal formado",
  fuera_de_rango: "El valor es imposible para ese sensor",
  reloj: "La hora de medición no es creíble",
  nodo_desconocido: "El nodo no está registrado o está desactivado",
  nodo_no_asignado: "El nodo está asignado a otro gateway o a ninguno",
  colision: "Ya había otro evento distinto con ese identificador",
};

/** La MAC del nodo, si el mensaje la trae. */
function nodoDe(carga: string): string | null {
  try {
    const { nodo } = JSON.parse(carga) as { nodo?: unknown };
    return typeof nodo === "string" ? normalizarMac(nodo) : null;
  } catch {
    return null;
  }
}

const pedir = (cursor?: number) =>
  api<PaginaRechazados>(`/api/rechazados${cursor ? `?cursor=${cursor}` : ""}`);

function Rechazados() {
  const reciente = useConsulta("rechazados", () => pedir(), {
    alAvisar: (a) => a.nombre === "listo",
    cadaMs: 15_000,
  });
  const [antiguas, setAntiguas] = useState<PaginaRechazados | null>(null);
  const [fallo, setFallo] = useState("");

  const vistos = new Set<number>();
  const lista = [...(reciente.datos?.rechazados ?? []), ...(antiguas?.rechazados ?? [])].filter(
    (r) => !vistos.has(r.id) && vistos.add(r.id),
  );
  const siguiente = antiguas ? antiguas.siguiente : (reciente.datos?.siguiente ?? null);

  async function cargarMas(cursor: number) {
    setFallo("");
    try {
      const pagina = await pedir(cursor);
      setAntiguas((antes) => ({
        // Se parte de lo visible, para no perder lo que salga de la primera página.
        rechazados: [...(antes?.rechazados ?? reciente.datos!.rechazados), ...pagina.rechazados],
        siguiente: pagina.siguiente,
      }));
    } catch (error) {
      setFallo((error as Error).message);
    }
  }

  return (
    <section>
      <div className="fila titulo-seccion">
        <h2>Mensajes rechazados</h2>
      </div>
      <p className="suave titulo-seccion">
        No se guardan como eventos y el gateway ya los borró: corrige la causa para que los
        siguientes entren.
      </p>
      {(reciente.error || fallo) && <Cargando error={reciente.error || fallo} />}
      {!reciente.datos ? (
        !reciente.error && <Cargando />
      ) : lista.length === 0 ? (
        <p className="tarjeta vacio">No se ha rechazado ningún mensaje.</p>
      ) : (
        <ul className="rechazados">
          {lista.map((r) => {
            const nodo = nodoDe(r.carga);
            return (
              <li key={r.id} className="tarjeta" aria-label={`Rechazado ${r.id}`}>
                <div className="fila">
                  <strong>{MOTIVOS[r.motivo] ?? r.motivo}</strong>
                  <time className="suave" dateTime={r.recibidoEn}>
                    {fechaHora(r.recibidoEn)}
                  </time>
                </div>
                <p className="suave">
                  Gateway {r.gateway.nombre ?? r.gateway.mac}
                  {nodo ? ` · nodo ${nodo}` : ""}
                </p>
                {r.motivo === "nodo_desconocido" && nodo && (
                  <p>
                    <Link to={`/equipos?mac=${nodo}`}>Registrar o revisar ese nodo</Link>
                  </p>
                )}
                {r.motivo === "nodo_no_asignado" && (
                  <p>
                    <Link to="/equipos">Revisar a qué gateway está asignado</Link>
                  </p>
                )}
                <details>
                  <summary>Mensaje recibido</summary>
                  <pre>{r.carga}</pre>
                </details>
              </li>
            );
          })}
        </ul>
      )}
      {siguiente && (
        <button className="boton mas" onClick={() => void cargarMas(siguiente)}>
          Cargar rechazados anteriores
        </button>
      )}
    </section>
  );
}

function SinMonitoreo() {
  const { eventos, siguiente, cargando, error, cargarMas } = useEventos({ sinMonitoreo: "1" }, 20);
  return (
    <section>
      <div className="fila titulo-seccion">
        <h2>Eventos sin monitoreo</h2>
        <a className="boton" href="/api/eventos/csv?sinMonitoreo=1" download>
          Descargar CSV
        </a>
      </div>
      <p className="suave titulo-seccion">
        Se guardaron, pero el nodo no tenía un monitoreo abierto a esa hora, o la hora la puso el
        gateway al recibirlos.
      </p>
      {error && <Cargando error={error} />}
      {cargando ? (
        <Cargando />
      ) : eventos.length === 0 ? (
        <p className="tarjeta vacio">Todos los eventos pertenecen a un monitoreo.</p>
      ) : (
        <TablaEventos eventos={eventos} conEnvio={false} />
      )}
      {siguiente && (
        <button className="boton mas" onClick={() => void cargarMas()}>
          Cargar más eventos
        </button>
      )}
    </section>
  );
}

export function SinProcesar() {
  return (
    <Pagina titulo="Sin procesar" descripcion="Lo que llegó y no aparece en ningún envío.">
      <Rechazados />
      <SinMonitoreo />
    </Pagina>
  );
}
