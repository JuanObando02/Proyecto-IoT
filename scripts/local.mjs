// Levanta todo en este equipo, sin placas: PostgreSQL, broker, backend y un
// gateway simulado con datos de demostración.
//
//   npm run local            (Ctrl+C para detener)
//
// Opciones por variables de entorno:
//   SIN_DEMO=1      sin datos de prueba: el gateway espera que lo apruebes
//   INTERVALO_S=15  segundos entre lecturas
//   BASE_LOCAL=...  otra base de datos, por ejemplo para empezar de cero
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as pausa } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const RAIZ = fileURLToPath(new URL("..", import.meta.url));
process.chdir(RAIZ);

const BASE = process.env.BASE_LOCAL || "postgresql://iot:iot-local@127.0.0.1:55432/iot";
const ARCHIVO = ".local.json";

/** Claves propias de este equipo; se generan la primera vez y no se suben. */
function claves() {
  try {
    return JSON.parse(readFileSync(ARCHIVO, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const azar = (bytes) => randomBytes(bytes).toString("hex");
  const nuevas = {
    interno: azar(24),
    sesion: azar(32),
    plataforma: azar(24),
    operador: azar(8),
    cliente: azar(8),
  };
  writeFileSync(ARCHIVO, JSON.stringify(nuevas, null, 2) + "\n", { mode: 0o600 });
  return nuevas;
}

const npm = (...argumentos) =>
  execFileSync("npm", argumentos, { stdio: "inherit", shell: process.platform === "win32" });

const secretos = claves();
const entorno = {
  ...process.env,
  DATABASE_URL: BASE,
  INTERNO_SECRETO: secretos.interno,
  SESION_SECRETO: secretos.sesion,
  MQTT_PLATAFORMA_CLAVE: secretos.plataforma,
  OPERADOR_USUARIO: "operador",
  OPERADOR_CLAVE: secretos.operador,
  CLIENTE_CLAVE: secretos.cliente,
  BACKEND_URL: "http://127.0.0.1:3001",
  MQTT_URL: "mqtt://127.0.0.1:1884",
};

npm("run", "bd:local");
npm("run", "build");
execFileSync("npm", ["run", "migrar", "-w", "@iot/backend"], {
  stdio: "inherit",
  env: entorno,
  shell: process.platform === "win32",
});

const procesos = [];
let terminando = false;

function terminar(codigo) {
  if (terminando) return;
  terminando = true;
  for (const proceso of procesos) proceso.kill();
  process.exit(codigo);
}

function arrancar(nombre, argumentos) {
  const proceso = spawn(process.execPath, argumentos, {
    env: entorno,
    stdio: ["ignore", "pipe", "pipe"],
  });
  for (const salida of [proceso.stdout, proceso.stderr]) {
    let pendiente = "";
    salida.on("data", (datos) => {
      const lineas = (pendiente + datos).split("\n");
      pendiente = lineas.pop();
      for (const linea of lineas) console.log(`[${nombre}] ${linea}`);
    });
  }
  proceso.on("exit", (codigo) => {
    if (!terminando) console.error(`[${nombre}] se detuvo (código ${codigo})`);
    terminar(1);
  });
  procesos.push(proceso);
}

for (const senal of ["SIGINT", "SIGTERM"]) process.on(senal, () => terminar(0));

arrancar("broker", ["broker/dist/index.js"]);
arrancar("backend", ["dashboard/backend/dist/index.js"]);

for (let intento = 0; ; intento++) {
  const salud = await fetch("http://127.0.0.1:3000/api/salud").catch(() => null);
  if (salud?.ok) break;
  if (intento > 60) {
    console.error("El backend no respondió a tiempo");
    terminar(1);
  }
  await pausa(500);
}

arrancar("simulador", [
  "simulador/dist/index.js",
  ...(process.env.SIN_DEMO ? [] : ["--demo"]),
  "--alertas",
  "--intervalo",
  process.env.INTERVALO_S ?? "15",
]);

await pausa(3000);
console.log(`
------------------------------------------------------------
 Web:        http://127.0.0.1:3000
 Operador:   operador  /  ${secretos.operador}
${process.env.SIN_DEMO ? " Sin datos de prueba: aprueba el gateway en la web." : ` Cliente:    demo      /  ${secretos.cliente}`}
 Ctrl+C detiene todo.
------------------------------------------------------------
`);
