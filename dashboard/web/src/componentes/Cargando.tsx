/** Lo que se muestra mientras no hay datos, o si fallan. */
export function Cargando({ error }: { error?: string | undefined }) {
  return error ? (
    <p className="aviso error" role="alert">
      {error}
    </p>
  ) : (
    <p className="suave" role="status">
      Cargando…
    </p>
  );
}
