import { leerConfig } from "./config.js";
import { crearBaseDeDatos } from "./db.js";
import { crearAppInterna } from "./http/interna.js";
import { crearAppPublica } from "./http/publica.js";
import { sinMensajeria } from "./mensajeria.js";

const config = leerConfig(process.env);
const bd = crearBaseDeDatos(config.urlBaseDeDatos);
await bd.$queryRaw`SELECT 1`;

const servidores = [
  crearAppPublica({ bd, mensajeria: sinMensajeria }).listen(config.puerto, alEscuchar),
  crearAppInterna({ bd, secreto: config.secretoInterno }).listen(config.puertoInterno, alEscuchar),
];

function alEscuchar(error?: Error) {
  if (error) throw error;
}

console.log(`Backend listo: web en :${config.puerto}, interno en :${config.puertoInterno}`);

for (const senal of ["SIGINT", "SIGTERM"] as const) {
  process.once(senal, async () => {
    for (const servidor of servidores) servidor.close();
    await bd.$disconnect();
    process.exit(0);
  });
}
