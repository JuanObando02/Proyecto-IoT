/** Menú lateral (desplegable en el celular) alrededor de cada pantalla. */
import { RANGO_TEMPERATURA } from "@iot/compartido";
import { type ReactNode, useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router";
import { seccionesDe } from "../secciones";
import { useSesion } from "../sesion";
import { Icono } from "./Icono";
import { Marca } from "./Marca";

export function Marco({ nombre, children }: { nombre: string; children: ReactNode }) {
  const { usuario, salir } = useSesion();
  const [abierto, setAbierto] = useState(false);
  const [error, setError] = useState("");
  const { pathname } = useLocation();
  const secciones = seccionesDe(usuario.rol);
  const grupos = [...new Set(secciones.map((s) => s.grupo))];

  // Al cambiar de pantalla se cierra el menú del celular.
  useEffect(() => setAbierto(false), [pathname]);

  useEffect(() => {
    const actual = secciones.find((s) => s.ruta === pathname);
    document.title = actual ? `${actual.titulo} · ${nombre}` : nombre;
  });

  return (
    <div className="marco">
      <aside className="lateral">
        <div className="lateral-cabecera">
          <Marca nombre={nombre} />
          <button
            className="boton-menu"
            aria-expanded={abierto}
            aria-controls="menu"
            aria-label="Menú"
            onClick={() => setAbierto(!abierto)}
          >
            <Icono nombre="menu" />
          </button>
        </div>
        <div id="menu" className={abierto ? "menu abierto" : "menu"}>
          <nav>
            {grupos.map((grupo) => (
              <div key={grupo}>
                {grupos.length > 1 && <p className="grupo">{grupo}</p>}
                {secciones
                  .filter((s) => s.grupo === grupo)
                  .map((s) => (
                    <NavLink key={s.ruta} to={s.ruta} end className="enlace">
                      <Icono nombre={s.icono} />
                      {s.titulo}
                    </NavLink>
                  ))}
              </div>
            ))}
          </nav>
          <div className="pie-lateral">
            <div className="rango">
              <span>Rango objetivo</span>
              <strong>
                {RANGO_TEMPERATURA.minimo} a {RANGO_TEMPERATURA.maximo} °C
              </strong>
            </div>
            <p className="quien">
              {usuario.nombre ?? usuario.usuario}
              <small>{usuario.rol === "operador" ? "Operador" : "Cliente"}</small>
            </p>
            <button
              className="enlace"
              onClick={() => salir().catch((fallo: Error) => setError(fallo.message))}
            >
              <Icono nombre="salir" />
              Cerrar sesión
            </button>
            {error && <p role="alert">{error}</p>}
          </div>
        </div>
      </aside>
      <main className="contenido">{children}</main>
    </div>
  );
}
