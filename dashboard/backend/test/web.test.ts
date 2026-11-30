import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { BaseDeDatos } from "../src/db.js";
import { crearAppPublica } from "../src/http/publica.js";
import { sinMensajeria } from "../src/mensajeria.js";
import { levantar, SESION } from "./servidor.js";

const PAGINA = "<!doctype html><title>web</title>";
let carpeta: string;
let api: Awaited<ReturnType<typeof levantar>>;

beforeAll(async () => {
  carpeta = await mkdtemp(join(tmpdir(), "web-"));
  await mkdir(join(carpeta, "dist", "assets"), { recursive: true });
  await writeFile(join(carpeta, "dist", "index.html"), PAGINA);
  await writeFile(join(carpeta, "dist", "assets", "index-abc.js"), "export {};");
  await writeFile(join(carpeta, "secreto.txt"), "no se entrega");
  api = await levantar(
    crearAppPublica({
      // Servir la web no consulta la base.
      bd: {} as BaseDeDatos,
      mensajeria: sinMensajeria,
      sesion: SESION,
      web: join(carpeta, "dist"),
      registrar: () => {},
    }),
  );
});
afterAll(async () => {
  await api?.cerrar();
  await rm(carpeta, { recursive: true, force: true });
});

const pedir = (ruta: string, opciones: RequestInit = {}) =>
  fetch(api.url + ruta, { headers: { accept: "text/html,*/*" }, ...opciones });

describe("web compilada", () => {
  test.each(["/", "/alertas", "/gateways?x=1", "/index.html"])(
    "%s entrega la página",
    async (ruta) => {
      const r = await pedir(ruta);
      expect(r.status).toBe(200);
      expect(await r.text()).toBe(PAGINA);
      expect(r.headers.get("cache-control")).toBe("no-cache");
    },
  );

  test("los archivos con resumen en el nombre se guardan en caché", async () => {
    const r = await pedir("/assets/index-abc.js");
    expect(r.headers.get("content-type")).toContain("javascript");
    expect(r.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  });

  test.each(["/assets/no-existe.js", "/api/no-existe", "/API/no-existe"])(
    "%s no devuelve la página",
    async (ruta) => {
      const r = await pedir(ruta);
      expect(r.status).not.toBe(200);
      expect(await r.text()).not.toBe(PAGINA);
    },
  );

  test("quien pide datos, y no una página, recibe 404", async () => {
    const r = await pedir("/alertas", { headers: { accept: "application/json" } });
    expect(r.status).toBe(404);
  });

  test("un POST fuera de la API no devuelve la página", async () => {
    expect((await pedir("/alertas", { method: "POST" })).status).toBe(404);
  });

  test.each(["/..%2fsecreto.txt", "/assets/..%2f..%2fsecreto.txt", "/%2e%2e/secreto.txt"])(
    "no se sale de la carpeta con %s",
    async (ruta) => {
      expect(await (await pedir(ruta)).text()).not.toContain("no se entrega");
    },
  );

  test("lleva las cabeceras de seguridad, sin HSTS fuera de producción", async () => {
    for (const ruta of ["/", "/assets/index-abc.js", "/api/no-existe"]) {
      const { headers } = await pedir(ruta);
      expect(headers.get("content-security-policy")).toContain("default-src 'self'");
      expect(headers.get("x-frame-options")).toBe("DENY");
      expect(headers.get("x-content-type-options")).toBe("nosniff");
      expect(headers.get("strict-transport-security")).toBeNull();
    }
  });

  test("en producción exige HTTPS", async () => {
    const segura = await levantar(
      crearAppPublica({
        bd: {} as BaseDeDatos,
        mensajeria: sinMensajeria,
        sesion: { ...SESION, segura: true },
        registrar: () => {},
      }),
    );
    const r = await fetch(`${segura.url}/api/no-existe`);
    expect(r.headers.get("strict-transport-security")).toBe("max-age=31536000");
    await segura.cerrar();
  });
});
