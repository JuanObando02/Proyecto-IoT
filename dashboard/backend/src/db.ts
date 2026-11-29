import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generado/prisma/client.js";

export type BaseDeDatos = PrismaClient;

export function crearBaseDeDatos(url: string): BaseDeDatos {
  // Sin límite de espera, una base inalcanzable dejaría peticiones colgadas.
  const adapter = new PrismaPg({ connectionString: url, connectionTimeoutMillis: 5000 });
  return new PrismaClient({ adapter });
}
