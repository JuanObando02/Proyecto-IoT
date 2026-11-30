// Genera, a partir de una sola definición, el «diagram.json» de Wokwi y la
// imagen de cada montaje, con las piezas oficiales de Wokwi (la placa que no
// trae su biblioteca se dibuja aquí).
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
  tierra: "#111111",
  dato: "#c2185b",
  sda: "#1565c0",
  scl: "#6a1b9a",
  trig: "#c99700",
  eco: "#2e7d32",
};

// La biblioteca de Wokwi no trae el ESP32 DevKitC V4 de 38 pines: se dibuja
// aquí. Nombres y posiciones de los pines (en milímetros) como en la definición
// «esp32-devkit-c-v4» de github.com/wokwi/wokwi-boards.
const MM = 96 / 25.4;
const columna = (x, nombres) =>
  nombres.split(" ").map((name, i) => ({ name, x: x * MM, y: (7.62 + i * 2.54) * MM }));
const PINES_38 = [
  ...columna(1.22, "3V3 EN VP VN 34 35 32 33 25 26 27 14 12 GND.1 13 D2 D3 CMD 5V"),
  ...columna(26.66, "GND.2 23 22 TX RX 21 GND.3 19 18 5 17 16 4 0 2 15 D1 D0 CLK"),
];

/** Dibuja en la página la placa de 38 pines (antena, módulo, USB y pines). */
function placa38(usados) {
  const [ancho, alto] = [105.4, 214];
  const parte = (x, y, w, h, estilo, t = "") =>
    `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;` +
    `text-align:center;white-space:nowrap;${estilo}">${t}</div>`;
  const antena = "border:2px solid #8a8f94;box-sizing:border-box;";
  const pines = PINES_38.map(({ name, x, y }) => {
    const usado = usados[name];
    // Los pines usados se resaltan con el color de su cable.
    let color = "color:#fff";
    if (usado === "tierra") color = "color:#111;background:#fff";
    else if (usado) color = `color:#fff;background:${COLOR[usado]}`;
    return (
      parte(x - 3.2, y - 3.2, 6.4, 6.4, "border-radius:4px;background:#f2c94c") +
      `<span style="position:absolute;${x < ancho / 2 ? "left:10px" : "right:10px"};` +
      `top:${y - 4.6}px;height:9.2px;line-height:9.2px;padding:0 2px;border-radius:2px;` +
      `font-size:8.5px;font-weight:700;${color}">${name.split(".")[0]}</span>`
    );
  });
  const html = [
    parte(31, 5, 44, 13, `${antena}border-bottom:0`),
    parte(45, 5, 16, 9, `${antena}border-top:0`),
    parte(31, 24, 43, 90, "background:#b9bec3;border-radius:2px"),
    parte(31, 52, 43, 14, "font-size:11px;font-weight:700;color:#222", "ESP32"),
    parte(31, 68, 43, 10, "font-size:7px;color:#222", "WROOM-32"),
    parte(35, 172, 10, 10, "background:#d9d9d9;border-radius:5px"),
    parte(60, 172, 10, 10, "background:#d9d9d9;border-radius:5px"),
    parte(
      38,
      196,
      29,
      22,
      "background:#cfcfcf;border-radius:2px;font-size:8px;font-weight:700;color:#333;line-height:22px",
      "USB",
    ),
    ...pines,
  ].join("");
  return `<div style="position:relative;width:${ancho}px;height:${alto}px;background:#1b1b1b;border-radius:5px">${html}</div>`;
}

// Cada cable va de un pin a otro por tramos rectos: ["x", n] avanza en
// horizontal hasta n y ["y", n] en vertical.
// En el nodo todo se conecta al lado izquierdo de la placa: los 3V3 se juntan
// en el borde izquierdo de la imagen (x = 24) y los GND en x = 270.
const nodo = {
  titulo: "Nodo (nevera)",
  tamano: [600, 650],
  piezas: [
    {
      id: "esp",
      tipo: "board-esp32-devkit-c-v4",
      x: 450,
      y: 192,
      pines: PINES_38,
      html: placa38({
        "3V3": "v33",
        32: "sda",
        33: "scl",
        25: "dato",
        26: "trig",
        27: "eco",
        "GND.1": "tierra",
      }),
      texto: ["ESP32 DevKitC V4<br>38 pines · USB abajo", 448, 428],
    },
    // Girado 180° para que sus pines queden abajo, como los de los otros.
    { id: "mpu", tipo: "wokwi-mpu6050", x: 95, y: 80, giro: 180, rotulo: "MPU6050 · impactos" },
    { id: "dht", tipo: "wokwi-dht22", x: 110, y: 216, rotulo: "DHT22 · temperatura" },
    { id: "sonar", tipo: "wokwi-hc-sr04", x: 60, y: 405, rotulo: "HC-SR04 · apertura" },
  ],
  cables: [
    // MPU6050
    [
      "mpu:VCC",
      "esp:3V3",
      "v33",
      [
        ["y", 182],
        ["x", 24],
        ["y", 48],
        ["x", 422],
        ["y", 220.8],
      ],
    ],
    [
      "mpu:SDA",
      "esp:32",
      "sda",
      [
        ["y", 158],
        ["x", 396],
        ["y", 278.4],
      ],
    ],
    [
      "mpu:SCL",
      "esp:33",
      "scl",
      [
        ["y", 170],
        ["x", 372],
        ["y", 288],
      ],
    ],
    [
      "mpu:GND",
      "esp:GND.1",
      "tierra",
      [
        ["y", 182],
        ["x", 270],
        ["y", 345.6],
      ],
    ],
    [
      "mpu:AD0",
      "mpu:GND",
      "tierra",
      [
        ["y", 146],
        ["x", 111.8],
      ],
    ],
    // DHT22
    [
      "dht:VCC",
      "esp:3V3",
      "v33",
      [
        ["y", 345.6],
        ["x", 24],
        ["y", 48],
        ["x", 422],
        ["y", 220.8],
      ],
    ],
    [
      "dht:SDA",
      "esp:25",
      "dato",
      [
        ["y", 361],
        ["x", 298],
        ["y", 297.6],
      ],
    ],
    ["dht:GND", "esp:GND.1", "tierra", [["y", 345.6]]],
    // HC-SR04
    [
      "sonar:VCC",
      "esp:3V3",
      "v33",
      [
        ["y", 515],
        ["x", 24],
        ["y", 48],
        ["x", 422],
        ["y", 220.8],
      ],
    ],
    [
      "sonar:TRIG",
      "esp:26",
      "trig",
      [
        ["y", 543],
        ["x", 322],
        ["y", 307.2],
      ],
    ],
    [
      "sonar:ECHO",
      "esp:27",
      "eco",
      [
        ["y", 529],
        ["x", 346],
        ["y", 316.8],
      ],
    ],
    [
      "sonar:GND",
      "esp:GND.1",
      "tierra",
      [
        ["y", 515],
        ["x", 270],
        ["y", 345.6],
      ],
    ],
  ],
  // Puntos donde se unen cables del mismo color; en los demás cruces no se tocan.
  uniones: [
    ["v33", 24, 182],
    ["v33", 24, 345.6],
    ["tierra", 111.8, 146],
    ["tierra", 270, 345.6],
  ],
  leyenda: [
    ["v33", "3V3"],
    ["tierra", "GND"],
    ["dato", "DHT22 (GPIO 25)"],
    ["sda", "SDA (GPIO 32)"],
    ["scl", "SCL (GPIO 33)"],
    ["trig", "TRIG (GPIO 26)"],
    ["eco", "ECHO (GPIO 27)"],
  ],
  notas: [
    "Todo se conecta en el lado izquierdo de la placa, el del pin 3V3.",
    "Si el DHT22 es el sensor suelto, añadir 10 kΩ entre su dato y 3V3.",
  ],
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
      // La placa dibujada aquí trae sus propios pines.
      if (pieza.pines) {
        elementos[pieza.id] = { pinInfo: pieza.pines };
        return;
      }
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
      // A 90° o 270°, el ancho en pantalla es el alto original.
      const [w, h] = pieza.giro % 180 ? [caja.height, caja.width] : [caja.width, caja.height];
      const angulo = (pieza.giro * Math.PI) / 180;
      const [dx, dy] = [pin.x - w / 2, pin.y - h / 2];
      return [
        pieza.x + w / 2 + dx * Math.cos(angulo) - dy * Math.sin(angulo),
        pieza.y + h / 2 + dx * Math.sin(angulo) + dy * Math.cos(angulo),
      ];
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
      if (pieza.html) poner(pieza.html, `left:${pieza.x}px;top:${pieza.y}px`);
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
    const uniones = (montaje.uniones ?? [])
      .map(([color, x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="${COLOR[color]}"/>`)
      .join("");
    poner(
      `<svg width="${ancho}" height="${alto}">${lineas}${nudos}${uniones}</svg>`,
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
