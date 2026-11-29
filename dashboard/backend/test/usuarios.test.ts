import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { resumen } from "../src/claves.js";
import { hashClave, verificarClave } from "../src/contrasenas.js";
import { crearAppPublica } from "../src/http/publica.js";
import { sinMensajeria } from "../src/mensajeria.js";
import { asegurarOperador } from "../src/usuarios/operador.js";
import { crearBaseDePrueba } from "./base.js";
import { entrarComoOperador, iniciarSesion, levantar, OPERADOR, SESION } from "./servidor.js";

const CLAVE = "clave-del-cliente";
const OTRA = "otra-clave-distinta";

let base: Awaited<ReturnType<typeof crearBaseDePrueba>>;
let api: Awaited<ReturnType<typeof levantar>>;

const app = (cambios: { intentosFallidos?: number; segura?: boolean } = {}) =>
  crearAppPublica({
    bd: base.bd,
    mensajeria: sinMensajeria,
    sesion: { ...SESION, segura: cambios.segura ?? false },
    intentosFallidos: cambios.intentosFallidos ?? 10_000,
    registrar: () => {},
  });

beforeAll(async () => {
  base = await crearBaseDePrueba();
  api = await levantar(app());
}, 60_000);
beforeEach(async () => {
  await base.bd.$executeRawUnsafe("TRUNCATE usuarios, gateways RESTART IDENTITY CASCADE");
  api.cookies.clear();
  await entrarComoOperador(base.bd, api);
});
afterAll(async () => {
  await api?.cerrar();
  await base?.destruir();
});

/** Crea un cliente y devuelve su id y un navegador con su sesión abierta. */
async function cliente(usuario = "laboratorio") {
  const creado = await api.pedir("/api/usuarios", { cuerpo: { usuario, clave: CLAVE } });
  const navegador = api.navegador();
  await iniciarSesion(navegador, usuario, CLAVE);
  return { id: creado.cuerpo.id as number, navegador };
}
const sesionDe = async (navegador: { pedir: typeof api.pedir }) =>
  (await navegador.pedir("/api/sesion")).codigo;

describe("contraseñas", () => {
  test("cada una tiene su sal y solo verifica la correcta", async () => {
    const [a, b] = await Promise.all([hashClave(CLAVE), hashClave(CLAVE)]);
    expect(a).not.toBe(b);
    expect(a).not.toContain(CLAVE);
    expect(await verificarClave(CLAVE, a)).toBe(true);
    expect(await verificarClave(OTRA, a)).toBe(false);
    expect(await verificarClave(CLAVE, "texto cualquiera")).toBe(false);
  });
});

describe("sesión", () => {
  test("entra sin distinguir mayúsculas en el usuario y no devuelve el resumen", async () => {
    const navegador = api.navegador();
    const r = await iniciarSesion(navegador, " Operador ", OPERADOR.clave);
    expect(r.cuerpo).toEqual({
      id: expect.any(Number),
      usuario: "operador",
      nombre: null,
      rol: "operador",
    });
    expect((await navegador.pedir("/api/sesion")).cuerpo).toEqual(r.cuerpo);
  });

  test("clave incorrecta y usuario inexistente responden igual", async () => {
    const navegador = api.navegador();
    const mala = await iniciarSesion(navegador, "operador", OTRA);
    const nadie = await iniciarSesion(navegador, "nadie", OTRA);
    expect(mala).toEqual(nadie);
    expect(mala.codigo).toBe(401);
    expect(await sesionDe(navegador)).toBe(401);
  });

  test("cerrar sesión la termina", async () => {
    expect((await api.pedir("/api/sesion", { metodo: "DELETE" })).codigo).toBe(204);
    expect(await sesionDe(api)).toBe(401);
  });

  test("la cookie no es accesible desde JavaScript ni viaja desde otros sitios", async () => {
    const r = await iniciarSesion(api.navegador(), OPERADOR.usuario, OPERADOR.clave);
    expect(r.galletas).toHaveLength(2);
    for (const galleta of r.galletas!) {
      expect(galleta.toLowerCase()).toContain("httponly");
      expect(galleta.toLowerCase()).toContain("samesite=strict");
    }
  });

  test("en producción la cookie exige HTTPS", async () => {
    const segura = await levantar(app({ segura: true }));
    const r = await segura.pedir("/api/sesion", {
      cuerpo: OPERADOR,
      cabeceras: { "x-forwarded-proto": "https" },
    });
    expect(r.galletas?.every((g) => g.toLowerCase().includes("secure"))).toBe(true);
    await segura.cerrar();
  });

  test("una cookie alterada no sirve", async () => {
    const valor = api.cookies.get("sesion")!;
    const datos = JSON.parse(Buffer.from(valor, "base64").toString());
    api.cookies.set(
      "sesion",
      Buffer.from(JSON.stringify({ ...datos, id: datos.id + 1 })).toString("base64"),
    );
    expect(await sesionDe(api)).toBe(401);
  });

  test("limita los intentos fallidos pero no los correctos", async () => {
    const limitada = await levantar(app({ intentosFallidos: 2 }));
    const intento = (clave: string) =>
      iniciarSesion(limitada, OPERADOR.usuario, clave).then((r) => r.codigo);
    expect(await intento(OPERADOR.clave)).toBe(200);
    expect(await intento(OPERADOR.clave)).toBe(200);
    expect(await intento(OPERADOR.clave)).toBe(200);
    expect(await intento(OTRA)).toBe(401);
    expect(await intento(OTRA)).toBe(401);
    expect(await intento(OTRA)).toBe(429);
    expect(await intento(OPERADOR.clave)).toBe(429);
    await limitada.cerrar();
  });
});

describe("gestión de clientes", () => {
  test("crea, lista y renombra sin exponer resúmenes", async () => {
    const r = await api.pedir("/api/usuarios", {
      cuerpo: { usuario: " Lab.Pasto ", nombre: "Laboratorio Pasto", clave: CLAVE },
    });
    expect(r.codigo).toBe(201);
    await api.pedir(`/api/usuarios/${r.cuerpo.id}`, {
      metodo: "PATCH",
      cuerpo: { nombre: "Otro" },
    });
    const { cuerpo } = await api.pedir("/api/usuarios");
    expect(cuerpo.clientes).toEqual([
      expect.objectContaining({ usuario: "lab.pasto", nombre: "Otro", activo: true, pedidos: 0 }),
    ]);
    expect(JSON.stringify(cuerpo)).not.toContain("scrypt");
  });

  test.each([
    [{ usuario: "ab", clave: CLAVE }, 400],
    [{ usuario: "con espacio", clave: CLAVE }, 400],
    [{ usuario: "valido", clave: "corta" }, 400],
    [{ usuario: "operador", clave: CLAVE }, 409],
  ])("rechaza %j", async (cuerpo, codigo) => {
    expect((await api.pedir("/api/usuarios", { cuerpo })).codigo).toBe(codigo);
  });

  test("no permite crear otro operador", async () => {
    await api.pedir("/api/usuarios", {
      cuerpo: { usuario: "intruso", clave: CLAVE, rol: "operador" },
    });
    const fila = await base.bd.usuario.findUniqueOrThrow({ where: { usuario: "intruso" } });
    expect(fila.rol).toBe("cliente");
  });

  test("desactivar corta la sesión al instante; reactivar exige entrar de nuevo", async () => {
    const { id, navegador } = await cliente();
    const copia = new Map(navegador.cookies);
    expect(await sesionDe(navegador)).toBe(200);

    await api.pedir(`/api/usuarios/${id}/desactivar`, { cuerpo: {} });
    expect(await sesionDe(navegador)).toBe(401);
    expect((await iniciarSesion(navegador, "laboratorio", CLAVE)).codigo).toBe(401);

    await api.pedir(`/api/usuarios/${id}/reactivar`, { cuerpo: {} });
    for (const [nombre, valor] of copia) navegador.cookies.set(nombre, valor);
    expect(await sesionDe(navegador)).toBe(401);
    expect((await iniciarSesion(navegador, "laboratorio", CLAVE)).codigo).toBe(200);
  });

  test("restablecer la clave cierra sus sesiones", async () => {
    const { id, navegador } = await cliente();
    await api.pedir(`/api/usuarios/${id}/clave`, { cuerpo: { clave: OTRA } });
    expect(await sesionDe(navegador)).toBe(401);
    expect((await iniciarSesion(navegador, "laboratorio", CLAVE)).codigo).toBe(401);
    expect((await iniciarSesion(navegador, "laboratorio", OTRA)).codigo).toBe(200);
  });

  test("la cuenta del operador no se puede tocar desde aquí", async () => {
    const { id } = (await api.pedir("/api/sesion")).cuerpo;
    for (const accion of ["desactivar", "clave"]) {
      const r = await api.pedir(`/api/usuarios/${id}/${accion}`, { cuerpo: { clave: OTRA } });
      expect(r.codigo).toBe(404);
    }
    expect(await sesionDe(api)).toBe(200);
  });
});

describe("permisos", () => {
  const rutas: [string, string, unknown?][] = [
    ["GET", "/api/usuarios"],
    ["POST", "/api/usuarios", { usuario: "nuevo", clave: CLAVE }],
    ["PATCH", "/api/usuarios/2", { nombre: "x" }],
    ["POST", "/api/usuarios/2/clave", { clave: OTRA }],
    ["POST", "/api/usuarios/2/desactivar", {}],
    ["POST", "/api/usuarios/2/reactivar", {}],
    ["GET", "/api/gateways"],
    ["PATCH", "/api/gateways/1", { nombre: "x" }],
    ["POST", "/api/gateways/1/aprobar", { huella: "00000000" }],
    ["POST", "/api/gateways/1/clave/aprobar", { huella: "00000000" }],
    ["POST", "/api/gateways/1/clave/rechazar", {}],
    ["POST", "/api/gateways/1/desactivar", {}],
    ["POST", "/api/gateways/1/reactivar", {}],
  ];

  test.each(rutas)("%s %s: 401 sin sesión y 403 para un cliente", async (metodo, ruta, cuerpo) => {
    await base.bd.gateway.create({
      data: { mac: "AA:BB:CC:DD:EE:FF", claveHash: resumen("a") },
    });
    const { id, navegador } = await cliente();
    const antes = await base.bd.usuario.findMany({ orderBy: { id: "asc" } });
    const opciones = { metodo, ...(cuerpo !== undefined && { cuerpo }) };

    expect((await api.navegador().pedir(ruta, opciones)).codigo).toBe(401);
    expect((await navegador.pedir(ruta, opciones)).codigo).toBe(403);

    expect(id).toBe(2);
    expect(await base.bd.usuario.findMany({ orderBy: { id: "asc" } })).toEqual(antes);
    expect(await base.bd.gateway.findFirst()).toMatchObject({ estado: "pendiente", nombre: null });
  });

  test.each(["text/plain", "application/x-www-form-urlencoded", "multipart/form-data"])(
    "un POST como %s se rechaza aunque lleve la cookie",
    async (tipo) => {
      const r = await api.pedir("/api/usuarios", {
        cuerpo: JSON.stringify({ usuario: "csrf", clave: CLAVE }),
        cabeceras: { "content-type": tipo },
      });
      expect(r.codigo).toBe(415);
      expect(await base.bd.usuario.count({ where: { usuario: "csrf" } })).toBe(0);
    },
  );
});

describe("cuenta del operador", () => {
  const operadores = () =>
    base.bd.usuario.findMany({ where: { rol: "operador" }, orderBy: { id: "asc" } });

  test("arrancar sin cambios conserva las sesiones", async () => {
    await asegurarOperador(base.bd, OPERADOR.usuario, OPERADOR.clave);
    expect(await sesionDe(api)).toBe(200);
    expect(await operadores()).toHaveLength(1);
  });

  test("cambiar la clave en el entorno la aplica y cierra sesiones", async () => {
    await asegurarOperador(base.bd, OPERADOR.usuario, OTRA);
    expect(await sesionDe(api)).toBe(401);
    expect((await iniciarSesion(api, OPERADOR.usuario, OTRA)).codigo).toBe(200);
  });

  test("cambiar el nombre deja sin acceso al anterior", async () => {
    await asegurarOperador(base.bd, "jefe", OTRA);
    expect(await sesionDe(api)).toBe(401);
    expect((await operadores()).map((o) => [o.usuario, o.activo])).toEqual([
      ["operador", false],
      ["jefe", true],
    ]);
  });

  test("no convierte en operador a un cliente", async () => {
    await cliente("laboratorio");
    await expect(asegurarOperador(base.bd, "laboratorio", OTRA)).rejects.toThrow(/cliente/);
  });
});
