// Integración: broker y backend compilados, cada uno en su proceso y arrancado
// como en producción, base real y el simulador. Requiere `npm run build`.
import { type ChildProcess, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { type AddressInfo, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { PaginaRechazados } from "@iot/compartido";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { crearBaseDePrueba } from "../../dashboard/backend/test/base.js";
import { entrar, prepararDemo } from "../src/demo.js";
import { crearGatewaySimulado, type GatewaySimulado } from "../src/gateway.js";

const raiz = (ruta: string) => fileURLToPath(new URL(`../../${ruta}`, import.meta.url));
const OPERADOR = { usuario: "operador", clave: "clave-del-operador" };
const CLIENTE = { usuario: "demo", clave: "clave-del-cliente" };
const MAC = "02:AA:BB:CC:DD:01";

let base: Awaited<ReturnType<typeof crearBaseDePrueba>>;
let entorno: Record<string, string>;
let urlApi: string;
let urlMqtt: string;
let broker: Proceso;
let backend: Proceso;
let gateway: GatewaySimulado;
const procesos = new Set<Proceso>();

async function puertoLibre() {
  const servidor = createServer();
  await new Promise<void>((listo) => servidor.listen(0, listo));
  const { port } = servidor.address() as AddressInfo;
  await new Promise((listo) => servidor.close(listo));
  return port;
}

async function hasta(condicion: () => boolean | Promise<boolean>, que: string, ms = 20_000) {
  const limite = Date.now() + ms;
  while (!(await condicion())) {
    if (Date.now() > limite) {
      const registros = [...procesos].map((p) => p.salida.slice(-1500)).join("\n---\n");
      throw new Error(`No ocurrió a tiempo: ${que}\n${registros}`);
    }
    await new Promise((listo) => setTimeout(listo, 50));
  }
}

interface Proceso {
  hijo: ChildProcess;
  salida: string;
  detener(): Promise<void>;
}

function arrancar(script: string, argumentos: string[] = [], extra: object = {}): Proceso {
  const ruta = raiz(script);
  if (!existsSync(ruta)) throw new Error(`Falta ${script}: ejecuta \`npm run build\``);
  const hijo = spawn(process.execPath, [ruta, ...argumentos], {
    env: { ...process.env, ...entorno, ...extra },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const proceso: Proceso = {
    hijo,
    salida: "",
    async detener() {
      procesos.delete(proceso);
      if (hijo.exitCode !== null || hijo.signalCode) return;
      const fin = new Promise((listo) => hijo.once("exit", listo));
      hijo.kill();
      await fin;
    },
  };
  for (const flujo of [hijo.stdout, hijo.stderr]) {
    flujo?.on("data", (datos) => (proceso.salida += datos));
  }
  procesos.add(proceso);
  return proceso;
}

async function arrancarBroker() {
  const nuevo = arrancar("broker/dist/index.js");
  await hasta(() => nuevo.salida.includes("Broker listo"), "arranque del broker");
  return nuevo;
}

async function arrancarBackend() {
  const nuevo = arrancar("dashboard/backend/dist/index.js");
  await hasta(
    () => nuevo.salida.includes("MQTT: conectado al broker"),
    "conexión del backend con el broker",
  );
  return nuevo;
}

beforeAll(async () => {
  base = await crearBaseDePrueba();
  const [web, interno, dispositivos, plataforma] = await Promise.all([
    puertoLibre(),
    puertoLibre(),
    puertoLibre(),
    puertoLibre(),
  ]);
  const secreto = () => randomBytes(32).toString("hex");
  entorno = {
    DATABASE_URL: base.url,
    INTERNO_SECRETO: secreto(),
    SESION_SECRETO: secreto(),
    MQTT_PLATAFORMA_CLAVE: secreto(),
    OPERADOR_USUARIO: OPERADOR.usuario,
    OPERADOR_CLAVE: OPERADOR.clave,
    CLIENTE_CLAVE: CLIENTE.clave,
    PUERTO: String(web),
    PUERTO_INTERNO: String(interno),
    MQTT_PUERTO_DISPOSITIVOS: String(dispositivos),
    MQTT_PUERTO_PLATAFORMA: String(plataforma),
    BACKEND_URL: `http://127.0.0.1:${interno}`,
    MQTT_URL: `mqtt://127.0.0.1:${plataforma}`,
    NODE_ENV: "test",
  };
  urlApi = `http://127.0.0.1:${web}`;
  urlMqtt = `mqtt://127.0.0.1:${dispositivos}`;
  broker = await arrancarBroker();
  backend = await arrancarBackend();
  gateway = crearGatewaySimulado({
    mac: MAC,
    clave: randomBytes(32).toString("hex"),
    urlApi,
    urlMqtt,
    esperaRespuestaMs: 700,
    intervaloEstadoMs: 500,
    reconexionMs: 200,
  });
}, 90_000);
afterAll(async () => {
  await gateway?.detener().catch(() => {});
  await Promise.all([...procesos].map((p) => p.detener()));
  await base?.destruir();
}, 60_000);

const guardados = async () => base.bd.evento.count();
const nodo = () => gateway.nodos()[0]!.mac;
const temperatura = (valor: number) =>
  gateway.publicar({ nodo: nodo(), tipo: "temperatura", valor });

// Cada paso parte del anterior.
describe("del registro a la web, y de vuelta tras cada fallo", () => {
  test("queda pendiente hasta que se aprueba y recibe sus nodos", async () => {
    expect(await gateway.registrar()).toBe("pendiente");
    await prepararDemo({ urlApi, operador: OPERADOR, cliente: CLIENTE, macGateway: MAC });
    expect(await gateway.registrar()).toBe("aprobado");
    await gateway.conectar();
    await hasta(() => gateway.nodos().length === 2, "configuración con dos nodos");
  });

  test("repetir la preparación no duplica nada", async () => {
    await prepararDemo({ urlApi, operador: OPERADOR, cliente: CLIENTE, macGateway: MAC });
    expect(await base.bd.nodo.count()).toBe(2);
    expect(await base.bd.sesion.count()).toBe(2);
  });

  test("los eventos llegan en orden y el cliente los ve", async () => {
    const respuestas = await Promise.all([temperatura(5), temperatura(9.5), temperatura(4)]);
    expect(respuestas.map((r) => r.resultado)).toEqual(["guardado", "guardado", "guardado"]);

    const comoCliente = await entrar(urlApi, CLIENTE);
    const { eventos } = await comoCliente<{ eventos: { valor: number }[] }>("/api/eventos");
    expect(eventos.map((e) => e.valor).sort()).toEqual([4, 5, 9.5]);
    const comoOperador = await entrar(urlApi, OPERADOR);
    const { monitoreos } = await comoOperador<{
      monitoreos: { gatewayEnLinea: boolean; alertas: { temperatura: number } }[];
    }>("/api/resumen");
    expect(monitoreos.some((m) => m.alertas.temperatura === 1)).toBe(true);
    expect(monitoreos.every((m) => m.gatewayEnLinea)).toBe(true);
  });

  test("un nodo no registrado se rechaza con su motivo", async () => {
    const respuesta = await gateway.publicar({
      nodo: "02:00:00:00:00:99",
      tipo: "temperatura",
      valor: 5,
    });
    expect(respuesta).toMatchObject({ resultado: "rechazado", motivo: "nodo_desconocido" });
    const operador = await entrar(urlApi, OPERADOR);
    const { rechazados } = await operador<PaginaRechazados>("/api/rechazados");
    expect(rechazados[0]).toMatchObject({ motivo: "nodo_desconocido", gateway: { mac: MAC } });
    expect(rechazados[0]?.carga).toContain("02:00:00:00:00:99");
  });

  test("con el backend caído, el evento se reintenta y se guarda una sola vez", async () => {
    const antes = await guardados();
    await backend.detener();
    const intentos = gateway.publicaciones();
    const entrega = temperatura(6);
    await hasta(() => gateway.publicaciones() >= intentos + 2, "un reintento sin respuesta");
    expect(gateway.pendientes()).toBe(1);
    backend = await arrancarBackend();
    expect((await entrega).resultado).toBe("guardado");
    expect(await guardados()).toBe(antes + 1);
  }, 40_000);

  test("con la base inaccesible no se responde ni se pierde", async () => {
    const antes = await guardados();
    // La base rechaza escrituras en la tabla de eventos hasta soltar el bloqueo.
    let soltar = () => {};
    const bloqueo = new Promise<void>((listo) => (soltar = listo));
    const transaccion = base.bd.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe("LOCK TABLE eventos IN ACCESS EXCLUSIVE MODE");
        await bloqueo;
      },
      { timeout: 30_000 },
    );
    const intentos = gateway.publicaciones();
    const entrega = temperatura(6.5);
    await hasta(() => gateway.publicaciones() >= intentos + 2, "un reintento sin respuesta");
    expect(gateway.pendientes()).toBe(1);
    soltar();
    await transaccion;
    expect((await entrega).resultado).toBe("guardado");
    expect(await guardados()).toBe(antes + 1);
  }, 40_000);

  test("tras reiniciar el broker, vuelven la configuración y la entrega", async () => {
    await broker.detener();
    await hasta(() => !gateway.conectado(), "caída de la conexión");
    const entrega = temperatura(7);
    broker = await arrancarBroker();
    expect((await entrega).resultado).toBe("guardado");
    await hasta(() => gateway.nodos().length === 2, "configuración republicada");
  }, 40_000);

  test("desactivado, se le corta y no puede volver", async () => {
    const operador = await entrar(urlApi, OPERADOR);
    const { gateways } = await operador<{ gateways: { id: number }[] }>("/api/gateways");
    await operador(`/api/gateways/${gateways[0]!.id}/desactivar`, {});
    await hasta(() => !gateway.conectado(), "desconexión");
    await hasta(() => broker.salida.includes("no aprobado"), "rechazo al reconectar");
    expect(gateway.conectado()).toBe(false);
    expect(await gateway.registrar()).toBe("desactivado");
  });
});

test("el simulador por línea de comandos funciona de principio a fin", async () => {
  const carpeta = await mkdtemp(join(tmpdir(), "simulador-"));
  const simulador = arrancar("simulador/dist/index.js", [
    "--api",
    urlApi,
    "--mqtt",
    urlMqtt,
    "--intervalo",
    "1",
    "--demo",
    "--identidad",
    join(carpeta, "identidad.json"),
  ]);
  try {
    await hasta(() => /temperatura [\d.]+ → guardado/.test(simulador.salida), "lectura guardada");
  } finally {
    await simulador.detener();
    await rm(carpeta, { recursive: true, force: true });
  }
}, 40_000);
