import { Cctv, MapPinned, X } from "lucide-react";
import { ESTADOS_PROPUESTA, alternarEstado } from "../../lib/estilos";
import { COLOR_PMI } from "../../lib/mapa";
import type { Propuesta } from "../../types";

interface Props {
  nombre: string;
  pmis: number;
  propuestas: Propuesta[];
  /** Estados elegidos; vacío = todas. */
  filtroEstado: string[];
  onFiltroEstado: (e: string[]) => void;
  onQuitar: () => void;
}

/**
 * Tarjeta flotante arriba al centro del mapa cuando se filtra por municipio:
 * cuántos PMI y cuántas propuestas hay ahí, y de qué estado son. Pulsar un
 * estado filtra las propuestas del mapa por ese estado.
 */
export default function ResumenMunicipio({ nombre, pmis, propuestas, filtroEstado, onFiltroEstado, onQuitar }: Props) {
  const porEstado: Record<string, number> = {};
  for (const p of propuestas) porEstado[p.estado] = (porEstado[p.estado] ?? 0) + 1;
  const estados = ESTADOS_PROPUESTA.filter((e) => porEstado[e.valor]);

  return (
    <div className="vidrio pointer-events-auto flex max-w-[min(720px,calc(100vw-2rem))] flex-wrap items-center gap-x-4 gap-y-2 rounded-[22px] px-4 py-2.5">
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-guinda to-guinda-soft text-white">
          <MapPinned className="h-4 w-4" />
        </span>
        <div className="min-w-0 leading-tight">
          <p className="text-[0.62rem] font-semibold tracking-[0.14em] text-text/50 uppercase">Municipio</p>
          <p className="truncate text-[0.92rem] font-bold">{nombre}</p>
        </div>
      </div>

      <span className="hidden h-8 w-px bg-black/10 sm:block" />

      <div className="flex items-center gap-1.5" title="PMI existentes en el municipio">
        <span className="flex h-6 w-6 items-center justify-center rounded-md text-white" style={{ background: COLOR_PMI }}>
          <Cctv className="h-3.5 w-3.5" />
        </span>
        <span className="text-[1.05rem] font-bold tabular-nums">{pmis}</span>
        <span className="text-[0.75rem] text-text/60">PMI</span>
      </div>

      <div className="flex items-center gap-1.5" title="Propuestas en el municipio">
        <span className="h-4 w-4 rotate-[-45deg] rounded-[999px_999px_999px_0] border-2 border-white bg-guinda shadow-sm" />
        <span className="text-[1.05rem] font-bold tabular-nums">{propuestas.length}</span>
        <span className="text-[0.75rem] text-text/60">propuesta{propuestas.length === 1 ? "" : "s"}</span>
      </div>

      {estados.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {estados.map((e) => {
            const activo = filtroEstado.includes(e.valor);
            return (
              <button
                key={e.valor}
                type="button"
                onClick={() => onFiltroEstado(alternarEstado(filtroEstado, e.valor))}
                title={activo ? `Quitar "${e.etiqueta}" del filtro` : `Agregar "${e.etiqueta}" al filtro`}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[0.72rem] font-semibold transition-all ${activo ? "text-white shadow-sm" : "hover:brightness-95"}`}
                style={activo ? { background: e.color } : { background: `${e.color}1f`, color: e.color }}
              >
                {!activo && <span className="h-1.5 w-1.5 rounded-full" style={{ background: e.color }} />}
                {e.etiqueta} <span className="tabular-nums">{porEstado[e.valor]}</span>
              </button>
            );
          })}
        </div>
      )}

      <button type="button" onClick={onQuitar} title="Quitar filtro de municipio" aria-label="Quitar filtro de municipio" className="ml-auto rounded-full p-1 text-text/45 transition-colors hover:bg-guinda/10 hover:text-guinda">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
