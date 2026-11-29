import type { AddressInfo } from "node:net";
import type { Express } from "express";
import type { BaseDeDatos } from "../src/db.js";
import { asegurarOperador } from "../src/usuarios/operador.js";

export const SESION = { secreto: "s".repeat(32), segura: false };
export const OPERADOR = { usuario: "operador", clave: "clave-del-operador" };

export interface Peticion {
  metodo?: string;
  cuerpo?: unknown;
  cabeceras?: Record<string, string>;
}

/** Como un navegador: recuerda las cookies entre peticiones. */
function crearNavegador(url: string) {
  const cookies = new Map<string, string>();
  return {
    cookies,
    async pedir(ruta: string, opciones: Peticion = {}) {
      const { cuerpo, cabeceras = {} } = opciones;
      const guardadas = [...cookies].map(([n, v]) => `${n}=${v}`).join("; ");
      const respuesta = await fetch(url + ruta, {
        method: opciones.metodo ?? (cuerpo === undefined ? "GET" : "POST"),
        headers: {
          "content-type": "application/json",
          ...(guardadas && { cookie: guardadas }),
          ...cabeceras,
        },
        ...(cuerpo !== undefined && {
          body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo),
        }),
      });
      const recibidas = respuesta.headers.getSetCookie();
      for (const linea of recibidas) {
        const [par = ""] = linea.split(";");
        // El valor puede contener «=»: solo separa el primero.
        const corte = par.indexOf("=");
        const nombre = par.slice(0, corte);
        const valor = par.slice(corte + 1);
        if (valor) cookies.set(nombre, valor);
        else cookies.delete(nombre);
      }
      const texto = await respuesta.text();
      return {
        codigo: respuesta.status,
        cuerpo: texto ? JSON.parse(texto) : undefined,
        ...(recibidas.length > 0 && { galletas: recibidas }),
      };
    },
  };
}

/** Levanta una app en un puerto libre y permite pedirle cosas. */
export async function levantar(app: Express) {
  const servidor = await new Promise<ReturnType<Express["listen"]>>((listo) => {
    const nuevo = app.listen(0, "127.0.0.1", () => listo(nuevo));
  });
  const url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  const principal = crearNavegador(url);
  return {
    url,
    pedir: principal.pedir,
    cookies: principal.cookies,
    /** Otro navegador, con sus propias cookies. */
    navegador: () => crearNavegador(url),
    cerrar() {
      servidor.closeAllConnections();
      return new Promise<void>((listo) => servidor.close(() => listo()));
    },
  };
}

type Navegador = ReturnType<typeof crearNavegador>;

export const iniciarSesion = (
  navegador: Pick<Navegador, "pedir">,
  usuario: string,
  clave: string,
) => navegador.pedir("/api/sesion", { cuerpo: { usuario, clave } });

/** Crea la cuenta del operador y abre su sesión en ese navegador. */
export async function entrarComoOperador(bd: BaseDeDatos, navegador: Pick<Navegador, "pedir">) {
  await asegurarOperador(bd, OPERADOR.usuario, OPERADOR.clave);
  const { codigo } = await iniciarSesion(navegador, OPERADOR.usuario, OPERADOR.clave);
  if (codigo !== 200) throw new Error(`No se pudo entrar como operador: ${codigo}`);
}
