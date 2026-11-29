/** Formularios y botones que cambian algo en el servidor. */
import { type FormEvent, type ReactNode, useState } from "react";

/** Ejecuta un cambio mostrando si está en curso o por qué falló. */
function useEnvio() {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");

  async function enviar(accion: () => Promise<unknown>): Promise<boolean> {
    setEnviando(true);
    setError("");
    try {
      await accion();
      return true;
    } catch (fallo) {
      setError((fallo as Error).message);
      return false;
    } finally {
      setEnviando(false);
    }
  }

  return { enviando, error, enviar };
}

const Fallo = ({ mensaje }: { mensaje: string }) =>
  mensaje ? (
    <p className="aviso error" role="alert">
      {mensaje}
    </p>
  ) : null;

interface PropsFormulario {
  /** Nombre del formulario, visible salvo que `sinTitulo`. */
  titulo: string;
  sinTitulo?: boolean;
  boton: string;
  /** Recibe los campos por su `name`. */
  alEnviar: (campos: Record<string, string>) => Promise<unknown>;
  alTerminar?: () => void;
  alCancelar?: () => void;
  children: ReactNode;
}

export function Formulario(props: PropsFormulario) {
  const { enviando, error, enviar } = useEnvio();

  async function alSubmit(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const campos = Object.fromEntries(new FormData(formulario)) as Record<string, string>;
    if (await enviar(() => props.alEnviar(campos))) {
      // Queda listo para registrar el siguiente.
      formulario.reset();
      props.alTerminar?.();
    }
  }

  return (
    <form
      className={props.sinTitulo ? "formulario" : "formulario tarjeta"}
      aria-label={props.titulo}
      onSubmit={alSubmit}
    >
      {!props.sinTitulo && <h2>{props.titulo}</h2>}
      <div className="campos">{props.children}</div>
      <div className="botones">
        <button className="boton principal" disabled={enviando}>
          {props.boton}
        </button>
        {props.alCancelar && (
          <button type="button" className="boton" onClick={props.alCancelar}>
            Cancelar
          </button>
        )}
      </div>
      <Fallo mensaje={error} />
    </form>
  );
}

interface PropsAccion {
  accion: () => Promise<unknown>;
  /** Pregunta antes de hacerlo. */
  confirmar?: string;
  principal?: boolean;
  peligro?: boolean;
  children: ReactNode;
}

export function Accion({ accion, confirmar, principal, peligro, children }: PropsAccion) {
  const { enviando, error, enviar } = useEnvio();
  return (
    <span className="accion">
      <button
        type="button"
        className={`boton${principal ? " principal" : ""}${peligro ? " peligro" : ""}`}
        disabled={enviando}
        onClick={() => {
          if (!confirmar || window.confirm(confirmar)) void enviar(accion);
        }}
      >
        {children}
      </button>
      <Fallo mensaje={error} />
    </span>
  );
}

interface PropsEdicion extends Omit<PropsFormulario, "sinTitulo" | "alCancelar" | "boton"> {
  /** Texto del botón que abre el formulario. */
  abrir: string;
  boton?: string;
}

/** Un botón que despliega un formulario pequeño y lo cierra al guardar. */
export function Edicion({ abrir, boton = "Guardar", alTerminar, ...formulario }: PropsEdicion) {
  const [abierto, setAbierto] = useState(false);
  if (!abierto) {
    return (
      <button type="button" className="boton" onClick={() => setAbierto(true)}>
        {abrir}
      </button>
    );
  }
  return (
    <div className="edicion">
      <Formulario
        {...formulario}
        sinTitulo
        boton={boton}
        alCancelar={() => setAbierto(false)}
        alTerminar={() => {
          setAbierto(false);
          alTerminar?.();
        }}
      />
    </div>
  );
}
