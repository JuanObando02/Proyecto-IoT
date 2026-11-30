import type { VistaSesion } from "@iot/compartido";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { api, ErrorApi, vigilarSesion } from "./api";
import { Acceso } from "./paginas/Acceso";

interface Sesion {
  usuario: VistaSesion;
  salir: () => Promise<void>;
}

const Contexto = createContext<Sesion | null>(null);

export function useSesion(): Sesion {
  const sesion = useContext(Contexto);
  if (!sesion) throw new Error("useSesion solo funciona con una sesión abierta");
  return sesion;
}

type Estado =
  | { paso: "cargando" }
  | { paso: "fuera" }
  | { paso: "dentro"; usuario: VistaSesion }
  | { paso: "sin-servidor"; mensaje: string };

/** Muestra el acceso hasta que haya sesión, y entonces la aplicación. */
export function ConSesion({ nombre, children }: { nombre: string; children: ReactNode }) {
  const [estado, setEstado] = useState<Estado>({ paso: "cargando" });

  const comprobar = useCallback(async () => {
    setEstado({ paso: "cargando" });
    try {
      setEstado({ paso: "dentro", usuario: await api<VistaSesion>("/api/sesion") });
    } catch (error) {
      const sinSesion = error instanceof ErrorApi && error.estado === 401;
      setEstado(
        sinSesion ? { paso: "fuera" } : { paso: "sin-servidor", mensaje: (error as Error).message },
      );
    }
  }, []);

  useEffect(() => void comprobar(), [comprobar]);
  useEffect(() => vigilarSesion(() => setEstado({ paso: "fuera" })), []);

  const salir = useCallback(async () => {
    await api("/api/sesion", { metodo: "DELETE" });
    // La siguiente persona empieza en el resumen, no donde estaba la anterior.
    window.history.replaceState(null, "", "/");
    setEstado({ paso: "fuera" });
  }, []);

  if (estado.paso === "cargando") {
    return (
      <p className="pantalla-completa" role="status">
        Cargando…
      </p>
    );
  }
  if (estado.paso === "sin-servidor") {
    return (
      <div className="pantalla-completa">
        <p role="alert">{estado.mensaje}</p>
        <button className="boton principal" onClick={() => void comprobar()}>
          Reintentar
        </button>
      </div>
    );
  }
  if (estado.paso === "fuera") {
    return (
      <Acceso nombre={nombre} alEntrar={(usuario) => setEstado({ paso: "dentro", usuario })} />
    );
  }
  return (
    <Contexto.Provider key={estado.usuario.id} value={{ usuario: estado.usuario, salir }}>
      {children}
    </Contexto.Provider>
  );
}
