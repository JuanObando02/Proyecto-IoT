import { GATEWAY_SIN_NOTICIAS_S, type PaginaEventos, SIN_DATOS_RECIENTES_S } from "@iot/compartido";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { consultasDeEventos } from "../src/consultas/eventos.js";
import { gatewayEnLinea } from "../src/gateways/estado.js";
import { crearAppPublica } from "../src/http/publica.js";
import { sinMensajeria } from "../src/mensajeria.js";
import { crearBaseDePrueba } from "./base.js";
import { crearEscenario, vaciar } from "./escenario.js";
import { levantar, SESION } from "./servidor.js";

let base: Awaited<ReturnType<typeof crearBaseDePrueba>>;
let api: Awaited<ReturnType<typeof levantar>>;
let e: Awaited<ReturnType<typeof crearEscenario>>;
let ahora: number;

/** Un instante de hace `segundos`. */
const hace = (segundos: number) => new Date(ahora - segundos * 1000);

beforeAll(async () => {
  base = await crearBaseDePrueba();
  api = await levantar(
    crearAppPublica({
      bd: base.bd,
      mensajeria: sinMensajeria,
      sesion: SESION,
      registrar: () => {},
    }),
  );
}, 60_000);
beforeEach(async () => {
  await vaciar(base.bd);
  api.cookies.clear();
  ahora = Date.now();
  e = await crearEscenario(base.bd, api, hace(3600));
});
afterAll(async () => {
  await api?.cerrar();
  await base?.destruir();
});

type Navegador = Pick<typeof api, "pedir">;
const historial = async (consulta = "", quien: Navegador = api) => {
  const r = await quien.pedir(`/api/eventos${consulta}`);
  expect(r.codigo).toBe(200);
  return r.cuerpo as PaginaEventos;
};
const ids = (pagina: PaginaEventos) => pagina.eventos.map((evento) => evento.id);

describe("historial", () => {
  test("del más reciente al más antiguo, con su monitoreo", async () => {
    const viejo = await e.evento(e.uno, hace(200));
    const nuevo = await e.evento(e.uno, hace(100), { tipo: "impacto", valor: 4.5 });
    const pagina = await historial();
    expect(ids(pagina)).toEqual([nuevo.id, viejo.id]);
    expect(pagina.siguiente).toBeNull();
    expect(pagina.eventos[0]).toEqual({
      id: nuevo.id,
      tipo: "impacto",
      valor: 4.5,
      alerta: true,
      saturado: false,
      calidadReloj: "sincronizado",
      medidoEn: nuevo.medidoEn.toISOString(),
      recibidoEn: nuevo.recibidoEn.toISOString(),
      nodo: { id: e.uno.nodo.id, codigo: "N1" },
      monitoreo: {
        id: e.uno.sesion.id,
        pedido: { id: e.uno.pedido.id, codigo: "PED-1" },
        nevera: { id: e.uno.nevera.id, codigo: "NV-1", etiqueta: "Nevera 1" },
      },
    });
  });

  test("las páginas no repiten ni saltan eventos con la misma hora", async () => {
    const momento = hace(100);
    const creados: string[] = [];
    for (const cuando of [hace(300), momento, momento, momento, hace(50)]) {
      creados.push((await e.evento(e.uno, cuando)).id);
    }
    const vistos: string[] = [];
    let cursor = "";
    for (let vuelta = 0; vuelta < 5; vuelta++) {
      const pagina = await historial(`?limite=2${cursor}`);
      vistos.push(...ids(pagina));
      if (!pagina.siguiente) break;
      cursor = `&cursor=${pagina.siguiente}`;
    }
    const [antiguo, a, b, c, reciente] = creados as [string, string, string, string, string];
    expect(vistos).toEqual([reciente, c, b, a, antiguo]);
  });

  test("una página justa no anuncia otra", async () => {
    await e.evento(e.uno, hace(100));
    await e.evento(e.uno, hace(50));
    expect((await historial("?limite=2")).siguiente).toBeNull();
  });

  test("filtra por monitoreo, tipo, alertas y fechas", async () => {
    const normal = await e.evento(e.uno, hace(300));
    const alta = await e.evento(e.uno, hace(200), { valor: 9 });
    const golpe = await e.evento(e.dos, hace(100), { tipo: "impacto", valor: 5 });

    expect(ids(await historial(`?monitoreoId=${e.dos.sesion.id}`))).toEqual([golpe.id]);
    expect(ids(await historial("?tipo=temperatura"))).toEqual([alta.id, normal.id]);
    expect(ids(await historial("?alertas=1"))).toEqual([golpe.id, alta.id]);
    expect(ids(await historial("?alertas=0"))).toHaveLength(3);
    expect(ids(await historial("?alertas=1&tipo=temperatura"))).toEqual([alta.id]);
    // `desde` entra y `hasta` no.
    const rango = `?desde=${hace(200).toISOString()}&hasta=${hace(100).toISOString()}`;
    expect(ids(await historial(rango))).toEqual([alta.id]);
    // La zona horaria de la fecha se respeta.
    const colombia = new Date(hace(200).getTime() - 5 * 3600_000).toISOString();
    expect(ids(await historial(`?desde=${colombia.replace("Z", "-05:00")}`))).toHaveLength(2);
  });

  test.each([
    "monitoreo=1",
    "monitoreoId=abc",
    "monitoreoId=1&monitoreoId=2",
    "tipo=humedad",
    "alertas=si",
    "desde=ayer",
    "desde=0000-01-01T00:00:00Z",
    "limite=0",
    "limite=1001",
    "cursor=abc",
    "cursor=9999999999999999_a",
  ])("rechaza %s", async (consulta) => {
    expect((await api.pedir(`/api/eventos?${consulta}`)).codigo).toBe(400);
  });

  test("sin sesión no se consulta nada", async () => {
    const anonimo = api.navegador();
    for (const ruta of ["eventos", "eventos/csv", "resumen", "monitoreos/1/resumen", "en-vivo"]) {
      expect((await anonimo.pedir(`/api/${ruta}`)).codigo).toBe(401);
    }
  });
});

describe("alcance por cliente", () => {
  test("solo ve lo de sus monitoreos; el operador ve también lo suelto", async () => {
    const propio = await e.evento(e.uno, hace(300));
    const ajeno = await e.evento(e.dos, hace(200));
    const suelto = await e.evento(e.uno, hace(100), { suelto: true });

    expect(ids(await historial())).toEqual([suelto.id, ajeno.id, propio.id]);
    expect(ids(await historial("", e.uno.navegador))).toEqual([propio.id]);
    expect(ids(await historial("", e.dos.navegador))).toEqual([ajeno.id]);
    expect((await historial()).eventos[0]?.monitoreo).toBeNull();
  });

  test("un monitoreo ajeno o inexistente responde 404", async () => {
    await e.evento(e.dos, hace(100));
    for (const id of [e.dos.sesion.id, 999]) {
      for (const ruta of [
        `eventos?monitoreoId=${id}`,
        `eventos/csv?monitoreoId=${id}`,
        `monitoreos/${id}/resumen`,
      ]) {
        const r = await e.uno.navegador.pedir(`/api/${ruta}`);
        expect([ruta, r.codigo]).toEqual([ruta, 404]);
      }
    }
  });

  test("un cursor sacado de un evento ajeno no amplía lo que ve", async () => {
    const propio = await e.evento(e.uno, hace(300));
    const ajeno = await e.evento(e.dos, hace(100));
    const cursor = `${ajeno.medidoEn.getTime() + 1}_${ajeno.id}`;
    expect(ids(await historial(`?cursor=${cursor}`, e.uno.navegador))).toEqual([propio.id]);
  });
});

describe("estado actual", () => {
  const resumen = async (quien: Navegador = api) => {
    const r = await quien.pedir("/api/resumen");
    expect(r.codigo).toBe(200);
    return r.cuerpo.monitoreos;
  };
  const uno = async (id: number, quien: Navegador = api) =>
    (await quien.pedir(`/api/monitoreos/${id}/resumen`)).cuerpo;

  test("última temperatura por hora de medición y alertas por tipo", async () => {
    // Llega después, pero se midió antes: no es la última.
    const ultima = await e.evento(e.uno, hace(60), { valor: 8.5 });
    await e.evento(e.uno, hace(180), { valor: 1 });
    await e.evento(e.uno, hace(30), { tipo: "apertura", valor: 20 });
    await e.evento(e.uno, hace(20), { tipo: "apertura", valor: 20 });
    await e.evento(e.uno, hace(10), { tipo: "error_sensor", valor: 2 });
    await e.evento(e.dos, hace(40), { tipo: "impacto", valor: 6 });
    await e.evento(e.uno, hace(5), { tipo: "impacto", valor: 6, suelto: true });

    const todo = await uno(e.uno.sesion.id);
    expect(todo.temperatura).toEqual({
      valor: 8.5,
      alerta: true,
      medidoEn: ultima.medidoEn.toISOString(),
    });
    expect(todo.alertas).toEqual({ temperatura: 2, apertura: 2, impacto: 0, error_sensor: 1 });
    expect(todo.sinDatosRecientes).toBe(false);
    expect(todo.monitoreo.id).toBe(e.uno.sesion.id);

    const [, otro] = (await resumen()).sort(
      (a: { monitoreo: { id: number } }, b: { monitoreo: { id: number } }) =>
        a.monitoreo.id - b.monitoreo.id,
    );
    expect(otro.temperatura).toBeNull();
    expect(otro.alertas.impacto).toBe(1);
  });

  test("el último impacto del monitoreo, por hora de medición", async () => {
    expect((await uno(e.uno.sesion.id)).ultimoImpacto).toBeNull();
    const ultimo = await e.evento(e.uno, hace(30), { tipo: "impacto", valor: 7.5 });
    await e.evento(e.uno, hace(90), { tipo: "impacto", valor: 12 });
    await e.evento(e.uno, hace(5), { tipo: "impacto", valor: 9, suelto: true });
    await e.evento(e.dos, hace(10), { tipo: "impacto", valor: 6 });
    expect((await uno(e.uno.sesion.id)).ultimoImpacto).toEqual({
      valor: 7.5,
      saturado: false,
      medidoEn: ultimo.medidoEn.toISOString(),
    });
  });

  test("la última apertura del monitoreo, por hora de medición", async () => {
    expect((await uno(e.uno.sesion.id)).ultimaApertura).toBeNull();
    const ultima = await e.evento(e.uno, hace(30), { tipo: "apertura", valor: 40 });
    await e.evento(e.uno, hace(90), { tipo: "apertura", valor: 60 });
    await e.evento(e.dos, hace(10), { tipo: "apertura", valor: 30 });
    expect((await uno(e.uno.sesion.id)).ultimaApertura).toEqual({
      medidoEn: ultima.medidoEn.toISOString(),
    });
  });

  test("sin datos recientes pasados seis minutos sin temperatura", async () => {
    await e.evento(e.uno, hace(SIN_DATOS_RECIENTES_S + 5));
    // Otros eventos no cuentan como temperatura.
    await e.evento(e.uno, hace(10), { tipo: "apertura", valor: 20 });
    await e.evento(e.dos, hace(SIN_DATOS_RECIENTES_S - 30));
    expect((await uno(e.uno.sesion.id)).sinDatosRecientes).toBe(true);
    expect((await uno(e.dos.sesion.id)).sinDatosRecientes).toBe(false);
  });

  test("recién iniciado y sin lecturas todavía no está sin datos", async () => {
    await base.bd.sesion.update({ where: { id: e.uno.sesion.id }, data: { inicio: hace(60) } });
    expect(await uno(e.uno.sesion.id)).toMatchObject({
      temperatura: null,
      sinDatosRecientes: false,
    });
    // El otro lleva una hora sin ninguna.
    expect((await uno(e.dos.sesion.id)).sinDatosRecientes).toBe(true);
  });

  test("un monitoreo finalizado sale del resumen y no espera más datos", async () => {
    await base.bd.sesion.update({ where: { id: e.uno.sesion.id }, data: { fin: hace(10) } });
    expect(await resumen()).toHaveLength(1);
    expect(await uno(e.uno.sesion.id)).toMatchObject({ sinDatosRecientes: false });
  });

  test("cada cliente ve lo suyo y nada del equipo del vehículo", async () => {
    const [propio, ...resto] = await resumen(e.uno.navegador);
    expect(resto).toEqual([]);
    expect(propio.monitoreo.id).toBe(e.uno.sesion.id);
    expect(propio).not.toHaveProperty("gatewayEnLinea");
    expect(propio.monitoreo).not.toHaveProperty("equipo");
  });

  test("el operador ve si el gateway está en línea", async () => {
    const poner = (datos: object) =>
      base.bd.gateway.update({ where: { id: e.gateway.id }, data: datos });
    const enLinea = async () => (await uno(e.uno.sesion.id)).gatewayEnLinea;

    expect(await enLinea()).toBe(false);
    await poner({ ultimaConexion: hace(10), ultimoEstado: { v: 1, enLinea: true } });
    expect(await enLinea()).toBe(true);
    await poner({ ultimoEstado: { v: 1, enLinea: false } });
    expect(await enLinea()).toBe(false);
    await base.bd.nodo.update({ where: { id: e.uno.nodo.id }, data: { gatewayId: null } });
    expect(await enLinea()).toBeNull();
  });

  test("sin monitoreos abiertos el resumen está vacío", async () => {
    await base.bd.sesion.deleteMany();
    expect(await resumen()).toEqual([]);
  });
});

test("en línea exige noticias recientes", () => {
  const instante = new Date("2026-11-29T15:00:00Z");
  const con = (segundos: number) =>
    gatewayEnLinea(
      {
        ultimaConexion: new Date(instante.getTime() - segundos * 1000),
        ultimoEstado: { enLinea: true },
      },
      instante,
    );
  expect(con(GATEWAY_SIN_NOTICIAS_S)).toBe(true);
  expect(con(GATEWAY_SIN_NOTICIAS_S + 1)).toBe(false);
});

describe("CSV", () => {
  const descargar = async (consulta = "", quien: Navegador & { cookies: Map<string, string> }) => {
    const galletas = [...quien.cookies].map(([n, v]) => `${n}=${v}`).join("; ");
    const r = await fetch(`${api.url}/api/eventos/csv${consulta}`, {
      headers: { cookie: galletas },
    });
    expect(r.status).toBe(200);
    const bytes = new Uint8Array(await r.arrayBuffer());
    return { cabeceras: r.headers, bytes, lineas: new TextDecoder().decode(bytes).split("\r\n") };
  };

  test("para Excel: marca UTF-8, punto y coma, coma decimal y hora de Colombia", async () => {
    const medido = new Date("2026-11-29T03:04:05Z");
    const golpe = await e.evento(e.uno, medido, { tipo: "impacto", valor: 4.25 });
    const error = await e.evento(e.uno, hace(10), { tipo: "error_sensor", valor: 3 });
    const r = await descargar("", api);

    expect(r.cabeceras.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(r.cabeceras.get("content-disposition")).toBe("attachment; filename=eventos.csv");
    expect([...r.bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const [encabezado, primera, segunda, final] = r.lineas;
    expect(encabezado).toBe(
      "fecha;tipo;valor;unidad;alerta;saturado;calidad del reloj;pedido;nevera;nodo;recibido;id",
    );
    // Del más antiguo al más reciente.
    expect(primera?.split(";").slice(0, 10)).toEqual([
      "2026-11-28 22:04:05",
      "impacto",
      "4,25",
      "g",
      "sí",
      "no",
      "sincronizado",
      "PED-1",
      "NV-1",
      "N1",
    ]);
    expect(primera?.endsWith(golpe.id)).toBe(true);
    expect(segunda).toContain(";error de sensor;3;HC-SR04;");
    expect(segunda?.endsWith(error.id)).toBe(true);
    expect(final).toBe("");
  });

  test("un código que parece fórmula o lleva separadores no rompe la hoja", async () => {
    await base.bd.nevera.update({
      where: { id: e.uno.nevera.id },
      data: { codigo: '=A1;"x"' },
    });
    await e.evento(e.uno, hace(10), { valor: -3.5 });
    const [, fila] = (await descargar("", api)).lineas;
    expect(fila).toContain(';"\'=A1;""x""";');
    // Un número negativo sigue siendo un número.
    expect(fila).toContain(";-3,5;");
  });

  test("respeta el alcance y los filtros, y nombra el archivo", async () => {
    const propio = await e.evento(e.uno, hace(30));
    await e.evento(e.uno, hace(20), { tipo: "apertura", valor: 20 });
    await e.evento(e.dos, hace(10));
    await e.evento(e.uno, hace(5), { suelto: true });

    const cliente = e.uno.navegador as typeof e.uno.navegador;
    expect((await descargar("", cliente)).lineas).toHaveLength(2 + 2);
    const filtrado = await descargar(`?tipo=temperatura&monitoreoId=${e.uno.sesion.id}`, cliente);
    expect(filtrado.lineas).toHaveLength(1 + 2);
    expect(filtrado.lineas[1]).toContain(propio.id);
    expect(filtrado.cabeceras.get("content-disposition")).toContain(
      `eventos-monitoreo-${e.uno.sesion.id}.csv`,
    );
  });

  test("sin eventos entrega solo el encabezado", async () => {
    expect((await descargar("", api)).lineas).toHaveLength(2);
  });

  test("no admite parámetros de paginación", async () => {
    expect((await api.pedir("/api/eventos/csv?limite=2")).codigo).toBe(400);
  });

  test("varios lotes salen completos y en orden", async () => {
    const momento = hace(100);
    const creados = [];
    for (const cuando of [hace(300), momento, momento, momento, hace(50)]) {
      creados.push((await e.evento(e.uno, cuando)).id);
    }
    const quien = { id: 0, usuario: "operador", nombre: null, rol: "operador" as const };
    const lotes: string[][] = [];
    for await (const lote of consultasDeEventos(base.bd).lotes(quien, {}, 2)) {
      lotes.push(lote.map((evento) => evento.id));
    }
    expect(lotes.map((lote) => lote.length)).toEqual([2, 2, 1]);
    expect(lotes.flat()).toEqual(creados);
  });

  test("una exportación de miles de eventos llega entera", async () => {
    const primero = await e.evento(e.uno, hace(5000));
    const { id: _id, medidoEn: _medidoEn, ...resto } = primero;
    await base.bd.evento.createMany({
      data: Array.from({ length: 2500 }, (_nada, i) => ({
        ...resto,
        id: `aabbcc000011-00000002-${i.toString(16).padStart(8, "0")}`,
        medidoEn: hace(4000 - i),
      })),
    });
    const { lineas } = await descargar("", api);
    expect(lineas).toHaveLength(1 + 2501 + 1);
    expect(new Set(lineas).size).toBe(lineas.length);
  });
});

describe("lo que no se pudo asociar", () => {
  test("los eventos sin monitoreo se piden aparte, y el cliente no ve ninguno", async () => {
    await e.evento(e.uno, hace(100));
    const suelto = await e.evento(e.uno, hace(50), { suelto: true });
    expect(ids(await historial("?sinMonitoreo=1"))).toEqual([suelto.id]);
    expect(ids(await historial("?sinMonitoreo=0"))).toHaveLength(2);
    expect(ids(await historial("?sinMonitoreo=1", e.uno.navegador))).toEqual([]);
    // Combinado con un monitoreo no puede haber ninguno.
    const ambos = `?sinMonitoreo=1&monitoreoId=${e.uno.sesion.id}`;
    expect(ids(await historial(ambos))).toEqual([]);
  });

  const rechazar = (n: number, cambios: { eventoId?: string | null } = {}) =>
    base.bd.mensajeRechazado.create({
      data: {
        gatewayId: e.gateway.id,
        motivo: "nodo_desconocido",
        carga: `{"n":${n}}`,
        eventoId: "x",
        ...cambios,
      },
    });

  test("los rechazados salen con su motivo y contenido, por páginas", async () => {
    const primero = await rechazar(1, { eventoId: null });
    await rechazar(2);
    await rechazar(3);
    const pagina = (await api.pedir("/api/rechazados?limite=2")).cuerpo;
    expect(pagina.rechazados.map((r: { carga: string }) => r.carga)).toEqual([
      '{"n":3}',
      '{"n":2}',
    ]);
    const resto = (await api.pedir(`/api/rechazados?limite=2&cursor=${pagina.siguiente}`)).cuerpo;
    expect(resto).toEqual({
      siguiente: null,
      rechazados: [
        {
          id: primero.id,
          recibidoEn: primero.recibidoEn.toISOString(),
          motivo: "nodo_desconocido",
          eventoId: null,
          carga: '{"n":1}',
          gateway: { mac: e.gateway.mac, nombre: null },
        },
      ],
    });
  });

  test("solo el operador ve los rechazados", async () => {
    await rechazar(1);
    expect((await e.uno.navegador.pedir("/api/rechazados")).codigo).toBe(403);
    expect((await api.navegador().pedir("/api/rechazados")).codigo).toBe(401);
  });

  test.each(["limite=0", "limite=201", "cursor=abc", "motivo=formato"])(
    "rechaza %s",
    async (consulta) => {
      expect((await api.pedir(`/api/rechazados?${consulta}`)).codigo).toBe(400);
    },
  );
});
