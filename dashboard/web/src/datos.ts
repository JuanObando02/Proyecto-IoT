/** Consultas a la API que se mantienen al día. */
import type { PaginaEventos, VistaEvento } from "@iot/compartido";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { type Aviso, useAvisos } from "./enVivo";

interface OpcionesConsulta {
  /** Qué avisos en vivo obligan a volver a consultar. */
  alAvisar?: (aviso: Aviso) => boolean;
  /** Además, cada cuánto: algunas cosas cambian sin que pase nada. */
  cadaMs?: number;
}

/** Varios avisos seguidos se atienden con una sola consulta. */
const AGRUPAR_MS = 500;

/**
 * `clave` identifica lo que se pide: al cambiar se consulta de nuevo. Mientras
 * se actualiza se conservan los datos anteriores.
 */
export function useConsulta<T>(
  clave: string,
  consultar: () => Promise<T>,
  { alAvisar, cadaMs }: OpcionesConsulta = {},
) {
  const [estado, setEstado] = useState<{ clave: string; datos?: T; error?: string }>({ clave });
  const consulta = useRef(consultar);
  consulta.current = consultar;
  const vigente = useRef(clave);
  vigente.current = clave;
  /** Numera las consultas: una respuesta atrasada no pisa a una más nueva. */
  const pedidas = useRef(0);
  const aplicada = useRef(0);

  const recargar = useCallback(async () => {
    const turno = ++pedidas.current;
    const pedida = vigente.current;
    const aplicar = (cambio: { datos?: T; error?: string }) => {
      if (pedida !== vigente.current || turno < aplicada.current) return;
      aplicada.current = turno;
      setEstado((antes) => ({
        clave: pedida,
        ...(antes.clave === pedida && { datos: antes.datos }),
        ...cambio,
      }));
    };
    try {
      aplicar({ datos: await consulta.current() });
    } catch (error) {
      aplicar({ error: (error as Error).message });
    }
  }, []);

  useEffect(() => void recargar(), [clave, recargar]);

  const pendiente = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(pendiente.current), []);
  useAvisos((aviso) => {
    if (!alAvisar?.(aviso) || pendiente.current !== undefined) return;
    pendiente.current = setTimeout(() => {
      pendiente.current = undefined;
      void recargar();
    }, AGRUPAR_MS);
  });

  useEffect(() => {
    if (!cadaMs) return;
    const reloj = setInterval(() => void recargar(), cadaMs);
    return () => clearInterval(reloj);
  }, [cadaMs, recargar]);

  // Lo de otra clave no se muestra.
  const actual = estado.clave === clave ? estado : { clave };
  return {
    datos: actual.datos,
    error: actual.error,
    cargando: actual.datos === undefined && actual.error === undefined,
    recargar,
  };
}

export interface Filtro {
  monitoreoId?: number;
  tipo?: VistaEvento["tipo"];
  alertas?: "1";
  sinMonitoreo?: "1";
  /** Fechas ISO; `desde` entra y `hasta` no. */
  desde?: string;
  hasta?: string;
}

export function consultaDe(filtro: Filtro, extra: Record<string, string | number> = {}) {
  const parametros = Object.entries({ ...filtro, ...extra })
    .filter(([, valor]) => valor !== undefined && valor !== "")
    .map(([nombre, valor]) => [nombre, String(valor)]);
  const texto = new URLSearchParams(parametros).toString();
  return texto ? `?${texto}` : "";
}

export function cumple(evento: VistaEvento, filtro: Filtro): boolean {
  const medido = Date.parse(evento.medidoEn);
  return (
    (!filtro.monitoreoId || evento.monitoreo?.id === filtro.monitoreoId) &&
    (!filtro.tipo || evento.tipo === filtro.tipo) &&
    (!filtro.alertas || evento.alerta) &&
    (!filtro.sinMonitoreo || evento.monitoreo === null) &&
    (!filtro.desde || medido >= Date.parse(filtro.desde)) &&
    (!filtro.hasta || medido < Date.parse(filtro.hasta))
  );
}

/** El mismo orden que el servidor: más reciente primero, y por `id`. */
function comparar(a: VistaEvento, b: VistaEvento) {
  if (a.medidoEn !== b.medidoEn) return a.medidoEn < b.medidoEn ? 1 : -1;
  return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
}

export function unir(lista: VistaEvento[], nuevos: VistaEvento[]) {
  const porId = new Map([...lista, ...nuevos].map((e) => [e.id, e]));
  return [...porId.values()].sort(comparar);
}

interface Lista {
  clave: string;
  eventos: VistaEvento[];
  siguiente: string | null;
  cargando: boolean;
  error?: string;
}

/** Historial paginado al que se suman los eventos que llegan en vivo. */
export function useEventos(filtro: Filtro, limite = 50) {
  const clave = consultaDe(filtro, { limite });
  const vacia: Lista = { clave, eventos: [], siguiente: null, cargando: true };
  const [lista, setLista] = useState<Lista>(vacia);
  const vigente = useRef(clave);
  vigente.current = clave;
  /** Lo que llegó en vivo mientras se pedía la primera página. */
  const llegados = useRef<VistaEvento[]>([]);

  const pedir = useCallback(
    (cursor?: string) =>
      api<PaginaEventos>(`/api/eventos${clave}${cursor ? `&cursor=${cursor}` : ""}`),
    [clave],
  );

  const recargar = useCallback(async () => {
    llegados.current = [];
    try {
      const pagina = await pedir();
      if (vigente.current !== clave) return;
      setLista({
        clave,
        eventos: unir(pagina.eventos, llegados.current),
        siguiente: pagina.siguiente,
        cargando: false,
      });
    } catch (error) {
      if (vigente.current !== clave) return;
      setLista((antes) => ({
        ...(antes.clave === clave ? antes : { clave, eventos: [], siguiente: null }),
        cargando: false,
        error: (error as Error).message,
      }));
    }
  }, [clave, pedir]);

  useEffect(() => void recargar(), [recargar]);

  useAvisos((aviso) => {
    if (aviso.nombre === "listo") return void recargar();
    if (aviso.nombre !== "evento" || !cumple(aviso.datos, filtro)) return;
    const nuevo = aviso.datos;
    llegados.current.push(nuevo);
    setLista((antes) => {
      if (antes.clave !== clave || antes.cargando) return antes;
      const ultimo = antes.eventos.at(-1);
      // Si es anterior a todo lo cargado y quedan páginas, saldrá en ellas.
      if (antes.siguiente && ultimo && comparar(nuevo, ultimo) > 0) return antes;
      return { ...antes, eventos: unir(antes.eventos, [nuevo]) };
    });
  });

  const actual = lista.clave === clave ? lista : vacia;

  async function cargarMas() {
    if (!actual.siguiente) return;
    try {
      const pagina = await pedir(actual.siguiente);
      setLista((antes) =>
        antes.clave !== clave
          ? antes
          : {
              clave,
              eventos: unir(antes.eventos, pagina.eventos),
              siguiente: pagina.siguiente,
              cargando: false,
            },
      );
    } catch (error) {
      setLista((antes) => ({ ...antes, error: (error as Error).message }));
    }
  }

  return { ...actual, cargarMas };
}

/** Dónde se está y a dónde se puede ir. */
export interface Paginas {
  numero: number;
  anterior: (() => void) | undefined;
  siguiente: (() => void) | undefined;
}

/**
 * El historial de una página en una. Lo que llega en vivo entra por la primera;
 * las demás no se mueven mientras se leen.
 */
export function usePaginaDeEventos(filtro: Filtro, porPagina: number) {
  const base = consultaDe(filtro);
  /** El cursor de cada página por la que se ha avanzado; la primera no tiene. */
  const [vista, setVista] = useState({ base, cursores: [] as string[] });
  // Al cambiar los filtros se vuelve a la primera.
  if (vista.base !== base) setVista({ base, cursores: [] });
  const cursores = vista.base === base ? vista.cursores : [];
  const cursor = cursores.at(-1);
  const consulta = consultaDe(filtro, { limite: porPagina, ...(cursor && { cursor }) });

  const { datos, error } = useConsulta(
    `eventos${consulta}`,
    () => api<PaginaEventos>(`/api/eventos${consulta}`),
    {
      alAvisar: (a) =>
        a.nombre === "listo" || (!cursor && a.nombre === "evento" && cumple(a.datos, filtro)),
    },
  );
  const despues = datos?.siguiente;
  const ir = (nuevos: string[]) => setVista({ base, cursores: nuevos });

  const paginas: Paginas = {
    numero: cursores.length + 1,
    anterior: cursor ? () => ir(cursores.slice(0, -1)) : undefined,
    siguiente: despues ? () => ir([...cursores, despues]) : undefined,
  };
  return { eventos: datos?.eventos, error, paginas };
}
