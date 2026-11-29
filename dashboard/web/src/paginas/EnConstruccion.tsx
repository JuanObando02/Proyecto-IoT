import { Pagina } from "../componentes/Pagina";

export function EnConstruccion({ titulo }: { titulo: string }) {
  return (
    <Pagina titulo={titulo}>
      <p className="tarjeta vacio">Esta pantalla todavía no está disponible.</p>
    </Pagina>
  );
}
