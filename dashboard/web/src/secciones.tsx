/** Las pantallas de la aplicación: dirección, menú y quién puede abrirlas. */
import type { Rol } from "@iot/compartido";
import type { ReactNode } from "react";
import type { NombreIcono } from "./componentes/Icono";
import { Ajustes } from "./paginas/Ajustes";
import { Clientes } from "./paginas/Clientes";
import { Envios } from "./paginas/Envios";
import { Equipos } from "./paginas/Equipos";
import { Alertas, Historial } from "./paginas/Eventos";
import { Gateways } from "./paginas/Gateways";
import { Resumen } from "./paginas/Resumen";
import { SinProcesar } from "./paginas/SinProcesar";

export interface Seccion {
  ruta: string;
  titulo: string;
  icono: NombreIcono;
  grupo: "Monitoreo" | "Gestión";
  soloOperador?: boolean;
  pagina: ReactNode;
}

export const SECCIONES: Seccion[] = [
  {
    ruta: "/",
    titulo: "Resumen",
    icono: "resumen",
    grupo: "Monitoreo",
    pagina: <Resumen />,
  },
  {
    ruta: "/alertas",
    titulo: "Alertas",
    icono: "alerta",
    grupo: "Monitoreo",
    pagina: <Alertas />,
  },
  {
    ruta: "/historial",
    titulo: "Historial",
    icono: "historial",
    grupo: "Monitoreo",
    pagina: <Historial />,
  },
  {
    ruta: "/envios",
    titulo: "Envíos",
    icono: "envio",
    grupo: "Gestión",
    soloOperador: true,
    pagina: <Envios />,
  },
  {
    ruta: "/equipos",
    titulo: "Nodos y neveras",
    icono: "nevera",
    grupo: "Gestión",
    soloOperador: true,
    pagina: <Equipos />,
  },
  {
    ruta: "/gateways",
    titulo: "Gateways",
    icono: "equipo",
    grupo: "Gestión",
    soloOperador: true,
    pagina: <Gateways />,
  },
  {
    ruta: "/clientes",
    titulo: "Clientes",
    icono: "clientes",
    grupo: "Gestión",
    soloOperador: true,
    pagina: <Clientes />,
  },
  {
    ruta: "/sin-procesar",
    titulo: "Sin procesar",
    icono: "rechazado",
    grupo: "Gestión",
    soloOperador: true,
    pagina: <SinProcesar />,
  },
  {
    ruta: "/ajustes",
    titulo: "Ajustes",
    icono: "ajustes",
    grupo: "Gestión",
    soloOperador: true,
    pagina: <Ajustes />,
  },
];

export const seccionesDe = (rol: Rol) =>
  SECCIONES.filter((seccion) => rol === "operador" || !seccion.soloOperador);
