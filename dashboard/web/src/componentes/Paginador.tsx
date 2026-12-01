/** Botones para recorrer una lista de eventos, del más reciente al más antiguo. */
import type { Paginas } from "../datos";

export function Paginador({ numero, anterior, siguiente }: Paginas) {
  if (numero === 1 && !siguiente) return null;
  return (
    <nav className="paginas" aria-label="Páginas de eventos">
      <button className="boton" disabled={!anterior} onClick={anterior}>
        ← Más recientes
      </button>
      <span className="suave">Página {numero}</span>
      <button className="boton" disabled={!siguiente} onClick={siguiente}>
        Más antiguos →
      </button>
    </nav>
  );
}
