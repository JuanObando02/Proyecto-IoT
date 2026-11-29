import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generado/prisma/client.js";

export type BaseDeDatos = PrismaClient;

export function crearBaseDeDatos(url: string): BaseDeDatos {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
}
