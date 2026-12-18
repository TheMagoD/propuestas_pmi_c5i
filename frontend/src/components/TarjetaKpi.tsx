import { ReactNode } from "react";
import { tarjetaKpi } from "../lib/estilos";

const TONOS = {
  ok: { borde: "border-l-ok", icono: "bg-ok/10 text-ok" },
  info: { borde: "border-l-info", icono: "bg-info/10 text-info" },
  peligro: { borde: "border-l-danger", icono: "bg-danger/10 text-danger" },
  advertencia: { borde: "border-l-warning", icono: "bg-warning/10 text-warning" },
  acento: { borde: "border-l-accent", icono: "bg-accent/10 text-accent" },
  neutro: { borde: "border-l-text-dim", icono: "bg-text-dim/10 text-text-dim" },
} as const;

export default function TarjetaKpi({ etiqueta, valor, tono, icono }: { etiqueta: string; valor: ReactNode; tono: keyof typeof TONOS; icono: ReactNode }) {
  return (
    <div className={`${tarjetaKpi} ${TONOS[tono].borde}`}>
      <div>
        <p className="text-[0.75rem] font-semibold tracking-wide text-text-dim uppercase">{etiqueta}</p>
        <p className="mt-0.5 text-[1.5rem] leading-none font-bold tabular-nums">{valor}</p>
      </div>
      <span className={`flex h-10 w-10 items-center justify-center rounded-lg ${TONOS[tono].icono}`}>{icono}</span>
    </div>
  );
}
