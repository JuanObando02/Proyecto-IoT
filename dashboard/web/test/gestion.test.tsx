// @vitest-environment jsdom
import { LARGO_MINIMO_CLAVE, type VistaGateway, type VistaNodo } from "@iot/compartido";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { App } from "../src/App";
import { generarClave } from "../src/paginas/Clientes";
import { evento, monitoreo } from "./ejemplos";
import {
  enVivoFalso,
  FuenteFalsa,
  OPERADOR,
  type Rutas,
  rutasDeSesion,
  servidorFalso,
} from "./falso";

let confirmar = true;
let preguntas: string[] = [];

beforeEach(() => {
  enVivoFalso();
  confirmar = true;
  preguntas = [];
  vi.stubGlobal("confirm", (pregunta: string) => {
    preguntas.push(pregunta);
    return confirmar;
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function abrir(ruta: string, rutas: Rutas) {
  window.history.replaceState(null, "", ruta);
  const falso = servidorFalso({ ...rutasDeSesion(OPERADOR), ...rutas });
  render(<App />);
  return falso;
}
type Falso = ReturnType<typeof abrir>;
/** Los cambios pedidos, sin las lecturas ni la sesión. */
const cambios = (falso: Falso) => falso.llamadas.filter((l) => l.metodo !== "GET");
const ficha = async (nombre: string) =>
  within(await screen.findByRole("listitem", { name: nombre }));
const formulario = (nombre: string) => within(screen.getByRole("form", { name: nombre }));
type Zona = ReturnType<typeof within>;
const pulsar = (zona: Zona, nombre: string) =>
  fireEvent.click(zona.getByRole("button", { name: nombre }));
const escribir = (zona: Zona, etiqueta: string, valor: string) =>
  fireEvent.change(zona.getByLabelText(etiqueta), { target: { value: valor } });
const valorDe = (zona: Zona, etiqueta: string) =>
  (zona.getByLabelText(etiqueta) as HTMLInputElement).value;

const gateway = (cambios: Partial<VistaGateway> = {}): VistaGateway => ({
  id: 1,
  mac: "AA:BB:CC:00:00:01",
  nombre: null,
  estado: "aprobado",
  huella: "11112222",
  huellaPendiente: null,
  firmware: "1.0.0",
  ultimaConexion: new Date().toISOString(),
  creadoEn: new Date().toISOString(),
  enLinea: true,
  salud: { cola: 2, rssiWifi: -61, hora: "ntp", nodosNoVistos: ["AA:BB:CC:00:00:11"] },
  nodos: [{ id: 1, mac: "AA:BB:CC:00:00:11", codigo: "N1", activo: true }],
  ...cambios,
});

describe("gateways", () => {
  const lista = (...gateways: VistaGateway[]): Rutas => ({
    "GET /api/gateways": () => [200, { gateways }],
  });
  const nuevo = gateway({
    id: 2,
    mac: "AA:BB:CC:00:00:02",
    estado: "pendiente",
    huella: "abcd1234",
    enLinea: false,
    salud: null,
    ultimaConexion: null,
    nodos: [],
  });

  test("muestra el estado en línea y lo que contó", async () => {
    abrir("/gateways", lista(gateway({ nombre: "ABC123" })));
    const tarjeta = await ficha("ABC123");
    expect(tarjeta.getByText("En línea")).toBeTruthy();
    expect(tarjeta.getByText("2 eventos · WiFi -61 dBm")).toBeTruthy();
    expect(tarjeta.getByText("No encuentra los nodos: AA:BB:CC:00:00:11")).toBeTruthy();
  });

  test("los pendientes van primero y se aprueban confirmando la huella", async () => {
    const falso = abrir("/gateways", {
      ...lista(gateway(), nuevo),
      "POST /api/gateways/2/aprobar": () => [200, {}],
    });
    const tarjeta = await ficha(nuevo.mac);
    expect(screen.getAllByRole("heading", { level: 2 })[0]?.textContent).toBe(nuevo.mac);
    expect(tarjeta.getByText("Nunca")).toBeTruthy();

    confirmar = false;
    pulsar(tarjeta, "Aprobar");
    expect(preguntas[0]).toContain("abcd1234");
    expect(cambios(falso)).toEqual([]);

    confirmar = true;
    pulsar(tarjeta, "Aprobar");
    await waitFor(() =>
      expect(cambios(falso)).toEqual([
        { metodo: "POST", ruta: "/api/gateways/2/aprobar", cuerpo: { huella: "abcd1234" } },
      ]),
    );
    // Se vuelve a leer la lista.
    await waitFor(() => expect(falso.llamadas.at(-1)?.ruta).toBe("/api/gateways"));
  });

  test("un cambio de clave se aprueba con la huella nueva o se rechaza", async () => {
    const falso = abrir("/gateways", {
      ...lista(gateway({ huellaPendiente: "99998888" })),
      "POST /api/gateways/1/clave/aprobar": () => [
        409,
        { error: "La clave cambió desde que se mostró; revisa la huella" },
      ],
      "POST /api/gateways/1/clave/rechazar": () => [200, {}],
    });
    const tarjeta = await ficha("AA:BB:CC:00:00:01");
    pulsar(tarjeta, "Aprobar la clave nueva");
    expect((await tarjeta.findByRole("alert")).textContent).toContain("La clave cambió");
    expect(cambios(falso)[0]?.cuerpo).toEqual({ huella: "99998888" });
    pulsar(tarjeta, "Rechazarla");
    await waitFor(() => expect(cambios(falso)).toHaveLength(2));
  });

  test("renombrar y desactivar", async () => {
    const falso = abrir("/gateways", {
      ...lista(gateway()),
      "PATCH /api/gateways/1": () => [200, {}],
      "POST /api/gateways/1/desactivar": () => [200, {}],
    });
    const tarjeta = await ficha("AA:BB:CC:00:00:01");
    pulsar(tarjeta, "Cambiar nombre");
    escribir(tarjeta, "Placa del vehículo o alias", "XYZ987");
    pulsar(tarjeta, "Guardar");
    // Al guardar se cierra el formulario.
    await waitFor(() => expect(tarjeta.queryByRole("form")).toBeNull());
    pulsar(tarjeta, "Desactivar");
    await waitFor(() =>
      expect(cambios(falso).map((l) => [l.metodo, l.ruta, l.cuerpo])).toEqual([
        ["PATCH", "/api/gateways/1", { nombre: "XYZ987" }],
        ["POST", "/api/gateways/1/desactivar", {}],
      ]),
    );
  });

  test("un desactivado solo se puede reactivar", async () => {
    abrir("/gateways", lista(gateway({ estado: "desactivado", enLinea: false })));
    const tarjeta = await ficha("AA:BB:CC:00:00:01");
    expect(tarjeta.getByRole("button", { name: "Reactivar" })).toBeTruthy();
    expect(tarjeta.queryByRole("button", { name: "Desactivar" })).toBeNull();
    expect(tarjeta.queryByText("Sin conexión")).toBeNull();
  });
});

const nodo = (cambios: Partial<VistaNodo> = {}): VistaNodo => ({
  id: 1,
  mac: "AA:BB:CC:00:00:11",
  codigo: "N1",
  activo: true,
  gateway: { id: 1, mac: "AA:BB:CC:00:00:01", nombre: "ABC123", estado: "aprobado" },
  monitoreoAbiertoId: null,
  ...cambios,
});
const nevera = (id: number, abierto: number | null = null) => ({
  id,
  codigo: `NV-${id}`,
  etiqueta: `Nevera ${id}`,
  monitoreoAbiertoId: abierto,
});

describe("nodos y neveras", () => {
  const rutas: Rutas = {
    "GET /api/nodos": () => [200, { nodos: [nodo()] }],
    "GET /api/gateways": () => [200, { gateways: [gateway({ nombre: "ABC123" })] }],
    "GET /api/neveras": () => [200, { neveras: [nevera(1, 7)] }],
  };

  test("registrar un nodo, con su error y su éxito", async () => {
    let libre = false;
    const falso = abrir("/equipos", {
      ...rutas,
      "POST /api/nodos": () =>
        libre ? [201, {}] : [409, { error: "Ya existe un nodo con esa MAC o ese código" }],
    });
    await screen.findByRole("option", { name: "ABC123" });
    const alta = formulario("Registrar nodo");
    escribir(alta, "MAC Bluetooth", "aa:bb:cc:00:00:12");
    escribir(alta, "Código", "N2");
    pulsar(alta, "Registrar");
    expect((await alta.findByRole("alert")).textContent).toContain("Ya existe");
    // Con el error no se pierde lo escrito.
    expect(valorDe(alta, "Código")).toBe("N2");
    expect(cambios(falso)[0]?.cuerpo).toEqual({
      mac: "aa:bb:cc:00:00:12",
      codigo: "N2",
      gatewayId: null,
    });

    libre = true;
    escribir(alta, "Gateway", "1");
    pulsar(alta, "Registrar");
    await waitFor(() => expect(valorDe(alta, "Código")).toBe(""));
    expect(cambios(falso)[1]?.cuerpo).toMatchObject({ gatewayId: 1 });
    expect(alta.queryByRole("alert")).toBeNull();
  });

  test("editar y desactivar un nodo; editar una nevera", async () => {
    const falso = abrir("/equipos", {
      ...rutas,
      "PATCH /api/nodos/1": () => [200, {}],
      "POST /api/nodos/1/desactivar": () => [200, {}],
      "PATCH /api/neveras/1": () => [200, {}],
    });
    const tarjeta = await ficha("N1");
    pulsar(tarjeta, "Editar");
    escribir(tarjeta, "Gateway", "");
    pulsar(tarjeta, "Guardar");
    await waitFor(() => expect(tarjeta.queryByRole("form")).toBeNull());
    pulsar(tarjeta, "Desactivar");

    const fria = await ficha("NV-1");
    expect(fria.getByRole("link").getAttribute("href")).toBe("/monitoreos/7");
    pulsar(fria, "Editar");
    escribir(fria, "Nombre", "Reactivos");
    pulsar(fria, "Guardar");
    await waitFor(() =>
      expect(cambios(falso).map((l) => [l.metodo, l.ruta, l.cuerpo])).toEqual([
        ["PATCH", "/api/nodos/1", { codigo: "N1", gatewayId: null }],
        ["POST", "/api/nodos/1/desactivar", {}],
        ["PATCH", "/api/neveras/1", { codigo: "NV-1", etiqueta: "Reactivos" }],
      ]),
    );
  });

  test("registrar una nevera", async () => {
    const falso = abrir("/equipos", { ...rutas, "POST /api/neveras": () => [201, {}] });
    await ficha("NV-1");
    const alta = formulario("Registrar nevera");
    escribir(alta, "Código", "NV-2");
    escribir(alta, "Nombre", "Segunda");
    pulsar(alta, "Registrar");
    await waitFor(() =>
      expect(cambios(falso)[0]?.cuerpo).toEqual({ codigo: "NV-2", etiqueta: "Segunda" }),
    );
  });
});

describe("envíos", () => {
  const cliente = (id: number, activo = true) => ({
    id,
    usuario: `lab${id}`,
    nombre: `Laboratorio ${id}`,
    correo: null,
    activo,
    creadoEn: new Date().toISOString(),
    pedidos: 1,
  });
  const base = monitoreo();
  const rutas: Rutas = {
    "GET /api/pedidos": () => [
      200,
      { pedidos: [{ ...base.pedido, creadoEn: base.inicio, monitoreos: 2 }] },
    ],
    "GET /api/monitoreos": () => [
      200,
      {
        monitoreos: [base, monitoreo({ id: 5, fin: new Date().toISOString() })],
      },
    ],
    "GET /api/usuarios": () => [200, { clientes: [cliente(2), cliente(3, false)] }],
    "GET /api/neveras": () => [200, { neveras: [nevera(1, 7), nevera(2)] }],
    "GET /api/nodos": () => [
      200,
      {
        nodos: [
          nodo({ monitoreoAbiertoId: 7 }),
          nodo({ id: 2, codigo: "LIBRE" }),
          nodo({ id: 3, codigo: "APAGADO", activo: false }),
          nodo({ id: 4, codigo: "SUELTO", gateway: null }),
        ],
      },
    ],
  };
  const opciones = (zona: Zona, etiqueta: string) =>
    within(zona.getByLabelText(etiqueta))
      .getAllByRole("option")
      .map((o) => o.textContent);

  test("solo ofrece clientes activos y equipos libres", async () => {
    abrir("/envios", rutas);
    await screen.findByRole("option", { name: "LIBRE · ABC123" });
    const iniciar = formulario("Iniciar monitoreo");
    expect(opciones(iniciar, "Nevera libre")).toEqual(["Elige una nevera", "Nevera 2 (NV-2)"]);
    expect(opciones(iniciar, "Nodo libre")).toEqual(["Elige un nodo", "LIBRE · ABC123"]);
    await screen.findByRole("option", { name: "Laboratorio 2" });
    expect(opciones(formulario("Nuevo pedido"), "Cliente")).toEqual([
      "Elige un cliente",
      "Laboratorio 2",
    ]);
  });

  test("registrar pedido, iniciar y finalizar un monitoreo", async () => {
    const falso = abrir("/envios", {
      ...rutas,
      "POST /api/pedidos": () => [201, {}],
      "POST /api/monitoreos": () => [201, {}],
      "POST /api/monitoreos/7/finalizar": () => [200, {}],
    });
    await screen.findByRole("option", { name: "LIBRE · ABC123" });
    await screen.findByRole("option", { name: "Laboratorio 2" });
    const alta = formulario("Nuevo pedido");
    escribir(alta, "Código del pedido", "PED-9");
    escribir(alta, "Cliente", "2");
    escribir(alta, "Origen", "Cali");
    escribir(alta, "Destino", "Tuluá");
    pulsar(alta, "Registrar pedido");
    await waitFor(() => expect(cambios(falso)).toHaveLength(1));

    const iniciar = formulario("Iniciar monitoreo");
    escribir(iniciar, "Pedido", "3");
    escribir(iniciar, "Nevera libre", "2");
    escribir(iniciar, "Nodo libre", "2");
    pulsar(iniciar, "Iniciar");
    await waitFor(() => expect(cambios(falso)).toHaveLength(2));

    pulsar(await ficha("Monitoreo de PED-1"), "Finalizar");
    await waitFor(() => expect(cambios(falso)).toHaveLength(3));
    expect(preguntas[0]).toContain("PED-1");
    expect(cambios(falso).map((l) => [l.ruta, l.cuerpo])).toEqual([
      ["/api/pedidos", { codigo: "PED-9", clienteId: 2, origen: "Cali", destino: "Tuluá" }],
      ["/api/monitoreos", { pedidoId: 3, neveraId: 2, nodoId: 2 }],
      ["/api/monitoreos/7/finalizar", {}],
    ]);
  });

  test("los monitoreos terminados quedan enlazados en su pedido", async () => {
    abrir("/envios", rutas);
    const pedido = await ficha("PED-1");
    await waitFor(() =>
      expect(pedido.getByRole("link").getAttribute("href")).toBe("/monitoreos/5"),
    );
    expect(pedido.getByText("En curso")).toBeTruthy();
  });
});

describe("clientes", () => {
  const rutas: Rutas = {
    "GET /api/usuarios": () => [
      200,
      {
        clientes: [
          {
            id: 2,
            usuario: "lab",
            nombre: "Laboratorio",
            correo: "lab@ejemplo.co",
            activo: true,
            creadoEn: new Date().toISOString(),
            pedidos: 1,
          },
        ],
      },
    ],
    "POST /api/usuarios": () => [201, {}],
    "PATCH /api/usuarios/2": () => [200, {}],
    "POST /api/usuarios/2/clave": () => [200, {}],
    "POST /api/usuarios/2/desactivar": () => [200, {}],
  };

  test("crear con contraseña generada y avisar que se entregue", async () => {
    const falso = abrir("/clientes", rutas);
    await ficha("lab");
    const alta = formulario("Nuevo cliente");
    escribir(alta, "Usuario", "nuevo");
    escribir(alta, "Correo para alertas (opcional)", "nuevo@ejemplo.co");
    pulsar(alta, "Generar");
    const clave = valorDe(alta, `Contraseña (mínimo ${LARGO_MINIMO_CLAVE})`);
    expect(clave.length).toBeGreaterThanOrEqual(LARGO_MINIMO_CLAVE);
    pulsar(alta, "Crear cuenta");
    expect(await screen.findByText(/Cuenta «nuevo» creada/)).toBeTruthy();
    expect(cambios(falso)[0]?.cuerpo).toEqual({
      usuario: "nuevo",
      nombre: "",
      correo: "nuevo@ejemplo.co",
      clave,
    });
    expect(valorDe(formulario("Nuevo cliente"), `Contraseña (mínimo ${LARGO_MINIMO_CLAVE})`)).toBe(
      "",
    );
  });

  test("restablecer la contraseña y desactivar", async () => {
    const falso = abrir("/clientes", rutas);
    const tarjeta = await ficha("lab");
    expect(tarjeta.getByText("Usuario lab · 1 pedido")).toBeTruthy();
    pulsar(tarjeta, "Nueva contraseña");
    escribir(tarjeta, `Contraseña (mínimo ${LARGO_MINIMO_CLAVE})`, "otra-clave-larga");
    pulsar(tarjeta, "Guardar");
    await waitFor(() => expect(tarjeta.queryByRole("form")).toBeNull());
    pulsar(tarjeta, "Desactivar");
    await waitFor(() =>
      expect(cambios(falso).map((l) => [l.ruta, l.cuerpo])).toEqual([
        ["/api/usuarios/2/clave", { clave: "otra-clave-larga" }],
        ["/api/usuarios/2/desactivar", {}],
      ]),
    );
  });

  test("el correo se ve y se puede cambiar", async () => {
    const falso = abrir("/clientes", rutas);
    const tarjeta = await ficha("lab");
    expect(tarjeta.getByText("Alertas a lab@ejemplo.co")).toBeTruthy();
    pulsar(tarjeta, "Editar datos");
    expect(valorDe(tarjeta, "Correo para alertas (opcional)")).toBe("lab@ejemplo.co");
    escribir(tarjeta, "Correo para alertas (opcional)", "otro@ejemplo.co");
    pulsar(tarjeta, "Guardar");
    await waitFor(() =>
      expect(cambios(falso)[0]).toEqual({
        metodo: "PATCH",
        ruta: "/api/usuarios/2",
        cuerpo: { nombre: "Laboratorio", correo: "otro@ejemplo.co" },
      }),
    );
  });

  test("las contraseñas generadas no se repiten ni usan signos confusos", () => {
    const claves = Array.from({ length: 50 }, () => generarClave());
    expect(new Set(claves).size).toBe(50);
    expect(claves.every((c) => c.length === 16 && !/[0O1lI]/.test(c))).toBe(true);
  });
});

describe("sin procesar", () => {
  const rechazado = (id: number, motivo: string, carga: string) => ({
    id,
    motivo,
    carga,
    eventoId: null,
    recibidoEn: "2026-11-29T15:00:00.000Z",
    gateway: { mac: "AA:BB:CC:00:00:01", nombre: "ABC123" },
  });
  const rutas: Rutas = {
    "GET /api/rechazados": ({ ruta }) =>
      ruta.includes("cursor=")
        ? [200, { rechazados: [rechazado(1, "formato", "esto no es JSON")], siguiente: null }]
        : [
            200,
            {
              rechazados: [rechazado(2, "nodo_desconocido", '{"nodo":"AA:BB:CC:00:00:99"}')],
              siguiente: 2,
            },
          ],
    "GET /api/eventos": () => [200, { eventos: [evento({ monitoreo: null })], siguiente: null }],
    "GET /api/nodos": () => [200, { nodos: [] }],
    "GET /api/gateways": () => [200, { gateways: [] }],
    "GET /api/neveras": () => [200, { neveras: [] }],
  };

  test("un nodo no registrado aparece con su motivo y se puede ir a registrarlo", async () => {
    const falso = abrir("/sin-procesar", rutas);
    const uno = await ficha("Rechazado 2");
    expect(uno.getByText("El nodo no está registrado o está desactivado")).toBeTruthy();
    expect(uno.getByText("Gateway ABC123 · nodo AA:BB:CC:00:00:99")).toBeTruthy();
    expect(uno.getByText('{"nodo":"AA:BB:CC:00:00:99"}')).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Cargar rechazados anteriores" }));
    const viejo = await ficha("Rechazado 1");
    expect(viejo.getByText("esto no es JSON")).toBeTruthy();
    expect(screen.getAllByRole("listitem", { name: /Rechazado/ })).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Cargar rechazados anteriores" })).toBeNull();

    await screen.findByRole("table");
    expect(falso.llamadas.some((l) => l.ruta.startsWith("/api/eventos?sinMonitoreo=1"))).toBe(true);

    fireEvent.click(uno.getByRole("link", { name: "Registrar o revisar ese nodo" }));
    await screen.findByRole("form", { name: "Registrar nodo" });
    expect(valorDe(formulario("Registrar nodo"), "MAC Bluetooth")).toBe("AA:BB:CC:00:00:99");
  });
});

describe("ajustes", () => {
  test("el operador cambia el rango y el menú lo refleja", async () => {
    let rango = { minimo: 2, maximo: 8 };
    const falso = abrir("/ajustes", {
      "GET /api/rango": () => [200, rango],
      "PATCH /api/rango": ({ cuerpo }) => [200, (rango = cuerpo as typeof rango)],
    });
    await screen.findByRole("form", { name: "Rango de temperatura" });
    const zona = () => formulario("Rango de temperatura");
    expect(valorDe(zona(), "Máximo (°C)")).toBe("8");

    escribir(zona(), "Mínimo (°C)", "15");
    escribir(zona(), "Máximo (°C)", "31.5");
    pulsar(zona(), "Guardar rango");
    expect(await screen.findByText("Guardado: 15 a 31,5 °C.")).toBeTruthy();
    // El servidor avisa a todas las sesiones abiertas, y el menú vuelve a leerlo.
    await act(async () => FuenteFalsa.actual().emitir("rango", rango));
    expect(await screen.findByText("15 a 31,5 °C")).toBeTruthy();
    expect(cambios(falso).map((l) => [l.metodo, l.ruta, l.cuerpo])).toEqual([
      ["PATCH", "/api/rango", { minimo: 15, maximo: 31.5 }],
    ]);
    expect(valorDe(zona(), "Mínimo (°C)")).toBe("15");
  });

  test("no envía un mínimo mayor que el máximo", async () => {
    const falso = abrir("/ajustes", {});
    await screen.findByRole("form", { name: "Rango de temperatura" });
    escribir(formulario("Rango de temperatura"), "Mínimo (°C)", "20");
    pulsar(formulario("Rango de temperatura"), "Guardar rango");
    expect((await screen.findByRole("alert")).textContent).toBe(
      "El mínimo debe ser menor que el máximo",
    );
    expect(cambios(falso)).toEqual([]);
  });
});
