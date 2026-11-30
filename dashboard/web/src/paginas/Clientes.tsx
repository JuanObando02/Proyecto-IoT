/** Cuentas de los clientes, que solo ven sus propios envíos. */
import { LARGO_MINIMO_CLAVE, type VistaCliente } from "@iot/compartido";
import { useState } from "react";
import { Cargando } from "../componentes/Cargando";
import { Accion, Edicion, Formulario } from "../componentes/Formulario";
import { Pagina } from "../componentes/Pagina";
import { Pastilla } from "../componentes/Pastilla";
import { useLista } from "../gestion";

// Sin letras ni números que se confundan al dictarlos.
const SIMBOLOS = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generarClave(largo = 16) {
  // Se descartan los valores que harían más probables los primeros símbolos.
  const tope = 256 - (256 % SIMBOLOS.length);
  let clave = "";
  while (clave.length < largo) {
    for (const byte of crypto.getRandomValues(new Uint8Array(largo))) {
      if (byte < tope && clave.length < largo) clave += SIMBOLOS[byte % SIMBOLOS.length];
    }
  }
  return clave;
}

/** Visible a propósito: el operador se la tiene que entregar al cliente. */
function CampoDeClave() {
  const [clave, setClave] = useState("");
  return (
    <div className="campo-clave">
      <label>
        Contraseña (mínimo {LARGO_MINIMO_CLAVE})
        <input
          name="clave"
          value={clave}
          onChange={(e) => setClave(e.target.value)}
          minLength={LARGO_MINIMO_CLAVE}
          maxLength={128}
          autoComplete="off"
          spellCheck={false}
          required
        />
      </label>
      <button type="button" className="boton" onClick={() => setClave(generarClave())}>
        Generar
      </button>
    </div>
  );
}

const CampoDeCorreo = ({ actual }: { actual?: string }) => (
  <label>
    Correo para alertas (opcional)
    <input name="correo" type="email" maxLength={254} defaultValue={actual} autoComplete="off" />
  </label>
);

export function Clientes() {
  const clientes = useLista<VistaCliente>("usuarios", { campo: "clientes" });
  const [aviso, setAviso] = useState("");
  // Cambiarla vacía el campo de contraseña tras cada alta.
  const [altas, setAltas] = useState(0);

  return (
    <Pagina titulo="Clientes" descripcion="Cada cliente ve únicamente sus propios envíos.">
      <Formulario
        titulo="Nuevo cliente"
        boton="Crear cuenta"
        alEnviar={async ({ usuario, nombre, correo, clave }) => {
          setAviso("");
          await clientes.cambiar("usuarios", { cuerpo: { usuario, nombre, correo, clave } });
          setAviso(
            `Cuenta «${usuario}» creada. Entrega la contraseña ahora: no se vuelve a mostrar.`,
          );
        }}
        alTerminar={() => setAltas((n) => n + 1)}
      >
        <label>
          Usuario
          <input
            name="usuario"
            autoComplete="off"
            autoCapitalize="none"
            pattern="[A-Za-z0-9._\-]{3,50}"
            title="De 3 a 50 letras, números, punto, guion o guion bajo"
            required
          />
        </label>
        <label>
          Nombre
          <input name="nombre" maxLength={100} />
        </label>
        <CampoDeCorreo />
        <CampoDeClave key={altas} />
      </Formulario>
      {aviso && (
        <p className="aviso" role="status">
          {aviso}
        </p>
      )}
      <section>
        {clientes.error && <Cargando error={clientes.error} />}
        {!clientes.lista ? (
          !clientes.error && <Cargando />
        ) : clientes.lista.length === 0 ? (
          <p className="tarjeta vacio">No hay cuentas de cliente.</p>
        ) : (
          <ul className="fichas">
            {clientes.lista.map((c) => {
              const ruta = `usuarios/${c.id}`;
              return (
                <li key={c.id} className="tarjeta" aria-label={c.usuario}>
                  <div className="fila">
                    <h3>{c.nombre ?? c.usuario}</h3>
                    {c.activo ? (
                      <Pastilla tono="bien">Activa</Pastilla>
                    ) : (
                      <Pastilla>Desactivada</Pastilla>
                    )}
                  </div>
                  <p className="suave">
                    Usuario {c.usuario} · {c.pedidos} {c.pedidos === 1 ? "pedido" : "pedidos"}
                  </p>
                  <p className="suave">
                    {c.correo ? `Alertas a ${c.correo}` : "Sin correo: no recibe alertas"}
                  </p>
                  <div className="botones">
                    <Edicion
                      abrir="Editar datos"
                      titulo={`Datos de ${c.usuario}`}
                      alEnviar={(campos) =>
                        clientes.cambiar(ruta, { metodo: "PATCH", cuerpo: campos })
                      }
                    >
                      <label>
                        Nombre
                        <input name="nombre" defaultValue={c.nombre ?? ""} maxLength={100} />
                      </label>
                      <CampoDeCorreo actual={c.correo ?? ""} />
                    </Edicion>
                    <Edicion
                      abrir="Nueva contraseña"
                      titulo={`Contraseña de ${c.usuario}`}
                      alEnviar={(campos) => clientes.cambiar(`${ruta}/clave`, { cuerpo: campos })}
                    >
                      <CampoDeClave />
                    </Edicion>
                    {c.activo ? (
                      <Accion
                        peligro
                        confirmar={`¿Desactivar la cuenta ${c.usuario}? Se cierra su sesión.`}
                        accion={() => clientes.cambiar(`${ruta}/desactivar`)}
                      >
                        Desactivar
                      </Accion>
                    ) : (
                      <Accion accion={() => clientes.cambiar(`${ruta}/reactivar`)}>
                        Reactivar
                      </Accion>
                    )}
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
