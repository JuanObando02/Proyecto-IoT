import type { VistaSesion } from "@iot/compartido";
import { type FormEvent, useState } from "react";
import { api } from "../api";
import { Marca } from "../componentes/Marca";

/** El nombre que trae dibujado el logo. */
const NOMBRE_DEL_LOGO = "FríoTrack";

interface Props {
  nombre: string;
  alEntrar: (usuario: VistaSesion) => void;
}

export function Acceso({ nombre, alEntrar }: Props) {
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function entrar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const datos = Object.fromEntries(new FormData(evento.currentTarget));
    setEnviando(true);
    setError("");
    try {
      alEntrar(await api<VistaSesion>("/api/sesion", { cuerpo: datos }));
    } catch (fallo) {
      setError((fallo as Error).message);
      setEnviando(false);
    }
  }

  return (
    <main className="acceso">
      <form className="tarjeta" onSubmit={entrar}>
        {nombre === NOMBRE_DEL_LOGO ? (
          <img className="logo" src="/logo.png" alt={nombre} width={220} height={220} />
        ) : (
          <Marca nombre={nombre} />
        )}
        <h1>Iniciar sesión</h1>
        <p className="suave">Monitoreo de la cadena de frío durante el transporte.</p>
        <label>
          Usuario
          <input name="usuario" autoComplete="username" autoCapitalize="none" required />
        </label>
        <label>
          Contraseña
          <input name="clave" type="password" autoComplete="current-password" required />
        </label>
        <button className="boton principal" disabled={enviando}>
          {enviando ? "Entrando…" : "Entrar"}
        </button>
        {error && (
          <p className="aviso error" role="alert">
            {error}
          </p>
        )}
      </form>
    </main>
  );
}
