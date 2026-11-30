import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import pg from "pg";
import { crearBaseDeDatos } from "../src/db.js";

const ejecutar = promisify(execFile);
const CLI = createRequire(import.meta.url).resolve("prisma/build/index.js");
const BACKEND = fileURLToPath(new URL("..", import.meta.url));

/** Servidor donde las pruebas crean sus bases (`npm run bd:local`). */
const SERVIDOR =
  process.env.DATABASE_URL_PRUEBAS ?? "postgresql://iot:iot-local@127.0.0.1:55432/iot";

export function prisma(url: string, ...argumentos: string[]) {
  return ejecutar(process.execPath, [CLI, ...argumentos], {
    cwd: BACKEND,
    env: { ...process.env, DATABASE_URL: url },
  });
}

async function administrar(sql: string) {
  const cliente = new pg.Client({ connectionString: SERVIDOR, connectionTimeoutMillis: 5000 });
  try {
    await cliente.connect();
  } catch (error) {
    throw new Error("No hay PostgreSQL para las pruebas. Ejecuta `npm run bd:local`.", {
      cause: error,
    });
  }
  try {
    await cliente.query(sql);
  } finally {
    await cliente.end();
  }
}

/** Base vacía y propia, con las migraciones aplicadas desde cero. */
export async function crearBaseDePrueba() {
  const nombre = `iot_prueba_${randomBytes(6).toString("hex")}`;
  await administrar(`CREATE DATABASE ${nombre}`);
  const destino = new URL(SERVIDOR);
  destino.pathname = `/${nombre}`;
  const url = destino.toString();
  await prisma(url, "migrate", "deploy");
  const bd = crearBaseDeDatos(url);
  return {
    bd,
    url,
    async destruir() {
      await bd.$disconnect();
      await administrar(`DROP DATABASE ${nombre} WITH (FORCE)`);
    },
  };
}
