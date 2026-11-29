import type { VistaResumen } from "@iot/compartido";
import { Link } from "react-router";
import { api } from "../api";
import { Cargando } from "../componentes/Cargando";
import { Pagina } from "../componentes/Pagina";
import { Pastilla } from "../componentes/Pastilla";
import { useConsulta, useEventos } from "../datos";
import { type Situacion, situacionDe, SITUACIONES } from "../estado";
import { diaHora, grados, hace, NOMBRES_TIPO, valorDe } from "../formato";
import { useAhora } from "../reloj";
import { useSesion } from "../sesion";

/** «2 aperturas · 1 impacto», o que no hay ninguna. */
export function textoDeAlertas({ alertas }: VistaResumen): string {
  const partes = [
    [alertas.temperatura, "temperatura", "temperaturas"],
    [alertas.apertura, "apertura", "aperturas"],
    [alertas.impacto, "impacto", "impactos"],
    [alertas.error_sensor, "error de sensor", "errores de sensor"],
  ] as const;
  const hay = partes
    .filter(([cuantas]) => cuantas > 0)
    .map(([cuantas, una, varias]) => `${cuantas} ${cuantas === 1 ? una : varias}`);
  return hay.length ? `Alertas: ${hay.join(" · ")}` : "Sin alertas";
}

export function EstadoDeGateway({ enLinea }: { enLinea: boolean | null }) {
  if (enLinea === null) return <Pastilla>Sin gateway</Pastilla>;
  return enLinea ? (
    <Pastilla tono="bien">Gateway en línea</Pastilla>
  ) : (
    <Pastilla tono="aviso">Gateway sin conexión</Pastilla>
  );
}

function Envio({ resumen, ahora }: { resumen: VistaResumen; ahora: Date }) {
  const { monitoreo, temperatura, gatewayEnLinea } = resumen;
  const situacion = SITUACIONES[situacionDe(resumen, ahora)];
  return (
    <li>
      <Link className={`tarjeta envio ${situacion.tono}`} to={`/monitoreos/${monitoreo.id}`}>
        <div className="fila">
          <h3>{monitoreo.nevera.etiqueta}</h3>
          <Pastilla tono={situacion.tono}>{situacion.texto}</Pastilla>
        </div>
        <p className="suave">
          {monitoreo.pedido.codigo} · {monitoreo.pedido.origen} → {monitoreo.pedido.destino}
        </p>
        <p className="temperatura">{temperatura ? grados(temperatura.valor) : "—"}</p>
        <p className="suave">
          {temperatura ? `Medida ${hace(temperatura.medidoEn, ahora)}` : "Aún sin lecturas"}
        </p>
        <p className="detalle">{textoDeAlertas(resumen)}</p>
        {gatewayEnLinea !== undefined && <EstadoDeGateway enLinea={gatewayEnLinea} />}
      </Link>
    </li>
  );
}

function AlertasRecientes() {
  const { eventos, cargando, error } = useEventos({ alertas: "1" }, 6);
  return (
    <section>
      <div className="fila titulo-seccion">
        <h2>Alertas recientes</h2>
        <Link to="/alertas">Ver todas</Link>
      </div>
      {cargando || error ? (
        <Cargando error={error} />
      ) : eventos.length === 0 ? (
        <p className="tarjeta vacio">Ninguna alerta hasta ahora.</p>
      ) : (
        <ul className="tarjeta recientes">
          {eventos.slice(0, 6).map((e) => (
            <li key={e.id}>
              <span>
                <strong>
                  {NOMBRES_TIPO[e.tipo]}: {valorDe(e)}
                </strong>
                <small>
                  {e.monitoreo
                    ? `${e.monitoreo.pedido.codigo} · ${e.monitoreo.nevera.etiqueta}`
                    : `Nodo ${e.nodo.codigo}, sin monitoreo`}
                </small>
              </span>
              <time dateTime={e.medidoEn}>{diaHora(e.medidoEn)}</time>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function Resumen() {
  const { usuario } = useSesion();
  const ahora = useAhora();
  const { datos, error } = useConsulta(
    "resumen",
    () => api<{ monitoreos: VistaResumen[] }>("/api/resumen"),
    {
      alAvisar: (a) => a.nombre !== "evento" || a.datos.monitoreo !== null,
      cadaMs: 60_000,
    },
  );
  const lista = datos?.monitoreos;
  const cuantos = (situacion: Situacion) =>
    lista?.filter((r) => situacionDe(r, ahora) === situacion).length ?? 0;

  return (
    <Pagina
      titulo="Resumen"
      descripcion={
        usuario.rol === "operador"
          ? "Condiciones de los envíos que se están monitoreando."
          : "Condiciones de tus envíos que se están monitoreando."
      }
    >
      {error && <Cargando error={error} />}
      {!lista ? (
        !error && <Cargando />
      ) : (
        <>
          <dl className="indicadores">
            {[
              ["Monitoreos activos", lista.length, ""],
              ["En rango", cuantos("en-rango"), "bien"],
              ["Fuera de rango", cuantos("fuera-de-rango"), "mal"],
              ["Sin datos recientes", cuantos("sin-datos"), "aviso"],
            ].map(([nombre, valor, tono]) => (
              <div key={nombre} className={`tarjeta indicador ${valor ? tono : ""}`}>
                <dt>{nombre}</dt>
                <dd>{valor}</dd>
              </div>
            ))}
          </dl>
          <div className="dos-columnas">
            <section>
              <div className="fila titulo-seccion">
                <h2>Neveras en transporte</h2>
              </div>
              {lista.length === 0 ? (
                <p className="tarjeta vacio">No hay ningún monitoreo en curso.</p>
              ) : (
                <ul className="envios">
                  {lista.map((r) => (
                    <Envio key={r.monitoreo.id} resumen={r} ahora={ahora} />
                  ))}
                </ul>
              )}
            </section>
            <AlertasRecientes />
          </div>
        </>
      )}
    </Pagina>
  );
}
