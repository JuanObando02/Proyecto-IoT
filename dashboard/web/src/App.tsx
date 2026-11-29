import { BrowserRouter, Navigate, Route, Routes } from "react-router";
import { Marco } from "./componentes/Marco";
import { EnVivo } from "./enVivo";
import { Monitoreo } from "./paginas/Monitoreo";
import { seccionesDe } from "./secciones";
import { ConSesion, useSesion } from "./sesion";

interface Props {
  /** Nombre provisional hasta que se defina junto con el dominio (issue #26). */
  nombre?: string;
}

function Pantallas({ nombre }: { nombre: string }) {
  const { usuario } = useSesion();
  return (
    <Marco nombre={nombre}>
      <Routes>
        {seccionesDe(usuario.rol).map((seccion) => (
          <Route key={seccion.ruta} path={seccion.ruta} element={seccion.pagina} />
        ))}
        <Route path="/monitoreos/:id" element={<Monitoreo />} />
        {/* Una dirección desconocida, o de una pantalla que no le toca. */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Marco>
  );
}

export function App({ nombre = "FríoTrack" }: Props) {
  return (
    <ConSesion nombre={nombre}>
      <EnVivo>
        <BrowserRouter>
          <Pantallas nombre={nombre} />
        </BrowserRouter>
      </EnVivo>
    </ConSesion>
  );
}
