import type { AddressInfo } from "node:net";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { crearAvisosPorCorreo, redactar } from "../src/correo/avisos.js";
import { type Correo, enviarConResend } from "../src/correo/resend.js";
import { crearAppPublica } from "../src/http/publica.js";
import { sinMensajeria } from "../src/mensajeria.js";
import { crearBaseDePrueba } from "./base.js";
import { crearEscenario, vaciar } from "./escenario.js";
import { levantar, SESION } from "./servidor.js";

let base: Awaited<ReturnType<typeof crearBaseDePrueba>>;
let api: Awaited<ReturnType<typeof levantar>>;
let e: Awaited<ReturnType<typeof crearEscenario>>;
let enviados: (Correo & { clave: string })[] = [];
let fallar = false;
let registros: string[] = [];

beforeAll(async () => {
  base = await crearBaseDePrueba();
  api = await levantar(
    crearAppPublica({
      bd: base.bd,
      mensajeria: sinMensajeria,
      sesion: SESION,
      registrar: () => {},
    }),
  );
}, 60_000);
beforeEach(async () => {
  await vaciar(base.bd);
  api.cookies.clear();
  e = await crearEscenario(base.bd, api, new Date(Date.now() - 3600_000));
  await ponerCorreo(e.uno.clienteId, "uno@ejemplo.co");
  enviados = [];
  registros = [];
  fallar = false;
});
afterAll(async () => {
  await api?.cerrar();
  await base?.destruir();
});

const editar = (id: number, cuerpo: unknown) =>
  api.pedir(`/api/usuarios/${id}`, { metodo: "PATCH", cuerpo });
const ponerCorreo = (id: number, correo: string) => editar(id, { correo });

const nuevosAvisos = (pausaMs = 0) =>
  crearAvisosPorCorreo({
    bd: base.bd,
    nombreApp: "FríoTrack",
    urlWeb: "https://web.ejemplo.co",
    pausaMs,
    registrar: (m) => registros.push(m),
    enviar: async (correo, clave) => {
      if (fallar) throw new Error("servicio caído");
      enviados.push({ ...correo, clave });
    },
  });

type Envio = Awaited<ReturnType<typeof crearEscenario>>["uno"];
/** Guarda un evento y deja que los avisos lo atiendan. */
async function ocurre(
  avisos: ReturnType<typeof nuevosAvisos>,
  envio: Envio,
  opciones: Parameters<typeof e.evento>[2] = { valor: 9.5 },
) {
  const evento = await e.evento(envio, new Date("2026-11-29T15:00:00Z"), opciones);
  avisos.eventoGuardado(evento.id);
  await avisos.esperar();
  return evento;
}

describe("a quién y cuándo", () => {
  test("avisa al cliente del envío, con los datos y el enlace", async () => {
    const avisos = nuevosAvisos();
    const evento = await ocurre(avisos, e.uno);
    expect(enviados).toHaveLength(1);
    const [correo] = enviados;
    expect(correo).toMatchObject({
      para: "uno@ejemplo.co",
      asunto: "FríoTrack: temperatura fuera de rango en Nevera 1 (PED-1)",
      clave: `aviso-${evento.id}`,
    });
    expect(correo?.texto).toContain("9,5 °C (el rango es de 2 a 8 °C)");
    expect(correo?.texto).toContain("2026-11-29 10:00:00 (hora de Colombia)");
    expect(correo?.texto).toContain("PED-1: Cali → Pasto");
    expect(correo?.texto).toContain(`https://web.ejemplo.co/monitoreos/${e.uno.sesion.id}`);
  });

  test("solo el primero de cada tipo en cada monitoreo, también tras reiniciar", async () => {
    const avisos = nuevosAvisos();
    await ocurre(avisos, e.uno);
    await ocurre(avisos, e.uno, { valor: 11 });
    await ocurre(avisos, e.uno, { tipo: "impacto", valor: 5 });
    await ocurre(avisos, e.uno, { tipo: "impacto", valor: 8 });
    await ocurre(avisos, e.uno, { tipo: "apertura", valor: 20 });
    await ocurre(nuevosAvisos(), e.uno);
    expect(enviados.map((c) => c.asunto.split(": ")[1]?.split(" en ")[0])).toEqual([
      "temperatura fuera de rango",
      "impacto detectado",
      "se abrió la nevera",
    ]);
  });

  test("cada monitoreo y cada cliente van por separado", async () => {
    await ponerCorreo(e.dos.clienteId, "dos@ejemplo.co");
    const avisos = nuevosAvisos();
    await ocurre(avisos, e.uno);
    await ocurre(avisos, e.dos);
    expect(enviados.map((c) => c.para)).toEqual(["uno@ejemplo.co", "dos@ejemplo.co"]);
  });

  test("dos alertas a la vez mandan un solo correo", async () => {
    const a = await e.evento(e.uno, new Date(), { valor: 9 });
    const b = await e.evento(e.uno, new Date(), { valor: 10 });
    // Como si dos procesos las atendieran a la vez.
    const [x, y] = [nuevosAvisos(), nuevosAvisos()];
    x.eventoGuardado(a.id);
    y.eventoGuardado(b.id);
    await Promise.all([x.esperar(), y.esperar()]);
    expect(enviados).toHaveLength(1);
  });

  test("sin alerta, sin monitoreo o sin correo no se envía nada", async () => {
    const avisos = nuevosAvisos();
    await ocurre(avisos, e.uno, { valor: 5 });
    await ocurre(avisos, e.uno, { valor: 9, suelto: true });
    await ocurre(avisos, e.dos);
    avisos.eventoGuardado("no-existe");
    await avisos.esperar();
    expect(enviados).toEqual([]);
    expect(await base.bd.avisoCorreo.count()).toBe(0);
    // Al ponerle correo, la siguiente alerta ya llega.
    await ponerCorreo(e.dos.clienteId, "dos@ejemplo.co");
    await ocurre(avisos, e.dos);
    expect(enviados).toHaveLength(1);
  });

  test("una cuenta desactivada no recibe avisos", async () => {
    await api.pedir(`/api/usuarios/${e.uno.clienteId}/desactivar`, { cuerpo: {} });
    await ocurre(nuevosAvisos(), e.uno);
    expect(enviados).toEqual([]);
  });

  test("si el envío falla, lo reintenta la siguiente alerta", async () => {
    const avisos = nuevosAvisos();
    fallar = true;
    await ocurre(avisos, e.uno);
    expect(registros).toEqual(["Correo: no se envió un aviso: servicio caído"]);
    expect(await base.bd.avisoCorreo.count()).toBe(0);
    fallar = false;
    await ocurre(avisos, e.uno, { valor: 10 });
    expect(enviados).toHaveLength(1);
    // El registro no lleva la dirección del cliente.
    expect(registros.join()).not.toContain("@");
  });

  test("tras un fallo hace una pausa antes de insistir", async () => {
    const avisos = nuevosAvisos(60_000);
    fallar = true;
    await ocurre(avisos, e.uno);
    fallar = false;
    await ocurre(avisos, e.uno, { tipo: "impacto", valor: 5 });
    expect(enviados).toEqual([]);
  });
});

test("lo escrito por el operador no se convierte en HTML", () => {
  const correo = redactar(
    {
      tipo: "error_sensor",
      valor: 2,
      medidoEn: new Date(),
      monitoreoId: 1,
      pedido: { codigo: "<b>P</b>", origen: "A", destino: "B" },
      nevera: { codigo: "N", etiqueta: '<img src=x onerror="alert(1)">' },
      rango: { minimo: 2, maximo: 8 },
    },
    { nombreApp: "App" },
  );
  expect(correo.html).not.toContain("<img");
  expect(correo.html).not.toContain("<b>P</b>");
  expect(correo.texto).toContain("Sensor MPU6050");
  expect(correo.texto).not.toContain("Ver el envío");
});

describe("correo en la cuenta del cliente", () => {
  const listar = async () => (await api.pedir("/api/usuarios")).cuerpo.clientes;

  test("se guarda normalizado al crear, y se puede quitar", async () => {
    const creado = await api.pedir("/api/usuarios", {
      cuerpo: { usuario: "tres", clave: "clave-larga-de-tres", correo: "  Tres@Ejemplo.CO " },
    });
    expect(creado.cuerpo.correo).toBe("tres@ejemplo.co");
    expect((await ponerCorreo(creado.cuerpo.id, "")).cuerpo.correo).toBeNull();
  });

  test("cambiar el nombre no borra el correo, ni al revés", async () => {
    await editar(e.uno.clienteId, { nombre: "Uno" });
    await ponerCorreo(e.uno.clienteId, "nuevo@ejemplo.co");
    const cliente = (await listar()).find((c: { id: number }) => c.id === e.uno.clienteId);
    expect(cliente).toMatchObject({ nombre: "Uno", correo: "nuevo@ejemplo.co" });
  });

  test.each(["sin-arroba", "a@b", "a b@ejemplo.co", `${"x".repeat(250)}@ejemplo.co`])(
    "rechaza «%s»",
    async (correo) => {
      expect((await ponerCorreo(e.uno.clienteId, correo)).codigo).toBe(400);
    },
  );

  test("una edición vacía no es válida", async () => {
    expect((await editar(e.uno.clienteId, {})).codigo).toBe(400);
  });
});

describe("Resend", () => {
  let servidor: Server;
  let url: string;
  let estado = 200;
  const recibidas: { cabeceras: IncomingHttpHeaders; cuerpo: unknown }[] = [];

  beforeAll(async () => {
    servidor = createServer((peticion, respuesta) => {
      let cuerpo = "";
      peticion.on("data", (trozo) => (cuerpo += trozo));
      peticion.on("end", () => {
        recibidas.push({ cabeceras: peticion.headers, cuerpo: JSON.parse(cuerpo) });
        if (estado === 0) return; // nunca responde
        respuesta.writeHead(estado, { "content-type": "application/json" });
        respuesta.end(JSON.stringify(estado === 200 ? { id: "1" } : { message: "no verificado" }));
      });
    });
    await new Promise<void>((listo) => servidor.listen(0, "127.0.0.1", listo));
    url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/emails`;
  });
  afterAll(() => {
    servidor.closeAllConnections();
    servidor.close();
  });

  const enviar = () =>
    enviarConResend({ claveApi: "re_prueba", remitente: "App <a@ejemplo.co>", url, esperaMs: 300 })(
      { para: "b@ejemplo.co", asunto: "Asunto", texto: "Texto", html: "<p>Texto</p>" },
      "aviso-1",
    );

  test("manda lo que pide su API", async () => {
    estado = 200;
    await enviar();
    const { cabeceras, cuerpo } = recibidas.at(-1)!;
    expect(cabeceras).toMatchObject({
      authorization: "Bearer re_prueba",
      "idempotency-key": "aviso-1",
      "content-type": "application/json",
    });
    expect(cuerpo).toEqual({
      from: "App <a@ejemplo.co>",
      to: ["b@ejemplo.co"],
      subject: "Asunto",
      text: "Texto",
      html: "<p>Texto</p>",
    });
  });

  test("cuenta el motivo de un rechazo, sin la clave", async () => {
    estado = 403;
    const error = await enviar().catch((x: Error) => x.message);
    expect(error).toBe("Resend respondió 403: no verificado");
  });

  test("no espera indefinidamente", async () => {
    estado = 0;
    await expect(enviar()).rejects.toThrow();
  });
});
