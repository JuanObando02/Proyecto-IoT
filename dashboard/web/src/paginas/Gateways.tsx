import type { EstadoGateway, VistaGateway } from "@iot/compartido";
import { Cargando } from "../componentes/Cargando";
import { Accion, Edicion } from "../componentes/Formulario";
import { Pagina } from "../componentes/Pagina";
import { Pastilla, type Tono } from "../componentes/Pastilla";
import { fechaHora, hace } from "../formato";
import { useLista } from "../gestion";
import { useAhora } from "../reloj";

const ESTADOS: Record<EstadoGateway, { texto: string; tono: Tono }> = {
  pendiente: { texto: "Pendiente de aprobación", tono: "aviso" },
  aprobado: { texto: "Aprobado", tono: "bien" },
  desactivado: { texto: "Desactivado", tono: "" },
};

const HORAS = { ntp: "de internet (NTP)", rtc: "del reloj interno", ninguna: "sin hora" };

const porRevisar = (g: VistaGateway) => g.estado === "pendiente" || g.huellaPendiente !== null;

const explicarHuella = (huella: string) =>
  `Aprueba solo si el gateway muestra esta misma huella por el monitor serie: ${huella}`;

export function Gateways() {
  const { lista, error, cambiar } = useLista<VistaGateway>("gateways", {
    alAvisar: (a) => a.nombre === "gateway",
    // Un registro nuevo no genera aviso.
    cadaMs: 15_000,
  });
  const ahora = useAhora();
  // Primero lo que espera una decisión.
  const ordenados =
    lista && [...lista].sort((a, b) => Number(porRevisar(b)) - Number(porRevisar(a)));

  return (
    <Pagina
      titulo="Gateways"
      descripcion="Los equipos de los vehículos. Aparecen aquí cuando se registran solos."
    >
      {error && <Cargando error={error} />}
      {!ordenados ? (
        !error && <Cargando />
      ) : ordenados.length === 0 ? (
        <p className="tarjeta vacio">Todavía no se ha registrado ningún gateway.</p>
      ) : (
        <ul className="fichas">
          {ordenados.map((g) => {
            const estado = ESTADOS[g.estado];
            const ruta = `gateways/${g.id}`;
            const nombre = g.nombre ?? g.mac;
            const noVistos = g.salud?.nodosNoVistos ?? [];
            return (
              <li key={g.id} className="tarjeta" aria-label={nombre}>
                <div className="fila">
                  <h2>{nombre}</h2>
                  <span className="pastillas">
                    <Pastilla tono={estado.tono}>{estado.texto}</Pastilla>
                    {g.estado === "aprobado" &&
                      (g.enLinea ? (
                        <Pastilla tono="bien">En línea</Pastilla>
                      ) : (
                        <Pastilla tono="aviso">Sin conexión</Pastilla>
                      ))}
                  </span>
                </div>
                <dl className="datos">
                  <dt>MAC</dt>
                  <dd>{g.mac}</dd>
                  <dt>Huella</dt>
                  <dd className="huella">{g.huella}</dd>
                  <dt>Firmware</dt>
                  <dd>{g.firmware ?? "—"}</dd>
                  <dt>Última conexión</dt>
                  <dd>
                    {g.ultimaConexion
                      ? `${fechaHora(g.ultimaConexion)} (${hace(g.ultimaConexion, ahora)})`
                      : "Nunca"}
                  </dd>
                  <dt>Nodos</dt>
                  <dd>
                    {g.nodos
                      .filter((n) => n.activo)
                      .map((n) => n.codigo)
                      .join(", ") || "Ninguno"}
                  </dd>
                  {g.enLinea && g.salud && (
                    <>
                      <dt>Por enviar</dt>
                      <dd>
                        {g.salud.cola} eventos · WiFi {g.salud.rssiWifi} dBm
                      </dd>
                      <dt>Hora</dt>
                      <dd>{HORAS[g.salud.hora]}</dd>
                    </>
                  )}
                </dl>
                {g.enLinea && noVistos.length > 0 && (
                  <p className="aviso">No encuentra los nodos: {noVistos.join(", ")}</p>
                )}
                {g.huellaPendiente && (
                  <div className="aviso cambio">
                    <p>
                      Pide cambiar su clave. Huella nueva:{" "}
                      <strong className="huella">{g.huellaPendiente}</strong>
                    </p>
                    <div className="botones">
                      <Accion
                        principal
                        confirmar={explicarHuella(g.huellaPendiente)}
                        accion={() =>
                          cambiar(`${ruta}/clave/aprobar`, {
                            cuerpo: { huella: g.huellaPendiente },
                          })
                        }
                      >
                        Aprobar la clave nueva
                      </Accion>
                      <Accion accion={() => cambiar(`${ruta}/clave/rechazar`)}>Rechazarla</Accion>
                    </div>
                  </div>
                )}
                <div className="botones">
                  {g.estado === "pendiente" && (
                    <Accion
                      principal
                      confirmar={explicarHuella(g.huella)}
                      accion={() => cambiar(`${ruta}/aprobar`, { cuerpo: { huella: g.huella } })}
                    >
                      Aprobar
                    </Accion>
                  )}
                  <Edicion
                    abrir="Cambiar nombre"
                    titulo={`Nombre de ${g.mac}`}
                    alEnviar={(campos) => cambiar(ruta, { metodo: "PATCH", cuerpo: campos })}
                  >
                    <label>
                      Placa del vehículo o alias
                      <input name="nombre" defaultValue={g.nombre ?? ""} maxLength={50} />
                    </label>
                  </Edicion>
                  {g.estado === "desactivado" ? (
                    <Accion accion={() => cambiar(`${ruta}/reactivar`)}>Reactivar</Accion>
                  ) : (
                    <Accion
                      peligro
                      confirmar={`¿Desactivar ${nombre}? Se desconecta y dejan de aceptarse sus datos.`}
                      accion={() => cambiar(`${ruta}/desactivar`)}
                    >
                      Desactivar
                    </Accion>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Pagina>
  );
}
