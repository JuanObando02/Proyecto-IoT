// Llegada en vivo: gateway simulado, broker real, backend real y navegadores que
// escuchan por SSE.
import { prefijoId, temaGateway } from "@iot/compartido";
import mqtt, { type MqttClient } from "mqtt";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { crearVerificador } from "../../../broker/src/backend.js";
import { iniciarBroker, type BrokerEnMarcha } from "../../../broker/src/broker.js";
import { resumen } from "../src/claves.js";
import { crearNovedades, type Novedades } from "../src/envivo/novedades.js";
import { crearAppInterna } from "../src/http/interna.js";
import { crearAppPublica } from "../src/http/publica.js";
import { sinMensajeria } from "../src/mensajeria.js";
import { conectarPlataforma, type Plataforma } from "../src/mqtt/plataforma.js";
import { crearBaseDePrueba } from "./base.js";
import { crearEscenario, MAC_GATEWAY, vaciar } from "./escenario.js";
import { levantar, SESION } from "./servidor.js";

const SECRETO = "secreto-interno-de-prueba";
const CLAVE_PLATAFORMA = "clave-plataforma-de-prueba";
const CLAVE = "c".repeat(64);

let base: Awaited<ReturnType<typeof crearBaseDePrueba>>;
let novedades: Novedades;
let api: Awaited<ReturnType<typeof levantar>>;
let interna: Awaited<ReturnType<typeof levantar>>;
let broker: BrokerEnMarcha;
let plataforma: Plataforma;
let gateway: MqttClient;
let e: Awaited<ReturnType<typeof crearEscenario>>;
const abiertos: (() => void)[] = [];
/** Lo que la ingesta pasa a los avisos por correo. */
const paraCorreo: string[] = [];

beforeAll(async () => {
  base = await crearBaseDePrueba();
  novedades = crearNovedades(base.bd, () => {});
  api = await levantar(
    crearAppPublica({
      bd: base.bd,
      mensajeria: sinMensajeria,
      sesion: SESION,
      novedades,
      latidoMs: 100,
      registrar: () => {},
    }),
  );
  interna = await levantar(crearAppInterna({ bd: base.bd, secreto: SECRETO }));
  broker = await iniciarBroker({
    config: {
      puertoDispositivos: 0,
      puertoPlataforma: 0,
      urlBackend: interna.url,
      secretoInterno: SECRETO,
      clavePlataforma: CLAVE_PLATAFORMA,
    },
    verificarGateway: crearVerificador({ urlBackend: interna.url, secretoInterno: SECRETO }),
    registrar: () => {},
  });
  plataforma = conectarPlataforma({
    url: `mqtt://127.0.0.1:${broker.puertoPlataforma}`,
    clave: CLAVE_PLATAFORMA,
    bd: base.bd,
    novedades,
    correo: { eventoGuardado: (id) => paraCorreo.push(id) },
    registrar: () => {},
  });
  await plataforma.lista;
}, 60_000);
beforeEach(async () => {
  await vaciar(base.bd);
  api.cookies.clear();
  e = await crearEscenario(base.bd, api, new Date(Date.now() - 3600_000));
  await base.bd.gateway.update({
    where: { id: e.gateway.id },
    data: { claveHash: resumen(CLAVE) },
  });
  gateway = await mqtt.connectAsync(`mqtt://127.0.0.1:${broker.puertoDispositivos}`, {
    clientId: MAC_GATEWAY,
    username: MAC_GATEWAY,
    password: CLAVE,
    reconnectPeriod: 0,
  });
});
afterEach(async () => {
  for (const cerrar of abiertos.splice(0)) cerrar();
  await gateway?.endAsync(true);
  await hasta(() => novedades.abiertas() === 0);
});
afterAll(async () => {
  await plataforma?.cerrar();
  await broker?.cerrar();
  await interna?.cerrar();
  await api?.cerrar();
  await base?.destruir();
});

async function hasta(condicion: () => boolean | Promise<boolean>, ms = 8000) {
  const limite = Date.now() + ms;
  while (!(await condicion())) {
    if (Date.now() > limite) throw new Error("No ocurrió a tiempo");
    await new Promise((listo) => setTimeout(listo, 20));
  }
}

type Navegador = { cookies: Map<string, string> };

/** Lo que haría el `EventSource` de la web. */
async function escuchar(quien: Navegador) {
  const corte = new AbortController();
  const galletas = [...quien.cookies].map(([n, v]) => `${n}=${v}`).join("; ");
  const respuesta = await fetch(`${api.url}/api/en-vivo`, {
    headers: { cookie: galletas },
    signal: corte.signal,
  });
  abiertos.push(() => corte.abort());
  const avisos: { nombre: string; datos: any }[] = [];
  const estado = { texto: "", terminado: false };
  void (async () => {
    const decodificador = new TextDecoder();
    let pendiente = "";
    try {
      for await (const trozo of respuesta.body!) {
        const texto = decodificador.decode(trozo, { stream: true });
        estado.texto += texto;
        pendiente += texto;
        const bloques = pendiente.split("\n\n");
        pendiente = bloques.pop() ?? "";
        for (const bloque of bloques) {
          const nombre = /^event: (.*)$/m.exec(bloque)?.[1];
          const datos = /^data: (.*)$/m.exec(bloque)?.[1];
          if (nombre && datos) avisos.push({ nombre, datos: JSON.parse(datos) });
        }
      }
    } catch {
      // Cortada por la prueba.
    }
    estado.terminado = true;
  })();
  const de = (nombre: string) => avisos.filter((a) => a.nombre === nombre).map((a) => a.datos);
  if (respuesta.status === 200) await hasta(() => de("listo").length === 1);
  return { respuesta, estado, avisos, de, cortar: () => corte.abort() };
}

let secuencia = 0;
async function publicar(nodo: string, cambios: object = {}) {
  secuencia += 1;
  const id = `${prefijoId(nodo)}00000009-${secuencia.toString(16).padStart(8, "0")}`;
  const carga = {
    v: 1,
    id,
    nodo,
    tipo: "temperatura",
    valor: 9.5,
    ts: Math.floor(Date.now() / 1000),
    calidadReloj: "sincronizado",
    saturado: false,
    ...cambios,
  };
  await gateway.publishAsync(temaGateway(MAC_GATEWAY, "eventos"), JSON.stringify(carga), {
    qos: 1,
  });
  return carga;
}

test("responde como un flujo de eventos que no se guarda en caché", async () => {
  const { respuesta, estado } = await escuchar(api);
  expect(respuesta.headers.get("content-type")).toBe("text/event-stream; charset=utf-8");
  expect(respuesta.headers.get("cache-control")).toBe("no-store");
  expect(respuesta.headers.get("x-accel-buffering")).toBe("no");
  expect(estado.texto.startsWith("retry: 3000\nevent: listo\ndata: {}\n\n")).toBe(true);
  await hasta(() => estado.texto.includes(": latido\n\n"));
});

test("cada quien recibe en vivo solo lo que puede ver", async () => {
  const operador = await escuchar(api);
  const uno = await escuchar(e.uno.navegador);
  const dos = await escuchar(e.dos.navegador);

  const delUno = await publicar(e.uno.mac);
  // Sin hora propia no se asocia a ningún monitoreo.
  const suelto = await publicar(e.uno.mac, { calidadReloj: "recepcion_gateway" });
  const delDos = await publicar(e.dos.mac);

  await hasta(() => operador.de("evento").length === 3 && dos.de("evento").length === 1);
  expect(operador.de("evento").map((v) => v.id)).toEqual([delUno.id, suelto.id, delDos.id]);
  expect(uno.de("evento").map((v) => v.id)).toEqual([delUno.id]);
  expect(dos.de("evento").map((v) => v.id)).toEqual([delDos.id]);
  expect(uno.de("evento")[0]).toMatchObject({
    valor: 9.5,
    alerta: true,
    nodo: { codigo: "N1" },
    monitoreo: { id: e.uno.sesion.id, pedido: { codigo: "PED-1" } },
  });
});

test("ni un reenvío ni un rechazo se anuncian", async () => {
  const operador = await escuchar(api);
  const primero = await publicar(e.uno.mac);
  await gateway.publishAsync(temaGateway(MAC_GATEWAY, "eventos"), JSON.stringify(primero), {
    qos: 1,
  });
  await publicar("AA:BB:CC:00:00:99");
  const ultimo = await publicar(e.uno.mac);
  await hasta(() => operador.de("evento").some((v) => v.id === ultimo.id));
  expect(operador.de("evento").map((v) => v.id)).toEqual([primero.id, ultimo.id]);
  // Los avisos por correo reciben exactamente lo mismo.
  expect(paraCorreo.slice(-2)).toEqual([primero.id, ultimo.id]);
});

test("el estado de un gateway solo lo recibe el operador", async () => {
  const operador = await escuchar(api);
  const cliente = await escuchar(e.uno.navegador);
  await gateway.publishAsync(
    temaGateway(MAC_GATEWAY, "estado"),
    JSON.stringify({ v: 1, enLinea: false }),
    { qos: 1 },
  );
  await hasta(() => operador.de("gateway").length === 1);
  expect(operador.de("gateway")).toEqual([{ mac: MAC_GATEWAY }]);
  // El evento posterior ya llegó, así que el aviso anterior no está en camino.
  await publicar(e.uno.mac);
  await hasta(() => cliente.de("evento").length === 1);
  expect(cliente.de("gateway")).toEqual([]);
});

test("iniciar y finalizar un monitoreo avisa a su cliente y al operador", async () => {
  const operador = await escuchar(api);
  const uno = await escuchar(e.uno.navegador);
  const dos = await escuchar(e.dos.navegador);
  const { id } = e.uno.sesion;

  await api.pedir(`/api/monitoreos/${id}/finalizar`, { cuerpo: {} });
  const nuevo = await api.pedir("/api/monitoreos", {
    cuerpo: { pedidoId: e.uno.pedido.id, neveraId: e.uno.nevera.id, nodoId: e.uno.nodo.id },
  });
  expect(nuevo.codigo).toBe(201);

  await hasta(() => uno.de("monitoreo").length === 2 && operador.de("monitoreo").length === 2);
  expect(uno.de("monitoreo")).toEqual([{ id }, { id: nuevo.cuerpo.id }]);
  expect(dos.de("monitoreo")).toEqual([]);
});

describe("cierre de la sesión", () => {
  test.each([
    ["desactivar", {}],
    ["clave", { clave: "otra-clave-del-cliente" }],
  ])("«%s» corta al instante solo a ese cliente", async (accion, cuerpo) => {
    const uno = await escuchar(e.uno.navegador);
    const dos = await escuchar(e.dos.navegador);

    const r = await api.pedir(`/api/usuarios/${e.uno.clienteId}/${accion}`, { cuerpo });
    expect(r.codigo).toBe(200);
    await hasta(() => uno.estado.terminado);
    expect(dos.estado.terminado).toBe(false);
    expect(novedades.abiertas()).toBe(1);
    // Al reintentar, ya no entra.
    expect((await escuchar(e.uno.navegador)).respuesta.status).toBe(401);
    expect(novedades.abiertas()).toBe(1);
  });

  test("una cuenta revocada mientras se conecta no llega a escuchar", async () => {
    const suscribir = novedades.suscribir;
    vi.spyOn(novedades, "suscribir").mockImplementationOnce((suscriptor) => {
      const baja = suscribir(suscriptor);
      novedades.cerrarUsuario(e.uno.clienteId);
      return baja;
    });
    expect((await escuchar(e.uno.navegador)).respuesta.status).toBe(401);
    await hasta(() => novedades.abiertas() === 0);
  });

  test("si el navegador se va, se olvida la conexión", async () => {
    const operador = await escuchar(api);
    expect(novedades.abiertas()).toBe(1);
    operador.cortar();
    await hasta(() => novedades.abiertas() === 0);
  });

  test("al apagar el backend se cierran las conexiones", async () => {
    const operador = await escuchar(api);
    novedades.cerrar();
    await hasta(() => operador.estado.terminado);
  });
});
