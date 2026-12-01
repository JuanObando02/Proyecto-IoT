/** Temperatura en el tiempo, sobre la banda del rango objetivo. */
import { RANGO_TEMPERATURA, type RangoTemperatura } from "@iot/compartido";
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { diaHora, grados, horaCorta } from "../formato";
import { textoDeRango } from "../rango";
import { dominio, type Lectura, marcas, masCercana, tramos } from "./escala";

const ALTO = 260;
const MARGEN = { izquierda: 40, derecha: 16, arriba: 14, abajo: 26 };
const UN_DIA = 24 * 3600_000;

/** Ancho disponible, para que el texto no se encoja en pantallas pequeñas. */
function useAncho() {
  const caja = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(720);
  useEffect(() => {
    if (!caja.current || typeof ResizeObserver === "undefined") return;
    const observador = new ResizeObserver(([entrada]) => {
      const medido = entrada?.contentRect.width;
      if (medido) setAncho(Math.max(260, Math.round(medido)));
    });
    observador.observe(caja.current);
    return () => observador.disconnect();
  }, []);
  return { caja, ancho };
}

/** `lecturas` en orden de tiempo y con al menos una. */
export function GraficaTemperatura({
  lecturas,
  rango = RANGO_TEMPERATURA,
}: {
  lecturas: Lectura[];
  rango?: RangoTemperatura | undefined;
}) {
  const { caja, ancho } = useAncho();
  const [elegida, setElegida] = useState<number | null>(null);

  const [minimo, maximo] = dominio(lecturas, rango);
  const inicio = lecturas[0]!.t;
  const fin = lecturas.at(-1)!.t;
  const util = ancho - MARGEN.izquierda - MARGEN.derecha;
  const x = (t: number) =>
    MARGEN.izquierda + (fin === inicio ? util / 2 : ((t - inicio) / (fin - inicio)) * util);
  const y = (valor: number) =>
    MARGEN.arriba + ((maximo - valor) / (maximo - minimo)) * (ALTO - MARGEN.arriba - MARGEN.abajo);

  const cuantas = fin === inicio ? 1 : Math.max(2, Math.min(6, Math.floor(util / 110)));
  const instantes = Array.from({ length: cuantas }, (_nada, i) =>
    cuantas === 1 ? inicio : inicio + ((fin - inicio) * i) / (cuantas - 1),
  );
  const rotulo = fin - inicio > UN_DIA ? diaHora : horaCorta;

  const ultima = lecturas.at(-1)!;
  const marcada = elegida === null ? null : (lecturas[elegida] ?? null);
  const valores = lecturas.map((l) => l.valor);

  function alMover(evento: PointerEvent<SVGSVGElement>) {
    const borde = evento.currentTarget.getBoundingClientRect();
    const posicion = ((evento.clientX - borde.left) / (borde.width || ancho)) * ancho;
    const t = inicio + ((posicion - MARGEN.izquierda) / util) * (fin - inicio);
    setElegida(masCercana(lecturas, t));
  }

  function alTeclear(evento: KeyboardEvent) {
    const salto = evento.key === "ArrowLeft" ? -1 : evento.key === "ArrowRight" ? 1 : 0;
    if (!salto) return;
    evento.preventDefault();
    const desde = elegida ?? lecturas.length - (salto < 0 ? 0 : 1);
    setElegida(Math.max(0, Math.min(lecturas.length - 1, desde + salto)));
  }

  return (
    <figure className="grafica">
      <div className="grafica-lienzo" ref={caja}>
        <svg
          viewBox={`0 0 ${ancho} ${ALTO}`}
          width="100%"
          height={ALTO}
          role="img"
          tabIndex={0}
          aria-label={
            `Temperatura: ${lecturas.length} lecturas entre ${grados(Math.min(...valores))} y ` +
            `${grados(Math.max(...valores))}. Última, ${grados(ultima.valor)}. ` +
            "Con las flechas se recorre cada lectura."
          }
          onPointerMove={alMover}
          onPointerDown={alMover}
          onPointerLeave={() => setElegida(null)}
          onBlur={() => setElegida(null)}
          onKeyDown={alTeclear}
        >
          <rect
            className="banda"
            x={MARGEN.izquierda}
            y={y(rango.maximo)}
            width={util}
            height={y(rango.minimo) - y(rango.maximo)}
          />
          {marcas(minimo, maximo).map((valor) => (
            <g key={valor}>
              <line
                className="rejilla"
                x1={MARGEN.izquierda}
                x2={ancho - MARGEN.derecha}
                y1={y(valor)}
                y2={y(valor)}
              />
              <text x={MARGEN.izquierda - 8} y={y(valor) + 4} textAnchor="end">
                {valor}°
              </text>
            </g>
          ))}
          {instantes.map((t, i) => (
            <text
              key={i}
              x={x(t)}
              y={ALTO - 6}
              textAnchor={
                cuantas === 1 ? "middle" : i === 0 ? "start" : i === cuantas - 1 ? "end" : "middle"
              }
            >
              {rotulo(t)}
            </text>
          ))}
          {tramos(lecturas).map((tramo) =>
            tramo.length > 1 ? (
              <polyline
                key={tramo[0]!.t}
                className="serie"
                points={tramo.map((l) => `${x(l.t)},${y(l.valor)}`).join(" ")}
              />
            ) : (
              <circle
                key={tramo[0]!.t}
                className="punto"
                cx={x(tramo[0]!.t)}
                cy={y(tramo[0]!.valor)}
                r={4}
              />
            ),
          )}
          {lecturas.map((l, i) =>
            l.alerta ? (
              <circle key={i} className="punto fuera" cx={x(l.t)} cy={y(l.valor)} r={4.5} />
            ) : null,
          )}
          {!ultima.alerta && (
            <circle className="punto" cx={x(ultima.t)} cy={y(ultima.valor)} r={4} />
          )}
          {marcada && (
            <g>
              <line
                className="cursor"
                x1={x(marcada.t)}
                x2={x(marcada.t)}
                y1={MARGEN.arriba}
                y2={ALTO - MARGEN.abajo}
              />
              <circle
                className={marcada.alerta ? "punto fuera" : "punto"}
                cx={x(marcada.t)}
                cy={y(marcada.valor)}
                r={6}
              />
            </g>
          )}
        </svg>
        {marcada && (
          <div
            className="burbuja"
            role="status"
            style={{
              // Del lado contrario al punto, para no taparlo.
              top: y(marcada.valor) < ALTO / 2 ? ALTO - 80 : 0,
              left: `${(x(marcada.t) / ancho) * 100}%`,
              // Se mantiene dentro del lienzo en los extremos.
              transform: `translateX(-${(x(marcada.t) / ancho) * 100}%)`,
            }}
          >
            <strong>{grados(marcada.valor)}</strong>
            <span>
              {diaHora(marcada.t)}
              {marcada.alerta ? " · fuera de rango" : ""}
            </span>
          </div>
        )}
      </div>
      <figcaption className="leyenda">
        <span>
          <i className="clave-linea" />
          Temperatura
        </span>
        <span>
          <i className="clave-fuera" />
          Fuera de rango
        </span>
        <span>
          <i className="clave-banda" />
          Rango {textoDeRango(rango)}
        </span>
      </figcaption>
    </figure>
  );
}
