/** Entrega la web ya compilada. */
import express, { Router } from "express";

/** Todo sale del propio servidor: nada de terceros, ni marcos ajenos. */
const CABECERAS = {
  "content-security-policy":
    "default-src 'self'; img-src 'self' data:; base-uri 'none'; " +
    "form-action 'self'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "same-origin",
};

export const cabecerasDeSeguridad = ({ soloHttps }: { soloHttps: boolean }) =>
  Router().use((_peticion, respuesta, siguiente) => {
    respuesta.set(CABECERAS);
    if (soloHttps) respuesta.set("strict-transport-security", "max-age=31536000");
    siguiente();
  });

export function servirWeb(directorio: string) {
  const rutas = Router();
  rutas.use(
    express.static(directorio, {
      index: false,
      setHeaders(respuesta, ruta) {
        // Los archivos de `assets` llevan un resumen en el nombre: no cambian.
        const fijo = /[\\/]assets[\\/]/.test(ruta);
        respuesta.setHeader(
          "cache-control",
          fijo ? "public, max-age=31536000, immutable" : "no-cache",
        );
      },
    }),
  );
  // Las direcciones de la web las resuelve el navegador: todas reciben la página.
  rutas.use((peticion, respuesta, siguiente) => {
    const esPagina =
      (peticion.method === "GET" || peticion.method === "HEAD") &&
      !/^\/(api|assets)(\/|$)/i.test(peticion.path) &&
      peticion.accepts(["json", "html"]) === "html";
    if (!esPagina) return siguiente();
    respuesta.sendFile("index.html", {
      root: directorio,
      headers: { "cache-control": "no-cache" },
      cacheControl: false,
    });
  });
  return rutas;
}
