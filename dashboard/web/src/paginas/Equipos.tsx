/** Nodos (el aparato con sensores) y neveras (donde se pone). */
import {
  MAXIMO_NODOS_POR_GATEWAY,
  type VistaGateway,
  type VistaNevera,
  type VistaNodo,
} from "@iot/compartido";
import { Link, useSearchParams } from "react-router";
import { Cargando } from "../componentes/Cargando";
import { Accion, Edicion, Formulario } from "../componentes/Formulario";
import { Pagina } from "../componentes/Pagina";
import { Pastilla } from "../componentes/Pastilla";
import { useLista } from "../gestion";

function SelectorDeGateway({ gateways, actual }: { gateways: VistaGateway[]; actual?: number }) {
  return (
    <label>
      Gateway
      <select name="gatewayId" defaultValue={actual ?? ""}>
        <option value="">Sin asignar</option>
        {gateways.map((g) => (
          <option key={g.id} value={g.id}>
            {g.nombre ?? g.mac}
            {g.estado === "aprobado" ? "" : ` (${g.estado})`}
          </option>
        ))}
      </select>
    </label>
  );
}

const idDeGateway = (texto: string | undefined) => (texto ? Number(texto) : null);

const EnMonitoreo = ({ id }: { id: number | null }) =>
  id === null ? (
    <Pastilla>Libre</Pastilla>
  ) : (
    <Link to={`/monitoreos/${id}`}>
      <Pastilla tono="bien">En monitoreo</Pastilla>
    </Link>
  );

function Nodos() {
  const nodos = useLista<VistaNodo>("nodos", { alAvisar: (a) => a.nombre === "monitoreo" });
  const gateways = useLista<VistaGateway>("gateways");
  const disponibles = gateways.lista ?? [];
  // Se llega con la MAC puesta desde un mensaje rechazado.
  const [parametros] = useSearchParams();

  return (
    <section className="gestion">
      <Formulario
        titulo="Registrar nodo"
        boton="Registrar"
        alEnviar={({ mac, codigo, gatewayId }) =>
          nodos.cambiar("nodos", {
            cuerpo: { mac, codigo, gatewayId: idDeGateway(gatewayId) },
          })
        }
      >
        <label>
          MAC Bluetooth
          <input
            name="mac"
            placeholder="AA:BB:CC:DD:EE:FF"
            defaultValue={parametros.get("mac") ?? ""}
            required
          />
        </label>
        <label>
          Código
          <input name="codigo" maxLength={50} required />
        </label>
        <SelectorDeGateway gateways={disponibles} />
      </Formulario>
      <p className="suave">Cada gateway atiende hasta {MAXIMO_NODOS_POR_GATEWAY} nodos activos.</p>
      {nodos.error && <Cargando error={nodos.error} />}
      {!nodos.lista ? (
        !nodos.error && <Cargando />
      ) : nodos.lista.length === 0 ? (
        <p className="tarjeta vacio">No hay nodos registrados.</p>
      ) : (
        <ul className="fichas">
          {nodos.lista.map((n) => (
            <li key={n.id} className="tarjeta" aria-label={n.codigo}>
              <div className="fila">
                <h3>{n.codigo}</h3>
                {n.activo ? (
                  <EnMonitoreo id={n.monitoreoAbiertoId} />
                ) : (
                  <Pastilla>Desactivado</Pastilla>
                )}
              </div>
              <p className="suave">
                {n.mac} ·{" "}
                {n.gateway ? `Gateway ${n.gateway.nombre ?? n.gateway.mac}` : "Sin gateway"}
              </p>
              <div className="botones">
                <Edicion
                  abrir="Editar"
                  titulo={`Editar ${n.codigo}`}
                  alEnviar={({ codigo, gatewayId }) =>
                    nodos.cambiar(`nodos/${n.id}`, {
                      metodo: "PATCH",
                      cuerpo: { codigo, gatewayId: idDeGateway(gatewayId) },
                    })
                  }
                >
                  <label>
                    Código
                    <input name="codigo" defaultValue={n.codigo} maxLength={50} required />
                  </label>
                  <SelectorDeGateway
                    gateways={disponibles}
                    {...(n.gateway && { actual: n.gateway.id })}
                  />
                </Edicion>
                {n.activo ? (
                  <Accion
                    peligro
                    confirmar={`¿Desactivar el nodo ${n.codigo}?`}
                    accion={() => nodos.cambiar(`nodos/${n.id}/desactivar`)}
                  >
                    Desactivar
                  </Accion>
                ) : (
                  <Accion accion={() => nodos.cambiar(`nodos/${n.id}/reactivar`)}>Reactivar</Accion>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Neveras() {
  const neveras = useLista<VistaNevera>("neveras", {
    alAvisar: (a) => a.nombre === "monitoreo",
  });

  return (
    <section className="gestion">
      <Formulario
        titulo="Registrar nevera"
        boton="Registrar"
        alEnviar={(campos) => neveras.cambiar("neveras", { cuerpo: campos })}
      >
        <label>
          Código
          <input name="codigo" maxLength={50} required />
        </label>
        <label>
          Nombre
          <input name="etiqueta" maxLength={100} required />
        </label>
      </Formulario>
      {neveras.error && <Cargando error={neveras.error} />}
      {!neveras.lista ? (
        !neveras.error && <Cargando />
      ) : neveras.lista.length === 0 ? (
        <p className="tarjeta vacio">No hay neveras registradas.</p>
      ) : (
        <ul className="fichas">
          {neveras.lista.map((n) => (
            <li key={n.id} className="tarjeta" aria-label={n.codigo}>
              <div className="fila">
                <h3>{n.etiqueta}</h3>
                <EnMonitoreo id={n.monitoreoAbiertoId} />
              </div>
              <p className="suave">{n.codigo}</p>
              <div className="botones">
                <Edicion
                  abrir="Editar"
                  titulo={`Editar ${n.codigo}`}
                  alEnviar={(campos) =>
                    neveras.cambiar(`neveras/${n.id}`, { metodo: "PATCH", cuerpo: campos })
                  }
                >
                  <label>
                    Código
                    <input name="codigo" defaultValue={n.codigo} maxLength={50} required />
                  </label>
                  <label>
                    Nombre
                    <input name="etiqueta" defaultValue={n.etiqueta} maxLength={100} required />
                  </label>
                </Edicion>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function Equipos() {
  return (
    <Pagina
      titulo="Nodos y neveras"
      descripcion="El nodo es el aparato con sensores; la nevera, donde va durante el viaje."
    >
      <div className="mitades">
        <Nodos />
        <Neveras />
      </div>
    </Pagina>
  );
}
