import { Icono, type NombreIcono } from "./Icono";

export type Tono = "bien" | "mal" | "aviso" | "";

const ICONOS: Record<Tono, NombreIcono> = {
  bien: "visto",
  mal: "alerta",
  aviso: "reloj",
  "": "punto",
};

/** Estado con icono y texto: nunca se distingue solo por el color. */
export function Pastilla({ tono = "", children }: { tono?: Tono; children: string }) {
  return (
    <span className={`pastilla ${tono}`}>
      <Icono nombre={ICONOS[tono]} />
      {children}
    </span>
  );
}
