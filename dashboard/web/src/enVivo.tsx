/** La conexión en vivo con el backend, compartida por todas las pantallas. */
import type { AvisosEnVivo } from "@iot/compartido";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { api, ErrorApi } from "./api";

export type Aviso = {
  [N in keyof AvisosEnVivo]: { nombre: N; datos: AvisosEnVivo[N] };
}[keyof AvisosEnVivo];

const NOMBRES: (keyof AvisosEnVivo)[] = ["listo", "evento", "monitoreo", "gateway", "rango"];

type Oyente = (aviso: Aviso) => void;

const Contexto = createContext<{
  conectado: boolean;
  escuchar: (oyente: Oyente) => () => void;
}>({ conectado: false, escuchar: () => () => {} });

export function EnVivo({ children }: { children: ReactNode }) {
  const [conectado, setConectado] = useState(false);
  const oyentes = useRef(new Set<Oyente>());

  useEffect(() => {
    let fuente: EventSource;
    let reintento: ReturnType<typeof setTimeout> | undefined;
    let terminado = false;

    function conectar() {
      fuente = new EventSource("/api/en-vivo");
      for (const nombre of NOMBRES) {
        fuente.addEventListener(nombre, (mensaje) => {
          if (nombre === "listo") setConectado(true);
          const aviso = { nombre, datos: JSON.parse((mensaje as MessageEvent).data) } as Aviso;
          for (const oyente of oyentes.current) oyente(aviso);
        });
      }
      fuente.onerror = () => {
        setConectado(false);
        // Si solo se cortó, el navegador reintenta solo.
        if (fuente.readyState === EventSource.CLOSED) void revisar();
      };
    }

    /** El servidor rechazó la conexión: puede que la sesión ya no valga. */
    async function revisar() {
      try {
        await api("/api/sesion");
      } catch (error) {
        // Con un 401 la aplicación vuelve al acceso.
        if (error instanceof ErrorApi && error.estado === 401) return;
      }
      if (!terminado) reintento = setTimeout(conectar, 5000);
    }

    conectar();
    return () => {
      terminado = true;
      clearTimeout(reintento);
      fuente.close();
    };
  }, []);

  const valor = useMemo(
    () => ({
      conectado,
      escuchar(oyente: Oyente) {
        oyentes.current.add(oyente);
        return () => void oyentes.current.delete(oyente);
      },
    }),
    [conectado],
  );
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export const useConectado = () => useContext(Contexto).conectado;

/** Ejecuta `oyente` con cada aviso mientras la pantalla esté abierta. */
export function useAvisos(oyente: Oyente) {
  const { escuchar } = useContext(Contexto);
  const actual = useRef(oyente);
  actual.current = oyente;
  // `escuchar` cambia con el estado de la conexión; el registro se renueva solo.
  useEffect(() => escuchar((aviso) => actual.current(aviso)), [escuchar]);
}
