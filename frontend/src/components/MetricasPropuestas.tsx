import { useMemo } from "react";
import { BadgeCheck, CheckCircle2, ClipboardList, XCircle } from "lucide-react";
import { ESTADOS_PROPUESTA } from "../lib/estilos";
import type { Propuesta } from "../types";
import { IconoKpi, Kpi } from "./vidrio";

/**
 * Métricas de propuestas: activas (con su reparto por estado), viables,
 * no viables y aprobadas. La usan las pestañas "Propuestas" y "Por municipio".
 */
export default function MetricasPropuestas({ propuestas }: { propuestas: Propuesta[] }) {
  const conteo = useMemo(() => {
    const c: Record<string, number> = {};
    for (const p of propuestas) c[p.estado] = (c[p.estado] ?? 0) + 1;
    return c;
  }, [propuestas]);
  const total = propuestas.length;

  return (
    <section className="grid grid-cols-2 gap-3 xl:grid-cols-[1.6fr_1fr_1fr_1fr]">
      <div className="vidrio col-span-2 rounded-[22px] p-4 xl:col-span-1">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[0.72rem] font-semibold tracking-wide text-text/55 uppercase">Propuestas activas</p>
            <p className="mt-0.5 text-[2rem] leading-none font-bold tabular-nums">{total}</p>
          </div>
          <IconoKpi className="from-guinda to-guinda-soft"><ClipboardList className="h-5 w-5" /></IconoKpi>
        </div>
        {/* Distribución por estado */}
        <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-black/[0.06]">
          {ESTADOS_PROPUESTA.map((e) =>
            conteo[e.valor] ? (
              <span key={e.valor} title={`${e.etiqueta}: ${conteo[e.valor]}`} style={{ width: `${(conteo[e.valor] / Math.max(1, total)) * 100}%`, background: e.color }} />
            ) : null
          )}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[0.72rem] text-text/60">
          {ESTADOS_PROPUESTA.map((e) => (
            <span key={e.valor} className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full" style={{ background: e.color }} />
              {e.etiqueta} <strong className="text-text/80 tabular-nums">{conteo[e.valor] ?? 0}</strong>
            </span>
          ))}
        </div>
      </div>
      <Kpi etiqueta="Viables" valor={conteo.viable ?? 0} icono={<CheckCircle2 className="h-5 w-5" />} gradiente="from-emerald-500 to-teal-600" />
      <Kpi etiqueta="No viables" valor={conteo.no_viable ?? 0} icono={<XCircle className="h-5 w-5" />} gradiente="from-red-500 to-rose-600" />
      <Kpi etiqueta="Aprobadas" valor={conteo.aprobada ?? 0} icono={<BadgeCheck className="h-5 w-5" />} gradiente="from-violet-500 to-purple-600" />
    </section>
  );
}
