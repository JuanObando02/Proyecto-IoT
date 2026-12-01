/** El emblema y el nombre, para el menú. */
export function Marca({ nombre }: { nombre: string }) {
  return (
    <div className="marca">
      <img className="marca-logo" src="/icono.png" alt="" width={44} height={44} />
      <span>
        {nombre}
        <small>Cadena de frío</small>
      </span>
    </div>
  );
}
