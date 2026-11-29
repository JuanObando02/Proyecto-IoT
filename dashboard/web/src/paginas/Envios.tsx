/** Pedidos de los clientes y sus monitoreos. */
import type {
  VistaCliente,
  VistaMonitoreo,
  VistaNevera,
  VistaNodo,
  VistaPedido,
} from "@iot/compartido";
import { Link } from "react-router";
import { Cargando } from "../componentes/Cargando";
import { Accion, Edicion, Formulario } from "../componentes/Formulario";
import { Pagina } from "../componentes/Pagina";
import { Pastilla } from "../componentes/Pastilla";
import { fechaHora } from "../formato";
import { useLista } from "../gestion";

const nombreDe = (c: { nombre: string | null; usuario: string }) => c.nombre ?? c.usuario;

export function Envios() {
  const alCambiarMonitoreo = { alAvisar: (a: { nombre: string }) => a.nombre === "monitoreo" };
  const pedidos = useLista<VistaPedido>("pedidos", alCambiarMonitoreo);
  const monitoreos = useLista<VistaMonitoreo>("monitoreos", alCambiarMonitoreo);
  const clientes = useLista<VistaCliente>("usuarios", { campo: "clientes" });
  const neveras = useLista<VistaNevera>("neveras", alCambiarMonitoreo);
  const nodos = useLista<VistaNodo>("nodos", alCambiarMonitoreo);

  // Un cambio en los monitoreos mueve también las otras listas.
  async function actualizar() {
    await Promise.all([
      pedidos.recargar(),
      monitoreos.recargar(),
      neveras.recargar(),
      nodos.recargar(),
    ]);
  }

  const abiertos = monitoreos.lista?.filter((m) => !m.fin) ?? [];
  const finalizados = monitoreos.lista?.filter((m) => m.fin) ?? [];
  const neverasLibres = neveras.lista?.filter((n) => n.monitoreoAbiertoId === null) ?? [];
  const nodosLibres =
    nodos.lista?.filter((n) => n.activo && n.gateway && n.monitoreoAbiertoId === null) ?? [];
  const error = pedidos.error ?? monitoreos.error ?? clientes.error ?? neveras.error ?? nodos.error;

  return (
    <Pagina
      titulo="Envíos"
      descripcion="Registra el pedido e inicia el monitoreo con una nevera y un nodo libres."
    >
      {error && <Cargando error={error} />}
      <div className="mitades">
        <Formulario
          titulo="Nuevo pedido"
          boton="Registrar pedido"
          alEnviar={async ({ clienteId, ...campos }) => {
            await pedidos.cambiar("pedidos", {
              cuerpo: { ...campos, clienteId: Number(clienteId) },
            });
          }}
        >
          <label>
            Código del pedido
            <input name="codigo" maxLength={50} required />
          </label>
          <label>
            Cliente
            <select name="clienteId" required defaultValue="">
              <option value="" disabled>
                Elige un cliente
              </option>
              {clientes.lista
                ?.filter((c) => c.activo)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {nombreDe(c)}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Origen
            <input name="origen" maxLength={100} required />
          </label>
          <label>
            Destino
            <input name="destino" maxLength={100} required />
          </label>
        </Formulario>

        <Formulario
          titulo="Iniciar monitoreo"
          boton="Iniciar"
          alEnviar={async (campos) => {
            try {
              await monitoreos.cambiar("monitoreos", {
                cuerpo: {
                  pedidoId: Number(campos.pedidoId),
                  neveraId: Number(campos.neveraId),
                  nodoId: Number(campos.nodoId),
                },
              });
            } finally {
              await actualizar();
            }
          }}
        >
          <label>
            Pedido
            <select name="pedidoId" required defaultValue="">
              <option value="" disabled>
                Elige un pedido
              </option>
              {pedidos.lista?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.codigo} · {nombreDe(p.cliente)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Nevera libre
            <select name="neveraId" required defaultValue="">
              <option value="" disabled>
                {neverasLibres.length ? "Elige una nevera" : "No hay neveras libres"}
              </option>
              {neverasLibres.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.etiqueta} ({n.codigo})
                </option>
              ))}
            </select>
          </label>
          <label>
            Nodo libre
            <select name="nodoId" required defaultValue="">
              <option value="" disabled>
                {nodosLibres.length ? "Elige un nodo" : "No hay nodos libres con gateway"}
              </option>
              {nodosLibres.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.codigo} · {n.gateway!.nombre ?? n.gateway!.mac}
                </option>
              ))}
            </select>
          </label>
        </Formulario>
      </div>

      <section>
        <div className="fila titulo-seccion">
          <h2>En curso</h2>
        </div>
        {!monitoreos.lista ? (
          !monitoreos.error && <Cargando />
        ) : abiertos.length === 0 ? (
          <p className="tarjeta vacio">No hay monitoreos en curso.</p>
        ) : (
          <ul className="fichas">
            {abiertos.map((m) => (
              <li key={m.id} className="tarjeta" aria-label={`Monitoreo de ${m.pedido.codigo}`}>
                <h3>
                  <Link to={`/monitoreos/${m.id}`}>
                    {m.pedido.codigo} · {m.nevera.etiqueta}
                  </Link>
                </h3>
                <p className="suave">
                  Nodo {m.nodo.codigo} · desde {fechaHora(m.inicio)}
                </p>
                <div className="botones">
                  <Accion
                    peligro
                    confirmar={`¿Finalizar el monitoreo de ${m.pedido.codigo} en ${m.nevera.etiqueta}?`}
                    accion={async () => {
                      try {
                        await monitoreos.cambiar(`monitoreos/${m.id}/finalizar`);
                      } finally {
                        await actualizar();
                      }
                    }}
                  >
                    Finalizar
                  </Accion>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <div className="fila titulo-seccion">
          <h2>Pedidos</h2>
        </div>
        {!pedidos.lista ? (
          !pedidos.error && <Cargando />
        ) : pedidos.lista.length === 0 ? (
          <p className="tarjeta vacio">No hay pedidos registrados.</p>
        ) : (
          <ul className="fichas">
            {pedidos.lista.map((p) => {
              const terminados = finalizados.filter((m) => m.pedido.id === p.id);
              return (
                <li key={p.id} className="tarjeta" aria-label={p.codigo}>
                  <div className="fila">
                    <h3>{p.codigo}</h3>
                    {abiertos.some((m) => m.pedido.id === p.id) && (
                      <Pastilla tono="bien">En curso</Pastilla>
                    )}
                  </div>
                  <p className="suave">
                    {nombreDe(p.cliente)} · {p.origen} → {p.destino}
                  </p>
                  {terminados.length > 0 && (
                    <ul className="terminados">
                      {terminados.map((m) => (
                        <li key={m.id}>
                          <Link to={`/monitoreos/${m.id}`}>
                            {m.nevera.etiqueta}, hasta {fechaHora(m.fin!)}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="botones">
                    <Edicion
                      abrir="Editar ruta"
                      titulo={`Ruta de ${p.codigo}`}
                      alEnviar={(campos) =>
                        pedidos.cambiar(`pedidos/${p.id}`, { metodo: "PATCH", cuerpo: campos })
                      }
                    >
                      <label>
                        Origen
                        <input name="origen" defaultValue={p.origen} maxLength={100} required />
                      </label>
                      <label>
                        Destino
                        <input name="destino" defaultValue={p.destino} maxLength={100} required />
                      </label>
                    </Edicion>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </Pagina>
  );
}
