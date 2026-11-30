import { crearVerificador } from "./backend.js";
import { iniciarBroker } from "./broker.js";
import { leerConfig } from "./config.js";

const config = leerConfig(process.env);
const broker = await iniciarBroker({ config, verificarGateway: crearVerificador(config) });

console.log(
  `Broker listo: dispositivos en :${broker.puertoDispositivos}, ` +
    `plataforma en :${broker.puertoPlataforma}`,
);

for (const senal of ["SIGINT", "SIGTERM"] as const) {
  process.once(senal, () => {
    broker.cerrar().then(() => process.exit(0));
  });
}
