// Genera, a partir de una sola definición, el «diagram.json» de Wokwi y la
// imagen de cada montaje, con las piezas oficiales de Wokwi.
//
//   cd docs/wokwi && npm install && npm run generar
//
// Usa Microsoft Edge; para otro navegador: NAVEGADOR=chrome npm run generar
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const aqui = (ruta) => fileURLToPath(new URL(ruta, import.meta.url));
const PIEZAS = createRequire(import.meta.url)
  .resolve("@wokwi/elements")
  .replace(/dist[\\/].*$/, "dist/wokwi-elements.bundle.js");

const COLOR = {
  v33: "#d32f2f",
  v5: "#ef6c00",
  tierra: "#111111",
  dato: "#c2185b",
  sda: "#1565c0",
  scl: "#6a1b9a",
  trig: "#c99700",
  eco: "#2e7d32",
};

// Cada cable va de un pin a otro por tramos rectos: ["x", n] avanza en
// horizontal hasta n y ["y", n] en vertical.
const nodo = {
  titulo: "Nodo (nevera)",
  tamano: [760, 700],
  piezas: [
    { id: "esp", tipo: "wokwi-esp32-devkit-v1", x: 360, y: 220 },
    { id: "sonar", tipo: "wokwi-hc-sr04", x: 40, y: 40, rotulo: "HC-SR04 · apertura" },
    { id: "mpu", tipo: "wokwi-mpu6050", x: 560, y: 130, texto: ["MPU6050 · impactos", 520, 214] },
    { id: "dht", tipo: "wokwi-dht22", x: 560, y: 420, texto: ["DHT22 · temperatura", 528, 625] },
    {
      id: "r1",
      tipo: "wokwi-resistor",
      x: 165,
      y: 144.35,
      attrs: { value: "1000" },
      texto: ["1 kΩ", 194, 138],
    },
    {
      id: "r2",
      tipo: "wokwi-resistor",
      x: 215.43,
      y: 209.33,
      giro: 90,
      attrs: { value: "1800" },
      texto: ["1,8 kΩ", 260, 226],
    },
  ],
  cables: [
    // HC-SR04
    ["sonar:VCC", "esp:VIN", "v5", [["y", 378.5]]],
    [
      "sonar:TRIG",
      "esp:D26",
      "trig",
      [
        ["y", 285],
        ["x", 315],
        ["y", 321],
      ],
    ],
    ["sonar:ECHO", "r1:1", "eco", [["y", 150]]],
    ["r1:2", "r2:1", "eco", [["x", 245]]],
    [
      "r1:2",
      "esp:D27",
      "eco",
      [
        ["x", 325],
        ["y", 330.8],
      ],
    ],
    ["r2:2", "esp:GND.2", "tierra", [["y", 369]]],
    [
      "sonar:GND",
      "r2:2",
      "tierra",
      [
        ["y", 265],
        ["x", 245],
      ],
    ],
    // MPU6050
    [
      "mpu:SCL",
      "esp:D22",
      "scl",
      [
        ["y", 105],
        ["x", 490],
        ["y", 254],
      ],
    ],
    [
      "mpu:SDA",
      "esp:D21",
      "sda",
      [
        ["y", 115],
        ["x", 505],
        ["y", 282.9],
      ],
    ],
    [
      "mpu:GND",
      "esp:GND.1",
      "tierra",
      [
        ["y", 85],
        ["x", 670],
        ["y", 369],
      ],
    ],
    [
      "mpu:VCC",
      "esp:3V3",
      "v33",
      [
        ["y", 95],
        ["x", 690],
        ["y", 378.5],
      ],
    ],
    [
      "mpu:AD0",
      "mpu:GND",
      "tierra",
      [
        ["y", 125],
        ["x", 624.8],
      ],
    ],
    // DHT22
    [
      "dht:SDA",
      "esp:D4",
      "dato",
      [
        ["y", 590],
        ["x", 520],
        ["y", 340],
      ],
    ],
    [
      "dht:GND",
      "esp:GND.1",
      "tierra",
      [
        ["y", 550],
        ["x", 670],
        ["y", 369],
      ],
    ],
    [
      "dht:VCC",
      "esp:3V3",
      "v33",
      [
        ["y", 570],
        ["x", 690],
        ["y", 378.5],
      ],
    ],
  ],
  leyenda: [
    ["v33", "3V3"],
    ["v5", "5V"],
    ["tierra", "GND"],
    ["dato", "DHT22 (GPIO 4)"],
    ["sda", "SDA (GPIO 21)"],
    ["scl", "SCL (GPIO 22)"],
    ["trig", "TRIG (GPIO 26)"],
    ["eco", "ECHO (GPIO 27)"],
  ],
  notas: ["Si el DHT22 es el sensor suelto, añadir 10 kΩ entre su dato y 3V3."],
};

const gateway = {
  titulo: "Gateway (vehículo)",
  tamano: [760, 360],
  piezas: [
    { id: "esp", tipo: "wokwi-esp32-devkit-v1", x: 240, y: 55 },
    // Wokwi no tiene el DS3231: en la imagen se dibuja y en Wokwi se usa el
    // DS1307, que se conecta con los mismos cuatro pines.
    { id: "rtc", tipo: "wokwi-ds1307", x: 440, y: 95, dibujo: "DS3231" },
  ],
  cables: [
    [
      "rtc:SCL",
      "esp:D22",
      "scl",
      [
        ["x", 365],
        ["y", 89],
      ],
    ],
    [
      "rtc:SDA",
      "esp:D21",
      "sda",
      [
        ["x", 380],
        ["y", 117.9],
      ],
    ],
    [
      "rtc:GND",
      "esp:GND.1",
      "tierra",
      [
        ["x", 400],
        ["y", 204],
      ],
    ],
    [
      "rtc:5V",
      "esp:3V3",
      "v33",
      [
        ["x", 415],
        ["y", 213.5],
      ],
    ],
  ],
  leyenda: [
    ["v33", "3V3"],
    ["tierra", "GND"],
    ["sda", "SDA (GPIO 21)"],
    ["scl", "SCL (GPIO 22)"],
  ],
  notas: ["El reloj es un DS3231 alimentado a 3,3 V, con su pila CR2032."],
};

/** Coloca las piezas y dibuja los cables en la página; devuelve las rutas. */
function componer({ montaje, COLOR }) {
  const lienzo = document.getElementById("lienzo");
  const [ancho, alto] = montaje.tamano;
  lienzo.style.cssText = `position:relative;width:${ancho}px;height:${alto}px;background:#fff`;
  lienzo.innerHTML = "";
  const poner = (html, estilo) => {
    const caja = document.createElement("div");
    caja.style.cssText = `position:absolute;${estilo}`;
    caja.innerHTML = html;
    lienzo.appendChild(caja);
    return caja;
  };
  poner(
    montaje.titulo,
    `left:0;top:8px;width:${ancho}px;text-align:center;font-size:20px;font-weight:700;color:#183045`,
  );

  const elementos = {};
  return Promise.all(
    montaje.piezas.map(async (pieza) => {
      const el = document.createElement(pieza.tipo);
      for (const [nombre, valor] of Object.entries(pieza.attrs ?? {})) {
        el.setAttribute(nombre, valor);
      }
      el.style.cssText =
        `position:absolute;left:${pieza.x}px;top:${pieza.y}px;display:block;line-height:0;` +
        (pieza.giro ? `transform:rotate(${pieza.giro}deg);` : "") +
        (pieza.dibujo ? "visibility:hidden;" : "");
      lienzo.appendChild(el);
      await el.updateComplete;
      elementos[pieza.id] = el;
    }),
  ).then(async () => {
    await new Promise((listo) => setTimeout(listo, 300));
    const punto = (referencia) => {
      const [id, nombre] = referencia.split(":");
      const pieza = montaje.piezas.find((p) => p.id === id);
      const el = elementos[id];
      const pin = el.pinInfo.find((p) => p.name === nombre);
      if (!pin) throw new Error(`No existe el pin ${referencia}`);
      if (!pieza.giro) return [pieza.x + pin.x, pieza.y + pin.y];
      const caja = el.shadowRoot.querySelector("svg").getBoundingClientRect();
      // Girada 90°: el ancho en pantalla es el alto original.
      const [w, h] = [caja.height, caja.width];
      const [cx, cy] = [pieza.x + w / 2, pieza.y + h / 2];
      return [cx - (pin.y - h / 2), cy + (pin.x - w / 2)];
    };

    const rutas = montaje.cables.map(([desde, hasta, color, tramos]) => {
      const puntos = [punto(desde)];
      for (const [eje, valor] of tramos) {
        const [x, y] = puntos.at(-1);
        puntos.push(eje === "x" ? [valor, y] : [x, valor]);
      }
      puntos.push(punto(hasta));
      // Todos los tramos deben ser rectos: si no, un cable no llega a su pin.
      for (let i = 1; i < puntos.length; i++) {
        const dx = Math.abs(puntos[i][0] - puntos[i - 1][0]);
        const dy = Math.abs(puntos[i][1] - puntos[i - 1][1]);
        if (dx > 1.2 && dy > 1.2) {
          throw new Error(`${desde} → ${hasta}: tramo torcido en ${i} (${dx}, ${dy})`);
        }
      }
      return { desde, hasta, color, puntos };
    });

    for (const pieza of montaje.piezas) {
      if (pieza.dibujo) {
        const pines = [
          ["GND", 15],
          ["VCC", 25],
          ["SDA", 34.5],
          ["SCL", 44],
        ];
        poner(
          pines
            .map(
              ([n, y]) =>
                `<span style="position:absolute;left:16px;top:${y - 6}px;font-size:9px;color:#fff">${n}</span>` +
                `<span style="position:absolute;left:6px;top:${y - 3}px;width:6px;height:6px;border-radius:3px;background:#f2c94c"></span>`,
            )
            .join("") +
            `<b style="position:absolute;left:46px;top:26px;font-size:14px;color:#fff">${pieza.dibujo}</b>` +
            `<span style="position:absolute;left:46px;top:46px;font-size:10px;color:#cfe3ff">reloj (RTC)</span>`,
          `left:${pieza.x}px;top:${pieza.y}px;width:112px;height:72px;background:#1e4f8f;border-radius:6px`,
        );
      }
      if (pieza.rotulo) {
        const posicion = `left:${pieza.x - 10}px;top:${pieza.y - 20}px`;
        poner(pieza.rotulo, `${posicion};font-size:13px;font-weight:700;color:#183045`);
      }
      if (pieza.texto) {
        const [t, x, y] = pieza.texto;
        poner(t, `left:${x}px;top:${y - 14}px;font-size:12px;font-weight:700;color:#183045`);
      }
    }

    const lineas = rutas
      .map(
        ({ color, puntos }) =>
          `<polyline points="${puntos.map((p) => p.join(",")).join(" ")}" fill="none" ` +
          `stroke="${COLOR[color]}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>`,
      )
      .join("");
    const nudos = rutas
      .flatMap(({ color, puntos }) =>
        [puntos[0], puntos.at(-1)].map(
          ([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="${COLOR[color]}"/>`,
        ),
      )
      .join("");
    poner(
      `<svg width="${ancho}" height="${alto}">${lineas}${nudos}</svg>`,
      "left:0;top:0;line-height:0;pointer-events:none",
    );
    poner(
      montaje.leyenda
        .map(
          ([color, t]) =>
            `<span style="display:inline-flex;align-items:center;gap:5px;margin-right:14px">` +
            `<i style="width:18px;height:4px;background:${COLOR[color]};display:inline-block"></i>${t}</span>`,
        )
        .join("") + montaje.notas.map((n) => `<div style="margin-top:5px">${n}</div>`).join(""),
      `left:24px;bottom:8px;width:${ancho - 48}px;font-size:12px;color:#44596a`,
    );
    return rutas;
  });
}

/** El mismo montaje en el formato de Wokwi, con los cables por el mismo camino. */
function aWokwi(montaje, rutas) {
  const redondo = (n) => Math.round(n * 10) / 10;
  return {
    version: 1,
    author: "Grupo 8",
    editor: "wokwi",
    parts: montaje.piezas.map(({ id, tipo, x, y, giro, attrs }) => ({
      type: tipo,
      id,
      top: y,
      left: x,
      ...(giro && { rotate: giro }),
      attrs: attrs ?? {},
    })),
    connections: rutas.map(({ desde, hasta, color, puntos }) => {
      // El último tramo hasta el pin lo traza Wokwi.
      const tramos = puntos.slice(1, -1).map(([x, y], i) => {
        const [ax, ay] = puntos[i];
        return Math.abs(x - ax) > Math.abs(y - ay) ? `h${redondo(x - ax)}` : `v${redondo(y - ay)}`;
      });
      return [desde, hasta, COLOR[color], tramos];
    }),
    dependencies: {},
  };
}

const navegador = await chromium.launch({ channel: process.env.NAVEGADOR || "msedge" });
const pagina = await navegador.newPage({
  viewport: { width: 900, height: 800 },
  deviceScaleFactor: 3,
});
await pagina.setContent(
  '<body style="margin:0;font-family:Segoe UI,Arial,sans-serif"><div id="lienzo"></div></body>',
);
await pagina.addScriptTag({ path: PIEZAS });
for (const [nombre, montaje] of Object.entries({ nodo, gateway })) {
  const rutas = await pagina.evaluate(componer, { montaje, COLOR });
  await pagina
    .locator("#lienzo")
    .screenshot({ path: aqui(`../img/diagramas/wokwi-${nombre}.png`) });
  writeFileSync(
    aqui(`${nombre}.diagram.json`),
    JSON.stringify(aWokwi(montaje, rutas), null, 2) + "\n",
  );
  console.log(`${nombre}: ${rutas.length} cables`);
}
await navegador.close();
