import type { ReactNode } from "react";
import { useConectado } from "../enVivo";

interface Props {
  titulo: string;
  descripcion?: string;
  /** Botones o filtros junto al título. */
  acciones?: ReactNode;
  children: ReactNode;
}

export function Pagina({ titulo, descripcion, acciones, children }: Props) {
  const conectado = useConectado();
  return (
    <>
      <header className="encabezado">
        <div>
          <h1>{titulo}</h1>
          {descripcion && <p className="suave">{descripcion}</p>}
        </div>
        <div className="acciones">
          <span className={conectado ? "en-vivo" : "en-vivo apagado"} role="status">
            {conectado ? "En vivo" : "Reconectando…"}
          </span>
          {acciones}
        </div>
      </header>
      {children}
    </>
  );
}
