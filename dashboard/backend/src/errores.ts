import { Prisma } from "./generado/prisma/client.js";

/** Error cuyo mensaje se puede mostrar a quien hizo la petición. */
export class ErrorHttp extends Error {
  constructor(
    readonly estado: number,
    mensaje: string,
  ) {
    super(mensaje);
  }
}

/** Convierte la violación de un valor único en un 409 con ese mensaje. */
export async function sinDuplicar<T>(operacion: Promise<T>, mensaje: string): Promise<T> {
  try {
    return await operacion;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ErrorHttp(409, mensaje);
    }
    throw error;
  }
}
