// Comprueba el Compose completo levantado con compose.prueba.yaml: la web
// responde, el simulador publica y los datos se pueden consultar.
// Requiere `npm run build` y las variables OPERADOR_CLAVE y CLIENTE_CLAVE.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { entrar, prepararDemo } from "../simulador/dist/demo.js";
import { crearGatewaySimulado } from "../simulador/dist/gateway.js";

const urlApi = process.env.URL_API ?? "http://127.0.0.1:13000";
const urlMqtt = process.env.URL_MQTT ?? "mqtt://127.0.0.1:18883";
const { OPERADOR_CLAVE, CLIENTE_CLAVE } = process.env;
assert(OPERADOR_CLAVE && CLIENTE_CLAVE, "Faltan OPERADOR_CLAVE y CLIENTE_CLAVE");

const limite = setTimeout(() => {
  console.error("La prueba no terminó a tiempo");
  process.exit(1);
}, 90_000);

const pagina = await fetch(urlApi, { headers: { accept: "text/html" } });
assert.match(await pagina.text(), /<div id="raiz">/);
console.log("✓ la web responde");

const final = [...randomBytes(3)].map((b) => b.toString(16).padStart(2, "0").toUpperCase());
const gateway = crearGatewaySimulado({
  mac: ["02", "CA", "FE", ...final].join(":"),
  clave: randomBytes(32).toString("hex"),
  urlApi,
  urlMqtt,
});
assert.equal(await gateway.registrar(), "pendiente");
const operador = { usuario: process.env.OPERADOR_USUARIO ?? "operador", clave: OPERADOR_CLAVE };
const cliente = { usuario: "demo", clave: CLIENTE_CLAVE };
await prepararDemo({ urlApi, operador, cliente, macGateway: gateway.mac });
await gateway.conectar();
while (!gateway.nodos().length) await new Promise((listo) => setTimeout(listo, 200));
console.log("✓ el gateway se registra, se aprueba y recibe sus nodos");

const respuesta = await gateway.publicar({
  nodo: gateway.nodos()[0].mac,
  tipo: "temperatura",
  valor: 9.5,
});
assert.equal(respuesta.resultado, "guardado");
const comoCliente = await entrar(urlApi, cliente);
const { eventos } = await comoCliente("/api/eventos?alertas=1");
assert(eventos.some((e) => e.valor === 9.5));
console.log("✓ el evento se guarda y el cliente lo ve");

await gateway.detener();
clearTimeout(limite);
process.exit(0);
