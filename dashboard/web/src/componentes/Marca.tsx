import { Icono } from "./Icono";

export function Marca({ nombre }: { nombre: string }) {
  return (
    <div className="marca">
      <span className="marca-logo">
        <Icono nombre="copo" />
      </span>
      <span>
        {nombre}
        <small>Cadena de frío</small>
      </span>
    </div>
  );
}
