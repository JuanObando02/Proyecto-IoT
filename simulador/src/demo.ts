/**
 * Prepara datos de demostración con la API del operador: aprueba el gateway y
 * crea nodos, neveras, un cliente, sus pedidos y sus monitoreos. Se puede
 * repetir: lo que ya existe se reutiliza.
 */
import type {
  VistaCliente,
  VistaGateway,
  VistaMonitoreo,
  VistaNevera,
  VistaNodo,
  VistaPedido,
} from "@iot/compartido";

export interface OpcionesDemo {
  urlApi: string;
  operador: { usuario: string; clave: string };
  cliente: { usuario: string; clave: string };
  /** El gateway ya debe haberse registrado. */
  macGateway: string;
  cantidad?: number;
}

/** Sesión del operador contra la API. */
export async function entrar(urlApi: string, operador: OpcionesDemo["operador"]) {
  let galletas = "";

  async function pedir<T>(ruta: string, cuerpo?: unknown): Promise<T> {
    const respuesta = await fetch(new URL(ruta, urlApi), {
      method: cuerpo === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json", ...(galletas && { cookie: galletas }) },
      ...(cuerpo !== undefined && { body: JSON.stringify(cuerpo) }),
      signal: AbortSignal.timeout(15_000),
    });
    const recibidas = respuesta.headers.getSetCookie();
    if (recibidas.length) galletas = recibidas.map((linea) => linea.split(";")[0]).join("; ");
    const datos = (await respuesta.json()) as T & { error?: string };
    if (!respuesta.ok) throw new Error(`${ruta}: ${respuesta.status} ${datos.error}`);
    return datos;
  }

  await pedir("/api/sesion", operador);
  return pedir;
}

/** `AA:BB:CC:DD:EE:FF` → una MAC de nodo propia de ese gateway. */
function macDeNodo(macGateway: string, numero: number) {
  const final = macGateway.split(":").slice(2).join(":");
  return `06:${numero.toString(16).padStart(2, "0").toUpperCase()}:${final}`;
}

export async function prepararDemo(opciones: OpcionesDemo) {
  const { urlApi, operador, macGateway, cantidad = 2 } = opciones;
  const pedir = await entrar(urlApi, operador);

  const { gateways } = await pedir<{ gateways: VistaGateway[] }>("/api/gateways");
  const gateway = gateways.find((g) => g.mac === macGateway);
  if (!gateway) throw new Error("El gateway no está registrado");
  if (gateway.estado === "pendiente") {
    await pedir(`/api/gateways/${gateway.id}/aprobar`, { huella: gateway.huella });
  }

  const { clientes } = await pedir<{ clientes: VistaCliente[] }>("/api/usuarios");
  const usuario = opciones.cliente.usuario;
  const cliente =
    clientes.find((c) => c.usuario === usuario) ??
    (await pedir<VistaCliente>("/api/usuarios", {
      ...opciones.cliente,
      nombre: "Laboratorio de demostración",
    }));

  const sufijo = macGateway.replaceAll(":", "").slice(-4);
  const { nodos } = await pedir<{ nodos: VistaNodo[] }>("/api/nodos");
  const { neveras } = await pedir<{ neveras: VistaNevera[] }>("/api/neveras");
  const { pedidos } = await pedir<{ pedidos: VistaPedido[] }>("/api/pedidos");

  for (let numero = 1; numero <= cantidad; numero++) {
    const codigo = `DEMO-${sufijo}-${numero}`;
    const nodo =
      nodos.find((n) => n.codigo === codigo) ??
      (await pedir<VistaNodo>("/api/nodos", {
        mac: macDeNodo(macGateway, numero),
        codigo,
        gatewayId: gateway.id,
      }));
    const nevera =
      neveras.find((n) => n.codigo === codigo) ??
      (await pedir<VistaNevera>("/api/neveras", { codigo, etiqueta: `Reactivos ${numero}` }));
    const pedido =
      pedidos.find((p) => p.codigo === codigo) ??
      (await pedir<VistaPedido>("/api/pedidos", {
        codigo,
        clienteId: cliente.id,
        origen: "Cali",
        destino: numero % 2 ? "Popayán" : "Pasto",
      }));
    if (nodo.monitoreoAbiertoId === null && nevera.monitoreoAbiertoId === null) {
      await pedir<VistaMonitoreo>("/api/monitoreos", {
        pedidoId: pedido.id,
        neveraId: nevera.id,
        nodoId: nodo.id,
      });
    }
  }
}
