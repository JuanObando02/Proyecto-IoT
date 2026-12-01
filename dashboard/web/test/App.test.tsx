// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "../src/api";
import { App } from "../src/App";
import { CLIENTE, enVivoFalso, OPERADOR, rutasDeSesion, servidorFalso as servidor } from "./falso";
import type { Rutas } from "./falso";

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  enVivoFalso();
});

/** Las pantallas de monitoreo, sin datos. */
const VACIAS: Rutas = {
  "GET /api/resumen": () => [200, { monitoreos: [] }],
  "GET /api/monitoreos": () => [200, { monitoreos: [] }],
  "GET /api/eventos": () => [200, { eventos: [], siguiente: null }],
  "GET /api/gateways": () => [200, { gateways: [] }],
  "GET /api/rechazados": () => [200, { rechazados: [], siguiente: null }],
};
const servidorFalso = (rutas: Rutas) => servidor({ ...VACIAS, ...rutas });
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const menu = () => within(screen.getByRole("navigation"));
const enlaces = () =>
  menu()
    .getAllByRole("link")
    .map((enlace) => enlace.textContent);
const titulo = (nombre: string) => screen.findByRole("heading", { level: 1, name: nombre });

async function entrar(usuario: string, clave = "correcta") {
  await titulo("Iniciar sesión");
  fireEvent.change(screen.getByLabelText("Usuario"), { target: { value: usuario } });
  fireEvent.change(screen.getByLabelText("Contraseña"), { target: { value: clave } });
  fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
}

describe("acceso", () => {
  test("sin sesión pide usuario y contraseña, y admite otro nombre", async () => {
    servidorFalso(rutasDeSesion(null));
    render(<App nombre="Otro" />);
    await titulo("Iniciar sesión");
    expect(screen.getByText("Otro")).toBeTruthy();
  });

  test("una clave equivocada se explica y deja reintentar", async () => {
    servidorFalso(rutasDeSesion(null, OPERADOR));
    render(<App />);
    await entrar("operador", "mala");
    expect((await screen.findByRole("alert")).textContent).toBe("Usuario o contraseña incorrectos");
    await entrar("operador");
    await titulo("Resumen");
  });

  test("el operador ve el monitoreo y la gestión", async () => {
    servidorFalso(rutasDeSesion(null, OPERADOR));
    render(<App />);
    await entrar("operador");
    await titulo("Resumen");
    expect(enlaces()).toEqual([
      "Resumen",
      "Alertas",
      "Historial",
      "Envíos",
      "Nodos y neveras",
      "Gateways",
      "Clientes",
      "Sin procesar",
      "Ajustes",
    ]);
  });

  test("el cliente solo ve el monitoreo, con su nombre", async () => {
    servidorFalso(rutasDeSesion(CLIENTE));
    render(<App />);
    await titulo("Resumen");
    expect(enlaces()).toEqual(["Resumen", "Alertas", "Historial"]);
    expect(screen.getByText("Laboratorio Uno")).toBeTruthy();
  });

  test("un cliente que escribe una dirección de gestión vuelve al resumen", async () => {
    window.history.replaceState(null, "", "/gateways");
    servidorFalso(rutasDeSesion(CLIENTE));
    render(<App />);
    await titulo("Resumen");
    expect(window.location.pathname).toBe("/");
  });

  test("la dirección pedida se conserva al entrar", async () => {
    window.history.replaceState(null, "", "/alertas");
    servidorFalso(rutasDeSesion(null, OPERADOR));
    render(<App />);
    await entrar("operador");
    await titulo("Alertas");
    await waitFor(() => expect(document.title).toBe("Alertas · FríoTrack"));
  });

  test("cerrar sesión vuelve al acceso y olvida la pantalla", async () => {
    const { llamadas } = servidorFalso(rutasDeSesion(OPERADOR));
    render(<App />);
    await titulo("Resumen");
    fireEvent.click(menu().getByRole("link", { name: "Gateways" }));
    await titulo("Gateways");
    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    await titulo("Iniciar sesión");
    expect(window.location.pathname).toBe("/");
    expect(llamadas.at(-1)).toMatchObject({ metodo: "DELETE", ruta: "/api/sesion" });
  });

  test("si el servidor dice que la sesión ya no vale, vuelve al acceso", async () => {
    const falso = servidorFalso(rutasDeSesion(OPERADOR));
    render(<App />);
    await titulo("Resumen");
    falso.rutas["GET /api/resumen"] = () => [401, { error: "Inicia sesión" }];
    await act(() => api("/api/resumen").catch(() => {}));
    await titulo("Iniciar sesión");
  });

  test("sin servidor lo dice y permite reintentar", async () => {
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("sin red")));
    render(<App />);
    expect((await screen.findByRole("alert")).textContent).toBe("No hay conexión con el servidor");
    servidorFalso(rutasDeSesion(OPERADOR));
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await titulo("Resumen");
  });

  test("el botón del menú del celular se abre y se cierra al elegir", async () => {
    servidorFalso(rutasDeSesion(OPERADOR));
    render(<App />);
    await titulo("Resumen");
    // Al entrar, un efecto deja el menú cerrado: se espera a que haya corrido.
    await act(async () => {});
    const boton = screen.getByRole("button", { name: "Menú" });
    fireEvent.click(boton);
    expect(boton.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(menu().getByRole("link", { name: "Historial" }));
    await titulo("Historial");
    expect(boton.getAttribute("aria-expanded")).toBe("false");
  });
});
