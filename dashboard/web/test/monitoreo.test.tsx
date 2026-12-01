// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { AVISO_RECIENTE_S } from "@iot/compartido";
import { App } from "../src/App";
import { evento, monitoreo, resumen } from "./ejemplos";
import { CLIENTE, enVivoFalso, OPERADOR, type Rutas, rutasDeSesion, servidorFalso } from "./falso";

let fuentes: ReturnType<typeof enVivoFalso>;

beforeEach(() => {
  fuentes = enVivoFalso();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function abrir(ruta: string, rutas: Rutas, quien = OPERADOR) {
  window.history.replaceState(null, "", ruta);
  const falso = servidorFalso({
    ...rutasDeSesion(quien),
    "GET /api/monitoreos": () => [200, { monitoreos: [monitoreo()] }],
    "GET /api/eventos": () => [200, { eventos: [], siguiente: null }],
    ...rutas,
  });
  render(<App />);
  return falso;
}
const emitir = (nombre: string, datos?: unknown) =>
  act(async () => fuentes.actual().emitir(nombre, datos));
const indicador = (nombre: string) => screen.getByText(nombre, { selector: "dt" }).nextSibling;
const pedidas = (falso: ReturnType<typeof abrir>, inicio: string) =>
  falso.llamadas.filter((l) => l.ruta.startsWith(inicio));
const esperar = { timeout: 3000 };

describe("resumen", () => {
  const dos = () => [
    resumen({ gatewayEnLinea: true }),
    resumen({
      monitoreo: { id: 8, nevera: { id: 5, codigo: "NV-2", etiqueta: "Reactivos B" } },
      temperatura: { valor: 9.5, alerta: true, medidoEn: new Date().toISOString() },
      alertas: { temperatura: 2, apertura: 1, impacto: 0, error_sensor: 0 },
      gatewayEnLinea: false,
    }),
  ];

  test("indicadores y estado por nevera", async () => {
    abrir("/", { "GET /api/resumen": () => [200, { monitoreos: dos() }] });
    const buena = (await screen.findByText("Reactivos A")).closest("a")!;
    expect(buena.getAttribute("href")).toBe("/monitoreos/7");
    expect(within(buena).getByText("En rango")).toBeTruthy();
    expect(within(buena).getByText("Gateway en línea")).toBeTruthy();
    expect(within(buena).getByText("Sin alertas")).toBeTruthy();
    const mala = screen.getByText("Reactivos B").closest("a")!;
    expect(within(mala).getByText("Fuera de rango")).toBeTruthy();
    expect(within(mala).getByText("9,5 °C")).toBeTruthy();
    expect(within(mala).getByText("Alertas: 2 temperaturas · 1 apertura")).toBeTruthy();
    expect(within(mala).getByText("Gateway sin conexión")).toBeTruthy();
    expect(indicador("Monitoreos activos")?.textContent).toBe("2");
    expect(indicador("En rango")?.textContent).toBe("1");
    expect(indicador("Fuera de rango")?.textContent).toBe("1");
    expect(indicador("Sin datos recientes")?.textContent).toBe("0");
  });

  test("sin lecturas hace más de seis minutos lo dice", async () => {
    const vieja = new Date(Date.now() - 400_000).toISOString();
    abrir("/", {
      "GET /api/resumen": () => [
        200,
        { monitoreos: [resumen({ temperatura: { valor: 5, alerta: false, medidoEn: vieja } })] },
      ],
    });
    const tarjeta = (await screen.findByText("Reactivos A")).closest("a")!;
    expect(within(tarjeta).getByText("Sin datos recientes")).toBeTruthy();
    expect(indicador("Sin datos recientes")?.textContent).toBe("1");
  });

  test("cambia solo cuando llega un evento, y la alerta aparece", async () => {
    let valor = 5.4;
    const falso = abrir("/", {
      "GET /api/resumen": () => [
        200,
        {
          monitoreos: [
            resumen({
              temperatura: { valor, alerta: valor > 8, medidoEn: new Date().toISOString() },
            }),
          ],
        },
      ],
    });
    await screen.findByText("5,4 °C");
    expect(screen.getByText("Reconectando…")).toBeTruthy();
    await emitir("listo");
    expect(screen.getByText("En vivo")).toBeTruthy();

    valor = 11;
    await emitir("evento", evento({ valor: 11, alerta: true }));
    expect(screen.getByText("Temperatura: 11,0 °C")).toBeTruthy();
    expect(await screen.findByText("11,0 °C", {}, esperar)).toBeTruthy();
    expect(pedidas(falso, "/api/resumen").length).toBeGreaterThan(1);
  });

  test("el cliente no ve nada de los gateways", async () => {
    abrir("/", { "GET /api/resumen": () => [200, { monitoreos: [resumen()] }] }, CLIENTE);
    await screen.findByText("Reactivos A");
    expect(screen.queryByText(/Gateway/)).toBeNull();
  });

  test("si la consulta falla, lo dice", async () => {
    abrir("/", { "GET /api/resumen": () => [500, { error: "Error interno" }] });
    expect((await screen.findByRole("alert")).textContent).toBe("Error interno");
  });
});

describe("alertas e historial", () => {
  const en = (minuto: number, id: string, cambios = {}) =>
    evento({
      id,
      alerta: true,
      valor: 9 + minuto / 10,
      medidoEn: `2026-11-29T15:${String(minuto).padStart(2, "0")}:00.000Z`,
      ...cambios,
    });
  const filas = () => screen.getAllByRole("row").slice(1);

  test("las alertas piden solo alertas y el CSV lleva los mismos filtros", async () => {
    const falso = abrir("/alertas", {
      "GET /api/eventos": () => [200, { eventos: [en(10, "a")], siguiente: null }],
    });
    await screen.findByRole("table");
    expect(pedidas(falso, "/api/eventos")[0]?.ruta).toBe("/api/eventos?alertas=1&limite=15");

    fireEvent.change(screen.getByLabelText("Tipo"), { target: { value: "impacto" } });
    fireEvent.change(screen.getByLabelText("Hasta"), { target: { value: "2026-11-29" } });
    await screen.findByRole("table");
    const csv = screen.getByRole("link", { name: "Descargar CSV" }).getAttribute("href")!;
    expect(Object.fromEntries(new URL(csv, "http://x").searchParams)).toEqual({
      alertas: "1",
      tipo: "impacto",
      hasta: "2026-11-30T05:00:00.000Z",
    });
    expect(window.location.search).toBe("?tipo=impacto&hasta=2026-11-29");
    expect(pedidas(falso, "/api/eventos").at(-1)?.ruta).toContain("tipo=impacto");
  });

  test("los filtros llegan puestos desde la dirección", async () => {
    const falso = abrir("/historial?monitoreoId=7&tipo=temperatura&desde=ayer", {});
    await screen.findByText("No hay eventos con estos filtros.");
    expect(pedidas(falso, "/api/eventos")[0]?.ruta).toBe(
      "/api/eventos?monitoreoId=7&tipo=temperatura&limite=15",
    );
    await screen.findByRole("option", { name: "PED-1 · Reactivos A" });
    expect((screen.getByLabelText("Monitoreo") as HTMLSelectElement).value).toBe("7");
  });

  test("va por páginas, y lo que llega en vivo entra por la primera", async () => {
    let primera = [en(20, "a"), en(10, "b")];
    const falso = abrir("/alertas", {
      "GET /api/eventos": ({ ruta }) =>
        ruta.includes("cursor=")
          ? [200, { eventos: [en(1, "c")], siguiente: null }]
          : [200, { eventos: primera, siguiente: "123_b" }],
    });
    await screen.findByRole("table");
    expect(filas()).toHaveLength(2);

    primera = [en(30, "nuevo"), en(20, "a")];
    await emitir("evento", en(30, "nuevo"));
    await screen.findByText("12,0 °C", undefined, esperar);
    // La página no crece.
    expect(filas()).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: /Más antiguos/ }));
    await screen.findByText("9,1 °C");
    expect(filas()).toHaveLength(1);
    expect(screen.getByText("Página 2")).toBeTruthy();
    const antes = pedidas(falso, "/api/eventos?").length;
    await emitir("evento", en(31, "otro"));
    await act(() => new Promise((listo) => setTimeout(listo, 700)));
    expect(pedidas(falso, "/api/eventos?")).toHaveLength(antes);

    // Otro filtro empieza por la primera página.
    fireEvent.change(screen.getByLabelText("Tipo"), { target: { value: "impacto" } });
    await screen.findByText("Página 1");
    expect(pedidas(falso, "/api/eventos?").at(-1)?.ruta).toBe(
      "/api/eventos?alertas=1&tipo=impacto&limite=15",
    );
  });

  test("al reconectar vuelve a consultar lo que se perdió", async () => {
    let eventos = [en(10, "a")];
    abrir("/alertas", { "GET /api/eventos": () => [200, { eventos, siguiente: null }] });
    await screen.findByRole("table");
    eventos = [en(20, "b"), en(10, "a")];
    await emitir("listo");
    await screen.findByText("11,0 °C", undefined, esperar);
    expect(filas()).toHaveLength(2);
  });

  test("un evento sin monitoreo se identifica por su nodo", async () => {
    abrir("/historial", {
      "GET /api/eventos": () => [
        200,
        {
          eventos: [en(10, "a", { monitoreo: null, calidadReloj: "recepcion_gateway" })],
          siguiente: null,
        },
      ],
    });
    await screen.findByText("Sin monitoreo");
    expect(screen.getByText("hora de llegada")).toBeTruthy();
  });
});

describe("un monitoreo", () => {
  const rutas = (eventos = [evento({ valor: 9.2, alerta: true }), evento({ id: "b" })]): Rutas => ({
    "GET /api/monitoreos/7/resumen": () => [200, resumen({ gatewayEnLinea: true })],
    "GET /api/eventos": () => [200, { eventos, siguiente: null }],
  });

  const conImpacto = (haceSegundos: number, fin: string | null = null): Rutas => ({
    ...rutas(),
    "GET /api/monitoreos/7/resumen": () => [
      200,
      resumen({
        monitoreo: { fin },
        ultimoImpacto: {
          valor: 7.2,
          saturado: false,
          medidoEn: new Date(Date.now() - haceSegundos * 1000).toISOString(),
        },
      }),
    ],
  });

  test("un impacto reciente sale en rojo junto a la temperatura", async () => {
    abrir("/monitoreos/7", conImpacto(40));
    expect((await screen.findByRole("alert")).textContent).toContain("Impacto de 7,2 g");
  });

  test.each([
    ["uno de hace rato", conImpacto(AVISO_RECIENTE_S + 30)],
    ["en un monitoreo terminado", conImpacto(40, new Date().toISOString())],
  ])("no destaca %s", async (_nombre, deEste) => {
    abrir("/monitoreos/7", deEste);
    await screen.findByRole("img", { name: /Temperatura/ });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  const conApertura = (haceSegundos: number): Rutas => ({
    ...rutas(),
    "GET /api/monitoreos/7/resumen": () => [
      200,
      resumen({
        ultimaApertura: {
          medidoEn: new Date(Date.now() - haceSegundos * 1000).toISOString(),
        },
      }),
    ],
  });

  test("una apertura reciente sale en rojo junto a la temperatura", async () => {
    abrir("/monitoreos/7", conApertura(40));
    expect((await screen.findByRole("alert")).textContent).toContain("Se abrió la nevera");
  });

  test("no destaca una apertura de hace rato", async () => {
    abrir("/monitoreos/7", conApertura(AVISO_RECIENTE_S + 30));
    await screen.findByRole("img", { name: /Temperatura/ });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("ficha, gráfica, periodo y descarga", async () => {
    const falso = abrir("/monitoreos/7", rutas());
    const grafica = await screen.findByRole("img", { name: /Temperatura: 2 lecturas/ });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Reactivos A");
    expect(screen.getByText("Laboratorio Uno")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Descargar CSV" }).getAttribute("href")).toBe(
      "/api/eventos/csv?monitoreoId=7",
    );
    expect(pedidas(falso, "/api/eventos?monitoreoId=7&tipo=temperatura")[0]?.ruta).toContain(
      "desde=",
    );

    // Con el teclado se recorre cada lectura.
    fireEvent.keyDown(grafica, { key: "ArrowLeft" });
    const burbuja = () => document.querySelector(".burbuja")?.textContent;
    expect(burbuja()).toContain("fuera de rango");
    fireEvent.keyDown(grafica, { key: "ArrowLeft" });
    expect(burbuja()).toContain("5,4 °C");
    fireEvent.blur(grafica);
    expect(burbuja()).toBeUndefined();

    fireEvent.click(screen.getByRole("button", { name: "Todo" }));
    await screen.findByRole("img", { name: /Temperatura: 2 lecturas/ });
    const ultima = pedidas(falso, "/api/eventos?monitoreoId=7&tipo=temperatura").at(-1)?.ruta;
    expect(ultima).not.toContain("desde=");
  });

  const filas = () => screen.getAllByRole("row").slice(1);
  /** Dos páginas: la segunda se pide con el cursor de la primera. */
  const dosPaginas = (): Rutas => ({
    ...rutas(),
    "GET /api/eventos": ({ ruta }) => [
      200,
      ruta.includes("cursor=")
        ? { eventos: [evento({ id: "viejo", valor: 3.3 })], siguiente: null }
        : { eventos: [evento({ id: "a" }), evento({ id: "b" })], siguiente: "123_b" },
    ],
  });
  const tabla = (falso: ReturnType<typeof abrir>) =>
    pedidas(falso, "/api/eventos?").filter((l) => /limite=10(&|$)/.test(l.ruta));

  test("los eventos van por páginas", async () => {
    const falso = abrir("/monitoreos/7", dosPaginas());
    await screen.findByRole("table");
    expect(filas()).toHaveLength(2);
    expect(tabla(falso)[0]?.ruta).toBe("/api/eventos?monitoreoId=7&limite=10");
    const boton = (name: RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
    expect(boton(/Más recientes/).disabled).toBe(true);

    fireEvent.click(boton(/Más antiguos/));
    await screen.findByText("Página 2");
    await screen.findByRole("table");
    // La página sustituye a la anterior: la tabla no crece.
    expect(filas()).toHaveLength(1);
    expect(tabla(falso).at(-1)?.ruta).toContain("cursor=123_b");
    expect(boton(/Más antiguos/).disabled).toBe(true);

    fireEvent.click(boton(/Más recientes/));
    await screen.findByText("Página 1");
    await screen.findByRole("table");
    expect(filas()).toHaveLength(2);
  });

  test("filtrar vuelve a la primera página y vale también para el CSV", async () => {
    const falso = abrir("/monitoreos/7", dosPaginas());
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("button", { name: /Más antiguos/ }));
    await screen.findByText("Página 2");

    fireEvent.click(screen.getByRole("button", { name: "Impactos" }));
    await screen.findByText("Página 1");
    expect(tabla(falso).at(-1)?.ruta).toBe("/api/eventos?monitoreoId=7&tipo=impacto&limite=10");
    expect(screen.getByRole("link", { name: "Descargar CSV" }).getAttribute("href")).toBe(
      "/api/eventos/csv?monitoreoId=7&tipo=impacto",
    );

    fireEvent.click(screen.getByRole("button", { name: "Alertas", pressed: false }));
    await screen.findByRole("table");
    expect(tabla(falso).at(-1)?.ruta).toBe("/api/eventos?monitoreoId=7&alertas=1&limite=10");
  });

  test("sin lecturas no dibuja la gráfica", async () => {
    abrir("/monitoreos/7", rutas([]));
    await screen.findByText("No hay lecturas de temperatura en este periodo.");
    expect(screen.queryByRole("img")).toBeNull();
  });

  test("uno que no existe o es ajeno muestra el motivo", async () => {
    abrir(
      "/monitoreos/99",
      { "GET /api/monitoreos/99/resumen": () => [404, { error: "Ese monitoreo no existe" }] },
      CLIENTE,
    );
    expect((await screen.findByRole("alert")).textContent).toBe("Ese monitoreo no existe");
  });
});

describe("conexión en vivo", () => {
  const rutas: Rutas = { "GET /api/resumen": () => [200, { monitoreos: [] }] };

  test("se cierra al salir de la aplicación", async () => {
    abrir("/", rutas);
    await screen.findByText("No hay ningún monitoreo en curso.");
    const fuente = fuentes.actual();
    expect(fuente.url).toBe("/api/en-vivo");
    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    await screen.findByRole("heading", { name: "Iniciar sesión" });
    expect(fuente.readyState).toBe(fuentes.CLOSED);
  });

  test("si el servidor la rechaza porque la sesión ya no vale, vuelve al acceso", async () => {
    const falso = abrir("/", rutas);
    await screen.findByText("No hay ningún monitoreo en curso.");
    falso.rutas["GET /api/sesion"] = () => [401, { error: "Inicia sesión" }];
    await act(async () => {
      fuentes.actual().readyState = fuentes.CLOSED;
      fuentes.actual().onerror?.();
    });
    await screen.findByRole("heading", { name: "Iniciar sesión" });
  });

  test("un corte normal solo lo indica: el navegador reintenta", async () => {
    abrir("/", rutas);
    await screen.findByText("No hay ningún monitoreo en curso.");
    await emitir("listo");
    await act(async () => fuentes.actual().onerror?.());
    expect(screen.getByText("Reconectando…")).toBeTruthy();
    expect(fuentes.abiertas).toHaveLength(1);
  });
});
