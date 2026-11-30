import { CALIDADES_RELOJ, ESTADOS_REGISTRO, TIPOS_EVENTO } from "@iot/compartido";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { CalidadReloj, EstadoGateway, TipoEvento } from "../src/generado/prisma/enums.js";
import { crearBaseDePrueba, prisma } from "./base.js";

let base: Awaited<ReturnType<typeof crearBaseDePrueba>>;

beforeAll(async () => {
  base = await crearBaseDePrueba();
}, 60_000);
afterAll(() => base?.destruir());

test("las migraciones producen exactamente el esquema declarado", async () => {
  // Termina con error si queda alguna diferencia.
  await expect(
    prisma(
      base.url,
      "migrate",
      "diff",
      "--from-config-datasource",
      "--to-schema",
      "prisma/schema.prisma",
      "--exit-code",
    ),
  ).resolves.toBeDefined();
}, 30_000);

test("los valores coinciden con los del protocolo", () => {
  expect(Object.values(TipoEvento)).toEqual([...TIPOS_EVENTO]);
  expect(Object.values(CalidadReloj)).toEqual([...CALIDADES_RELOJ]);
  // `cambio_pendiente` es una respuesta del registro, no un estado guardado.
  expect(Object.values(EstadoGateway)).toEqual(
    ESTADOS_REGISTRO.filter((estado) => estado !== "cambio_pendiente"),
  );
});

describe("sesiones de monitoreo", () => {
  let pedidoId: number;
  let nodos: number[];
  let neveras: number[];
  const hora = (h: number) => new Date(Date.UTC(2026, 10, 29, h));

  beforeEach(async () => {
    const { bd } = base;
    await bd.$executeRawUnsafe(
      "TRUNCATE sesiones, pedidos, usuarios, nodos, neveras RESTART IDENTITY CASCADE",
    );
    const cliente = await bd.usuario.create({
      data: { usuario: "lab", claveHash: "x", rol: "cliente" },
    });
    const pedido = await bd.pedido.create({
      data: { codigo: "PED-1", clienteId: cliente.id, origen: "Cali", destino: "Pasto" },
    });
    pedidoId = pedido.id;
    nodos = [];
    neveras = [];
    for (const i of [1, 2]) {
      const mac = `AA:BB:CC:DD:EE:0${i}`;
      nodos.push((await bd.nodo.create({ data: { mac, codigo: `N${i}` } })).id);
      const nevera = await bd.nevera.create({ data: { codigo: `NV${i}`, etiqueta: "x" } });
      neveras.push(nevera.id);
    }
  });

  const sesion = (nodo: number, nevera: number, inicio: number, fin?: number) =>
    base.bd.sesion.create({
      data: {
        pedidoId,
        nodoId: nodos[nodo]!,
        neveraId: neveras[nevera]!,
        inicio: hora(inicio),
        fin: fin === undefined ? null : hora(fin),
      },
    });

  test("no se solapan sobre el mismo nodo", async () => {
    await sesion(0, 0, 8, 10);
    await expect(sesion(0, 1, 9, 11)).rejects.toThrow(/sesiones_nodo_sin_solape/);
  });

  test("no se solapan sobre la misma nevera", async () => {
    await sesion(0, 0, 8, 10);
    await expect(sesion(1, 0, 9, 11)).rejects.toThrow(/sesiones_nevera_sin_solape/);
  });

  test("una sesión abierta bloquea las posteriores hasta cerrarla", async () => {
    const abierta = await sesion(0, 0, 8);
    await expect(sesion(0, 1, 20, 21)).rejects.toThrow(/sesiones_nodo_sin_solape/);
    await base.bd.sesion.update({ where: { id: abierta.id }, data: { fin: hora(10) } });
    await expect(sesion(0, 1, 20, 21)).resolves.toBeDefined();
  });

  test("admite sesiones consecutivas y simultáneas sobre equipos distintos", async () => {
    await sesion(0, 0, 8, 10);
    await expect(sesion(0, 0, 10, 12)).resolves.toBeDefined();
    await expect(sesion(1, 1, 9, 11)).resolves.toBeDefined();
  });

  test.each([8, 7])("rechaza un fin que no es posterior al inicio (%i h)", async (fin) => {
    await expect(sesion(0, 0, 8, fin)).rejects.toThrow(/sesiones_fin_posterior/);
  });
});

describe("eventos", () => {
  test("un id repetido no se guarda dos veces", async () => {
    const { bd } = base;
    const gateway = await bd.gateway.create({
      data: { mac: "11:22:33:44:55:66", claveHash: "h" },
    });
    const nodo = await bd.nodo.create({
      data: { mac: "11:22:33:44:55:77", codigo: "N-EV", gatewayId: gateway.id },
    });
    const evento = {
      id: "112233445577-00000001-00000001",
      nodoId: nodo.id,
      gatewayId: gateway.id,
      tipo: "temperatura",
      valor: 5.4,
      medidoEn: new Date(),
      calidadReloj: "sincronizado",
      alerta: false,
    } as const;

    await bd.evento.create({ data: evento });
    await expect(bd.evento.create({ data: evento })).rejects.toMatchObject({ code: "P2002" });
    // Borrar un nodo con historial no está permitido.
    await expect(bd.nodo.delete({ where: { id: nodo.id } })).rejects.toMatchObject({
      code: "P2003",
    });
  });
});
