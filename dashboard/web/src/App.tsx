interface Props {
  /** Nombre provisional hasta que se defina junto con el dominio (issue #26). */
  nombre?: string;
}

export function App({ nombre = "FríoTrack" }: Props) {
  return (
    <main>
      <h1>{nombre}</h1>
      <p>Monitoreo de temperatura, aperturas e impactos.</p>
    </main>
  );
}
