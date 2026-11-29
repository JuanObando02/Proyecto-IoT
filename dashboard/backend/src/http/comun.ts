import type { ErrorRequestHandler, RequestHandler } from "express";
import { z } from "zod";
import { ErrorHttp } from "../errores.js";

/** Valida datos de entrada; si fallan, responde 400 indicando el campo. */
export function validar<T extends z.ZodType>(esquema: T, datos: unknown): z.output<T> {
  const leido = esquema.safeParse(datos ?? {});
  if (leido.success) return leido.data;
  const campos = [...new Set(leido.error.issues.map((i) => i.path.join(".") || "cuerpo"))];
  throw new ErrorHttp(400, `Datos no válidos: ${campos.join(", ")}`);
}

export const manejarErrores: ErrorRequestHandler = (error, _peticion, respuesta, siguiente) => {
  if (respuesta.headersSent) return siguiente(error);
  if (error instanceof ErrorHttp) {
    return void respuesta.status(error.estado).json({ error: error.message });
  }
  // Errores del lector de cuerpos de Express (JSON mal formado o demasiado grande).
  const estado = (error as { status?: number }).status;
  if (estado && estado >= 400 && estado < 500) {
    return void respuesta.status(estado).json({ error: "Petición no válida" });
  }
  console.error(error);
  respuesta.status(500).json({ error: "Error interno" });
};

const esquemaId = z.coerce.number().int().positive().max(2_147_483_647);

export const validarId = (texto: unknown) => validar(esquemaId, texto);

/**
 * Protección contra CSRF. Un formulario de otro sitio (incluso de otro
 * subdominio) puede enviar un POST con la cookie, pero no con este tipo de
 * contenido sin una consulta previa CORS, que aquí nunca se autoriza. PATCH y
 * DELETE ya exigen esa consulta.
 */
export const exigirJson: RequestHandler = (peticion, _respuesta, siguiente) => {
  const tipo = peticion.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (peticion.method === "POST" && tipo !== "application/json") {
    throw new ErrorHttp(415, "Se requiere contenido application/json");
  }
  siguiente();
};
