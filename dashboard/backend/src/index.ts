import { leerConfig } from "./config.js";
import { crearBaseDeDatos } from "./db.js";
import { crearAppInterna } from "./http/interna.js";
import { crearAppPublica } from "./http/publica.js";
import { sinMensajeria } from "./mensajeria.js";
import { conectarPlataforma } from "./mqtt/plataforma.js";
import { asegurarOperador } from "./usuarios/operador.js";

const config = leerConfig(process.env);
const bd = crearBaseDeDatos(config.urlBaseDeDatos);
await asegurarOperador(bd, config.operador.usuario, config.operador.clave);

const plataforma = conectarPlataforma({ url: config.urlMqtt, clave: config.claveMqtt, bd });

const servidores = [
  crearAppPublica({
    bd,
    mensajeria: sinMensajeria,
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
    await plataforma.cerrar();
    await bd.$disconnect();
    process.exit(0);
  });
}
