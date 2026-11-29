import type { AddressInfo } from "node:net";
import type { Express } from "express";

/** Levanta una app en un puerto libre y permite pedirle cosas. */
export async function levantar(app: Express) {
  const servidor = await new Promise<ReturnType<Express["listen"]>>((listo) => {
    const nuevo = app.listen(0, "127.0.0.1", () => listo(nuevo));
  });
  const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  return {
    url,
    async pedir(
      ruta: string,
      opciones: { metodo?: string; cuerpo?: unknown; cabeceras?: Record<string, string> } = {},
    ) {
      const { cuerpo, cabeceras = {} } = opciones;
      const respuesta = await fetch(url + ruta, {
        method: opciones.metodo ?? (cuerpo === undefined ? "GET" : "POST"),
        headers: { "content-type": "application/json", ...cabeceras },
        ...(cuerpo !== undefined && {
          body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo),
        }),
      });
      const texto = await respuesta.text();
      return { codigo: respuesta.status, cuerpo: texto ? JSON.parse(texto) : undefined };
    },
    cerrar() {
      servidor.closeAllConnections();
      return new Promise<void>((listo) => servidor.close(() => listo()));
    },
  };
}
