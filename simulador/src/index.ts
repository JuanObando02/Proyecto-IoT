// Simulador de gateway por línea de comandos. Uso: README.md de esta carpeta.
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { setTimeout as pausa } from "node:timers/promises";
import { parseArgs } from "node:util";
import { esMac } from "@iot/compartido";
import { prepararDemo } from "./demo.js";
import { crearGatewaySimulado } from "./gateway.js";
import { crearSensores } from "./sensores.js";

const { values: opciones } = parseArgs({
  options: {
    api: { type: "string", default: "http://127.0.0.1:3000" },
    mqtt: { type: "string", default: "mqtt://127.0.0.1:1883" },
    /** Segundos entre lecturas; el nodo real usa 120. */
    intervalo: { type: "string", default: "120" },
    alertas: { type: "boolean", default: false },
    demo: { type: "boolean", default: false },
    /** Dónde se guarda la identidad entre ejecuciones. */
    identidad: { type: "string", default: ".simulador.json" },
  },
});

const intervaloS = Number(opciones.intervalo);
if (!(intervaloS >= 1)) throw new Error("--intervalo debe ser un número de segundos, mínimo 1");

/** La MAC y la clave se conservan, como en la memoria de una placa. */
function identidad(archivo: string): { mac: string; clave: string } {
  try {
    const guardada = JSON.parse(readFileSync(archivo, "utf8"));
    if (esMac(guardada.mac) && typeof guardada.clave === "string") return guardada;
    throw new Error(`${archivo} no contiene una identidad válida`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  // El primer byte «02» marca una dirección asignada localmente.
  const resto = [...randomBytes(5)].map((b) => b.toString(16).padStart(2, "0").toUpperCase());
  const nueva = { mac: ["02", ...resto].join(":"), clave: randomBytes(32).toString("hex") };
  writeFileSync(archivo, JSON.stringify(nueva, null, 2) + "\n", { mode: 0o600 });
  return nueva;
}

const registrar = (mensaje: string) =>
  console.log(`${new Date().toLocaleTimeString("es-CO")}  ${mensaje}`);

const gateway = crearGatewaySimulado({
  ...identidad(opciones.identidad),
  urlApi: opciones.api,
  urlMqtt: opciones.mqtt,
  registrar,
});
registrar(`Gateway ${gateway.mac}, huella ${gateway.huella}`);

/** Se registra y espera la aprobación, como la placa. */
async function esperarAprobacion() {
  let anterior = "";
  for (;;) {
    try {
      const estado = await gateway.registrar();
      if (estado === "aprobado") return;
      if (estado !== anterior) registrar(`Registro: ${estado}. Apruébalo en la web.`);
      anterior = estado;
      if (opciones.demo && estado === "pendiente") return;
    } catch (error) {
      registrar(`No se pudo registrar: ${(error as Error).message}`);
    }
    await pausa(5000);
  }
}

await esperarAprobacion();

if (opciones.demo) {
  const { OPERADOR_CLAVE, OPERADOR_USUARIO = "operador", CLIENTE_CLAVE } = process.env;
  if (!OPERADOR_CLAVE || !CLIENTE_CLAVE) {
    throw new Error("--demo necesita las variables OPERADOR_CLAVE y CLIENTE_CLAVE");
  }
  await prepararDemo({
    urlApi: opciones.api,
    operador: { usuario: OPERADOR_USUARIO, clave: OPERADOR_CLAVE },
    cliente: { usuario: "demo", clave: CLIENTE_CLAVE },
    macGateway: gateway.mac,
  });
  registrar("Datos de demostración listos (cliente «demo»)");
}

for (const senal of ["SIGINT", "SIGTERM"] as const) {
  process.once(senal, () => {
    gateway.detener().finally(() => process.exit(0));
  });
}

await gateway.conectar();
const leer = crearSensores({ conAlertas: opciones.alertas });

for (;;) {
  // Si no hay respuestas, la cola no crece sin límite.
  if (gateway.pendientes() < 100) {
    for (const nodo of gateway.nodos()) {
      for (const medida of leer(nodo.mac)) {
        void gateway.publicar(medida).then((r) => {
          const detalle = r.resultado === "guardado" ? "guardado" : `rechazado (${r.motivo})`;
          registrar(`${nodo.codigo}: ${medida.tipo} ${medida.valor} → ${detalle}`);
        });
      }
    }
  }
  // Al arrancar, la configuración tarda un instante en llegar.
  await pausa(gateway.nodos().length ? intervaloS * 1000 : 1000);
}
