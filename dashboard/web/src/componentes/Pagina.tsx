import type { ReactNode } from "react";

interface Props {
  titulo: string;
  descripcion?: string;
  /** Botones o filtros junto al título. */
  acciones?: ReactNode;
  children: ReactNode;
}

export function Pagina({ titulo, descripcion, acciones, children }: Props) {
  return (
    <>
      <header className="encabezado">
        <div>
          <h1>{titulo}</h1>
          {descripcion && <p className="suave">{descripcion}</p>}
        </div>
        {acciones && <div className="acciones">{acciones}</div>}
      </header>
      {children}
    </>
  );
}
