import { existsSync } from "node:fs";
import { join } from "node:path";
import { leerConfig } from "./config.js";
import { crearAvisosPorCorreo } from "./correo/avisos.js";
import { enviarConResend } from "./correo/resend.js";
import { crearBaseDeDatos } from "./db.js";
import { crearNovedades } from "./envivo/novedades.js";
import { crearAppInterna } from "./http/interna.js";
import { crearAppPublica } from "./http/publica.js";
import { conectarPlataforma } from "./mqtt/plataforma.js";
import { asegurarOperador } from "./usuarios/operador.js";

const config = leerConfig(process.env);
const bd = crearBaseDeDatos(config.urlBaseDeDatos);
await asegurarOperador(bd, config.operador.usuario, config.operador.clave);

const novedades = crearNovedades(bd);
const correo =
  config.correo &&
  crearAvisosPorCorreo({
    bd,
    enviar: enviarConResend(config.correo),
    nombreApp: config.nombreApp,
    urlWeb: config.urlWeb,
  });
console.log(correo ? "Avisos por correo activados" : "Avisos por correo desactivados");

const plataforma = conectarPlataforma({
  url: config.urlMqtt,
  clave: config.claveMqtt,
  bd,
  novedades,
  correo,
});

const hayWeb = existsSync(join(config.directorioWeb, "index.html"));
if (!hayWeb) console.log(`Sin web compilada en ${config.directorioWeb}: solo se sirve la API`);

const servidores = [
  crearAppPublica({
    bd,
    mensajeria: plataforma.mensajeria,
    novedades,
    web: hayWeb ? config.directorioWeb : undefined,
    sesion: { secreto: config.secretoSesion, segura: config.cookieSegura },
  }).listen(config.puerto, alEscuchar),
  crearAppInterna({ bd, secreto: config.secretoInterno }).listen(config.puertoInterno, alEscuchar),
];

function alEscuchar(error?: Error) {
  if (error) throw error;
}

console.log(`Backend listo: web en :${config.puerto}, interno en :${config.puertoInterno}`);

for (const senal of ["SIGINT", "SIGTERM"] as const) {
  process.once(senal, async () => {
    for (const servidor of servidores) servidor.close();
    novedades.cerrar();
    await plataforma.cerrar();
    await bd.$disconnect();
    process.exit(0);
  });
}
