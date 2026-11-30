// Comprobaciones de seguridad de un servidor ya desplegado, desde fuera. No
// necesita contraseñas ni crea datos.
//
//   npm ci
//   node deploy/seguridad.mjs --mqtt <dominio-mqtt> --web <dominio-web>
//
// Sin --web comprueba solo el broker. Con la variable MQTT_MONITOR_CLAVE prueba
// además que ese usuario no pueda publicar.
import { randomBytes } from "node:crypto";
import net from "node:net";
import tls from "node:tls";
import { parseArgs } from "node:util";
import mqtt from "mqtt";

const { values } = parseArgs({
  options: { mqtt: { type: "string" }, web: { type: "string" } },
});
if (!values.mqtt) {
  console.error("Uso: node deploy/seguridad.mjs --mqtt <dominio> [--web <dominio>]");
  process.exit(2);
}

const ESPERA_MS = 8000;
let fallos = 0;

async function comprobar(nombre, prueba) {
  try {
    const detalle = await prueba();
    console.log(`✓ ${nombre}${detalle ? ` — ${detalle}` : ""}`);
  } catch (error) {
    fallos += 1;
    console.log(`✗ ${nombre} — ${error.message}`);
  }
}

function exigir(condicion, mensaje) {
  if (!condicion) throw new Error(mensaje);
}

const abierto = (host, puerto) =>
  new Promise((listo) => {
    const conexion = net.connect({ host, port: puerto });
    const terminar = (resultado) => {
      conexion.destroy();
      listo(resultado);
    };
    conexion.setTimeout(5000, () => terminar(false));
    conexion.once("connect", () => terminar(true));
    conexion.once("error", () => terminar(false));
  });

/** Intenta conectar por MQTT y cuenta qué respondió el broker. */
function intentar(opciones, direccion = `mqtts://${values.mqtt}:8883`) {
  return new Promise((listo) => {
    const cliente = mqtt.connect(direccion, {
      reconnectPeriod: 0,
      connectTimeout: ESPERA_MS,
      ...opciones,
    });
    const terminar = (resultado) => {
      clearTimeout(reloj);
      listo({ ...resultado, cliente });
      if (!resultado.conectado) cliente.end(true);
    };
    const reloj = setTimeout(() => terminar({ conectado: false }), ESPERA_MS);
    cliente.once("connect", () => terminar({ conectado: true }));
    cliente.once("error", (error) => terminar({ conectado: false, codigo: error.code }));
    cliente.once("close", () => terminar({ conectado: false }));
  });
}

console.log(`\nBroker: ${values.mqtt}:8883`);

await comprobar("TLS con certificado válido para el dominio", () => {
  return new Promise((listo, fallar) => {
    const conexion = tls.connect({ host: values.mqtt, port: 8883, servername: values.mqtt }, () => {
      const certificado = conexion.getPeerCertificate();
      const version = conexion.getProtocol();
      conexion.end();
      if (version !== "TLSv1.2" && version !== "TLSv1.3") {
        return fallar(new Error(`versión antigua: ${version}`));
      }
      listo(`${version}, emitido por ${certificado.issuer.O}, vence ${certificado.valid_to}`);
    });
    conexion.setTimeout(ESPERA_MS, () => conexion.destroy(new Error("sin respuesta")));
    conexion.once("error", fallar);
  });
});

await comprobar("sin TLS no se puede hablar MQTT en el 8883", async () => {
  const { conectado } = await intentar(
    { username: "x", password: "x" },
    `mqtt://${values.mqtt}:8883`,
  );
  exigir(!conectado, "aceptó una conexión sin cifrar");
});

await comprobar("una conexión sin usuario se rechaza", async () => {
  const { conectado, codigo, cliente } = await intentar({});
  if (conectado) cliente.end(true);
  exigir(!conectado, "aceptó una conexión anónima");
  return codigo ? `CONNACK ${codigo}` : "cerrada";
});

await comprobar("un gateway desconocido o con clave falsa se rechaza", async () => {
  const mac = "02:00:5E:00:00:01";
  const { conectado, codigo, cliente } = await intentar({
    clientId: mac,
    username: mac,
    password: randomBytes(32).toString("hex"),
  });
  if (conectado) cliente.end(true);
  exigir(!conectado, "aceptó una clave inventada");
  exigir(codigo === 5 || codigo === 3, `respuesta inesperada: ${codigo ?? "cerrada"}`);
  return codigo === 5 ? "CONNACK 5, no autorizado" : "CONNACK 3: el broker no alcanza al backend";
});

await comprobar("nadie entra como «plataforma» desde internet", async () => {
  const { conectado, cliente } = await intentar({
    clientId: "plataforma",
    username: "plataforma",
    password: randomBytes(24).toString("hex"),
  });
  if (conectado) cliente.end(true);
  exigir(!conectado, "la entrada pública admitió a la plataforma");
});

if (process.env.MQTT_MONITOR_CLAVE) {
  await comprobar("el monitor puede mirar pero no publicar", async () => {
    const { conectado, cliente } = await intentar({
      clientId: `revision-${randomBytes(4).toString("hex")}`,
      username: "monitor",
      password: process.env.MQTT_MONITOR_CLAVE,
    });
    exigir(conectado, "no pudo conectar: revisar la clave");
    const cortado = new Promise((listo) => {
      cliente.once("close", () => listo(true));
      setTimeout(() => listo(false), ESPERA_MS);
    });
    cliente.publish("iot/v1/gateways/02:00:5E:00:00:01/config", "", { qos: 1 });
    const resultado = await cortado;
    cliente.end(true);
    exigir(resultado, "publicó sin que lo desconectaran");
    return "se le desconectó al intentarlo";
  });
}

for (const host of [...new Set([values.mqtt, values.web].filter(Boolean))]) {
  await comprobar(`puertos internos cerrados en ${host}`, async () => {
    const puertos = [1883, 1884, 3000, 3001, 5432];
    const abiertos = [];
    for (const puerto of puertos) if (await abierto(host, puerto)) abiertos.push(puerto);
    exigir(
      !abiertos.length,
      `responden: ${abiertos.join(", ")} (ver si los publica otro servicio)`,
    );
    return puertos.join(", ");
  });
}

if (values.web) {
  const web = `https://${values.web}`;
  const pedir = (ruta, opciones = {}) =>
    fetch(web + ruta, { redirect: "manual", signal: AbortSignal.timeout(ESPERA_MS), ...opciones });
  const json = (cuerpo) => ({
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(cuerpo),
  });

  console.log(`\nWeb: ${web}`);
  await comprobar("responde por HTTPS con certificado válido", async () => {
    const r = await pedir("/api/salud");
    exigir(r.status === 200, `salud respondió ${r.status}`);
  });
  await comprobar("HTTP redirige a HTTPS", async () => {
    const r = await fetch(`http://${values.web}/`, {
      redirect: "manual",
      signal: AbortSignal.timeout(ESPERA_MS),
    });
    exigir(
      r.status >= 300 && r.status < 400 && r.headers.get("location")?.startsWith("https://"),
      `respondió ${r.status}`,
    );
  });
  await comprobar("cabeceras de seguridad", async () => {
    const { headers } = await pedir("/", { headers: { accept: "text/html" } });
    for (const cabecera of [
      "content-security-policy",
      "strict-transport-security",
      "x-frame-options",
      "x-content-type-options",
    ]) {
      exigir(headers.get(cabecera), `falta ${cabecera}`);
    }
  });
  await comprobar("los datos exigen sesión", async () => {
    for (const ruta of [
      "resumen",
      "eventos",
      "eventos/csv",
      "en-vivo",
      "gateways",
      "usuarios",
      "rechazados",
    ]) {
      const r = await pedir(`/api/${ruta}`);
      exigir(r.status === 401, `/api/${ruta} respondió ${r.status}`);
    }
  });
  await comprobar("la autenticación interna no está publicada", async () => {
    const r = await pedir("/interno/mqtt/auth", json({}));
    exigir(r.status === 404 || r.status === 415, `respondió ${r.status}`);
  });
  await comprobar("una contraseña falsa no entra", async () => {
    const r = await pedir("/api/sesion", json({ usuario: "operador", clave: "no-es-la-clave" }));
    exigir(r.status === 401, `respondió ${r.status}`);
    exigir(!r.headers.get("set-cookie"), "entregó una cookie");
  });
  await comprobar("un formulario de otro sitio no puede enviar (CSRF)", async () => {
    const r = await pedir("/api/sesion", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "usuario=a&clave=b",
    });
    exigir(r.status === 415, `respondió ${r.status}`);
  });
  await comprobar("un registro mal formado no crea nada", async () => {
    const r = await pedir("/api/gateways/registro", json({ mac: "x" }));
    exigir(r.status === 400, `respondió ${r.status}`);
  });
}

console.log(fallos ? `\n${fallos} comprobaciones fallaron` : "\nTodo correcto");
process.exit(fallos ? 1 : 0);
