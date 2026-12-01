/** Dos clientes con un monitoreo abierto cada uno, para las pruebas de consulta. */
import { esAlerta, prefijoId, type TipoEvento } from "@iot/compartido";
import type { BaseDeDatos } from "../src/db.js";
import { entrarComoOperador, iniciarSesion, type levantar } from "./servidor.js";

const CLAVE = "clave-del-cliente";
export const MAC_GATEWAY = "AA:BB:CC:00:00:01";

export const vaciar = (bd: BaseDeDatos) =>
  bd.$executeRawUnsafe(
    "TRUNCATE mensajes_rechazados, eventos, sesiones, pedidos, usuarios, nodos, neveras, gateways, ajustes RESTART IDENTITY CASCADE",
  );

type Api = Awaited<ReturnType<typeof levantar>>;

/** `inicio`: desde cuándo están abiertos los monitoreos. */
export async function crearEscenario(bd: BaseDeDatos, api: Api, inicio: Date) {
  await entrarComoOperador(bd, api);
  const gateway = await bd.gateway.create({
    data: { mac: MAC_GATEWAY, claveHash: "h", estado: "aprobado" },
  });

  async function crearEnvio(i: number) {
    const mac = `AA:BB:CC:00:00:1${i}`;
    const usuario = `lab${i}`;
    const cliente = await api.pedir("/api/usuarios", { cuerpo: { usuario, clave: CLAVE } });
    const clienteId = cliente.cuerpo.id as number;
    const nodo = await bd.nodo.create({ data: { mac, codigo: `N${i}`, gatewayId: gateway.id } });
    const nevera = await bd.nevera.create({ data: { codigo: `NV-${i}`, etiqueta: `Nevera ${i}` } });
    const pedido = await bd.pedido.create({
      data: { codigo: `PED-${i}`, clienteId, origen: "Cali", destino: "Pasto" },
    });
    const sesion = await bd.sesion.create({
      data: { pedidoId: pedido.id, neveraId: nevera.id, nodoId: nodo.id, inicio },
    });
    const navegador = api.navegador();
    await iniciarSesion(navegador, usuario, CLAVE);
    return { mac, clienteId, nodo, nevera, pedido, sesion, navegador };
  }

  const uno = await crearEnvio(1);
  const dos = await crearEnvio(2);

  let secuencia = 0;
  /** Guarda un evento de un envío; `suelto` lo deja sin monitoreo. */
  function evento(
    envio: typeof uno,
    medidoEn: Date,
    { tipo = "temperatura" as TipoEvento, valor = 5, suelto = false } = {},
  ) {
    secuencia += 1;
    return bd.evento.create({
      data: {
        id: `${prefijoId(envio.mac)}00000001-${secuencia.toString(16).padStart(8, "0")}`,
        nodoId: envio.nodo.id,
        gatewayId: gateway.id,
        sesionId: suelto ? null : envio.sesion.id,
        tipo,
        valor,
        medidoEn,
        calidadReloj: "sincronizado",
        alerta: esAlerta(tipo, valor),
      },
    });
  }

  return { gateway, uno, dos, evento };
}
