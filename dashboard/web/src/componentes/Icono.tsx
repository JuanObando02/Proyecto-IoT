/** Iconos de línea, dibujados en una cuadrícula de 24. */
const TRAZOS = {
  copo: "M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M12 6l3-2.5M12 6 9 3.5M12 18l3 2.5M12 18l-3 2.5",
  resumen: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  alerta: "M12 3 2 20h20zM12 10v4M12 17v.5",
  historial: "M12 7v5l3 2M3.5 12a8.5 8.5 0 1 0 2.5-6L3 9M3 4v5h5",
  equipo: "M3 7h11v9H3zM14 10h4l3 3v3h-7M7 19a2 2 0 1 0 0-.1M17 19a2 2 0 1 0 0-.1",
  envio: "M3 7.5 12 3l9 4.5v9L12 21l-9-4.5zM3 7.5l9 4.5 9-4.5M12 12v9",
  nevera: "M6 3h12v18H6zM6 10h12M9 6v1.5M9 13v3",
  clientes:
    "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5a6.5 6.5 0 0 1 3.5 5.5",
  rechazado: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M5.7 5.7l12.6 12.6",
  salir: "M9 4H4v16h5M15 8l4 4-4 4M19 12H9",
  menu: "M4 7h16M4 12h16M4 17h16",
  ajustes: "M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4",
  visto: "M5 12.5 10 17.5 19 7",
  reloj: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3.5 2",
  punto: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6",
} as const;

export type NombreIcono = keyof typeof TRAZOS;

export function Icono({ nombre }: { nombre: NombreIcono }) {
  return (
    <svg
      className="icono"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={TRAZOS[nombre]} />
    </svg>
  );
}
