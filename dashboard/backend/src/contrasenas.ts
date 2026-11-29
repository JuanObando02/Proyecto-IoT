// Contraseñas de personas: scrypt con sal propia. Las claves de gateway son
// aleatorias de 32 bytes y no necesitan esto (ver claves.ts).
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const COSTO = { N: 32768, r: 8, p: 1 };
const LARGO = 64;

function derivar(clave: string, sal: Buffer, costo: typeof COSTO): Promise<Buffer> {
  return new Promise((listo, fallar) => {
    scrypt(clave, sal, LARGO, { ...costo, maxmem: 128 * 1024 * 1024 }, (error, resultado) =>
      error ? fallar(error) : listo(resultado),
    );
  });
}

/** Formato guardado: `scrypt$N$r$p$sal$resultado`, para poder subir el costo. */
export async function hashClave(clave: string): Promise<string> {
  const sal = randomBytes(16);
  const resultado = await derivar(clave, sal, COSTO);
  const { N, r, p } = COSTO;
  return ["scrypt", N, r, p, sal.toString("base64"), resultado.toString("base64")].join("$");
}

export async function verificarClave(clave: string, guardado: string): Promise<boolean> {
  const [esquema, N, r, p, sal, esperado] = guardado.split("$");
  if (esquema !== "scrypt" || !sal || !esperado) return false;
  const costo = { N: Number(N), r: Number(r), p: Number(p) };
  const resultado = await derivar(clave, Buffer.from(sal, "base64"), costo);
  const referencia = Buffer.from(esperado, "base64");
  return referencia.length === resultado.length && timingSafeEqual(referencia, resultado);
}
