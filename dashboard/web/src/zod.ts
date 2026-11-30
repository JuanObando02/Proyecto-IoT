// Zod intenta generar código para ir más rápido, algo que la política de
// contenido del servidor prohíbe. Debe importarse antes que cualquier esquema.
import { config } from "zod";

config({ jitless: true });
