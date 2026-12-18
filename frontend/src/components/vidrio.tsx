import { CSSProperties, ReactNode, RefObject, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";

/**
 * Piezas del diseño de vidrio que comparten las páginas de Propuestas, PMI y
 * Capas: encabezado, tarjetas de cifras, chips de filtro, buscador y tabla
 * que ocupa el resto de la pantalla.
 */

/** Contenedor de página: ocupa toda la pantalla en escritorio; la tabla hace scroll por dentro. */
export const paginaVidrio = "flex min-h-full w-full flex-col gap-4 p-4 pt-16 lg:h-full lg:p-5 lg:pt-5";

export function Encabezado({ antetitulo, titulo, descripcion, acciones }: {
  antetitulo: string;
  titulo: string;
  descripcion?: ReactNode;
  acciones?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-[0.7rem] font-semibold tracking-[0.16em] text-guinda/80 uppercase">{antetitulo}</p>
        <h1 className="text-[1.6rem] leading-tight font-bold tracking-tight">{titulo}</h1>
        {descripcion && <p className="text-[0.82rem] text-text/55">{descripcion}</p>}
      </div>
      {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
    </header>
  );
}

/* ---------------- Botones del encabezado ---------------- */
export const botonGuinda =
  "inline-flex items-center gap-2 rounded-full bg-gradient-to-br from-guinda to-guinda-soft px-4 py-2 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_6px_16px_-6px_rgba(105,28,50,0.6)] transition-transform hover:-translate-y-px disabled:translate-y-0 disabled:opacity-50";
export const botonVerde =
  "inline-flex items-center gap-2 rounded-full bg-gradient-to-br from-emerald-500 to-emerald-700 px-4 py-2 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_6px_16px_-6px_rgba(4,120,87,0.6)] transition-transform hover:-translate-y-px disabled:translate-y-0 disabled:opacity-50";

/* ---------------- Cifras ---------------- */
export function IconoKpi({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_6px_14px_-6px_rgba(0,0,0,0.4)] ${className}`}>
      {children}
    </span>
  );
}

export function Kpi({ etiqueta, valor, icono, gradiente, detalle }: { etiqueta: string; valor: ReactNode; icono: ReactNode; gradiente: string; detalle?: ReactNode }) {
  return (
    <div className="vidrio flex items-center justify-between gap-3 rounded-[22px] p-4">
      <div className="min-w-0">
        <p className="truncate text-[0.72rem] font-semibold tracking-wide text-text/55 uppercase">{etiqueta}</p>
        <p className="mt-0.5 truncate text-[1.7rem] leading-none font-bold tabular-nums">{valor}</p>
        {detalle && <p className="mt-1 truncate text-[0.75rem] text-text/50">{detalle}</p>}
      </div>
      <IconoKpi className={gradiente}>{icono}</IconoKpi>
    </div>
  );
}

/* ---------------- Filtros ---------------- */
export const barraFiltrosVidrio = "vidrio flex flex-col gap-3 rounded-[22px] p-3 xl:flex-row xl:items-center";
export const campoVidrio =
  "w-full rounded-full border border-white/70 bg-white/55 px-3 py-2 text-sm outline-none transition focus:border-guinda/40 focus:ring-2 focus:ring-guinda/15";

export function BuscadorVidrio({ valor, onCambio, placeholder, className = "xl:w-72" }: { valor: string; onCambio: (v: string) => void; placeholder: string; className?: string }) {
  return (
    <div className={`relative ${className}`}>
      <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-text/40" />
      <input value={valor} onChange={(e) => onCambio(e.target.value)} placeholder={placeholder} className={`${campoVidrio} pl-9`} />
    </div>
  );
}

export function GrupoChips({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-1 rounded-2xl bg-black/[0.04] p-1">{children}</div>;
}

export function Chip({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activo}
      className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[0.78rem] font-medium transition-all ${
        activo ? "vidrio-activo text-guinda-strong" : "text-text/65 hover:bg-white/50 hover:text-text"
      }`}
    >
      {children}
    </button>
  );
}

/** Interruptor pequeño con el guinda de la interfaz. */
export function InterruptorVidrio({ activo, onCambio, children }: { activo: boolean; onCambio: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-[0.82rem] text-text/70 select-none">
      <input type="checkbox" checked={activo} onChange={(e) => onCambio(e.target.checked)} className="peer sr-only" />
      <span className="relative h-5 w-9 shrink-0 rounded-full bg-black/15 transition-colors peer-checked:bg-guinda peer-focus-visible:ring-2 peer-focus-visible:ring-guinda/30 after:absolute after:top-0.5 after:left-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-4" />
      {children}
    </label>
  );
}

export function BotonLimpiar({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[0.78rem] font-medium text-guinda hover:bg-guinda/10">
      <X className="h-3.5 w-3.5" /> Limpiar
    </button>
  );
}

/* ---------------- Tabla ---------------- */
/** Tarjeta de vidrio que se estira hasta abajo; adentro va el scroll de la tabla. */
export function TablaVidrio({ children, pie, scrollRef }: { children: ReactNode; pie?: ReactNode; scrollRef?: RefObject<HTMLDivElement> }) {
  return (
    <section className="vidrio flex min-h-[320px] flex-1 flex-col overflow-hidden rounded-[22px]">
      <div ref={scrollRef} className="scroll-vidrio min-h-0 flex-1 overflow-y-auto rounded-t-[22px]">
        <table className="w-full table-fixed border-separate border-spacing-0 text-sm">{children}</table>
      </div>
      {pie}
    </section>
  );
}

export function Th({ className = "", children }: { className?: string; children?: ReactNode }) {
  return (
    <th className={`sticky top-0 z-10 border-b border-black/[0.06] bg-white/75 px-4 py-3 text-left text-[0.7rem] font-semibold tracking-wide text-text/55 uppercase backdrop-blur-md ${className}`}>
      {children}
    </th>
  );
}

export function Td({ className = "", style, children }: { className?: string; style?: CSSProperties; children?: ReactNode }) {
  return <td className={`border-b border-black/[0.05] px-4 py-3 align-middle ${className}`} style={style}>{children}</td>;
}

/** Botón redondo de la columna Acciones. */
export function botonAccion(tono: "normal" | "guinda" | "peligro" = "normal") {
  const color =
    tono === "peligro" ? "text-danger/60 hover:bg-danger/10 hover:text-danger"
    : tono === "guinda" ? "text-guinda/80 hover:bg-guinda/10 hover:text-guinda"
    : "text-text/55 hover:bg-guinda/10 hover:text-guinda";
  return `inline-flex rounded-full p-2 transition-colors ${color}`;
}

/* ---------------- Paginación ---------------- */
const TAMANOS = [25, 50, 100];

/**
 * Pagina una lista en el cliente. Vuelve a la página 1 cuando cambia algo de
 * `reiniciarCon` (los filtros; por omisión, la lista misma) y sube el scroll
 * de la tabla al cambiar de página. Si se borran registros y la página queda
 * vacía, se recorre a la última que exista.
 */
export function usePaginacion<T>(items: T[], reiniciarCon: unknown[] = [items], porPaginaInicial = 25) {
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(porPaginaInicial);
  const scrollRef = useRef<HTMLDivElement>(null);

  const totalPaginas = Math.max(1, Math.ceil(items.length / porPagina));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setPagina(1), [...reiniciarCon, porPagina]);
  const actual = Math.min(pagina, totalPaginas);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [actual]);

  const visibles = useMemo(() => items.slice((actual - 1) * porPagina, actual * porPagina), [items, actual, porPagina]);

  return { visibles, pagina: actual, setPagina, porPagina, setPorPagina, totalPaginas, total: items.length, scrollRef };
}

/** Números de página con "…" cuando son muchas: 1 … 4 5 6 … 12 */
function numeros(actual: number, total: number): (number | "…")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const s = new Set([1, total, actual - 1, actual, actual + 1].filter((n) => n >= 1 && n <= total));
  const orden = [...s].sort((a, b) => a - b);
  const out: (number | "…")[] = [];
  orden.forEach((n, i) => {
    if (i > 0 && n - orden[i - 1] > 1) out.push("…");
    out.push(n);
  });
  return out;
}

export function Paginacion({ pagina, totalPaginas, total, porPagina, setPagina, setPorPagina, nombre = "registros" }: {
  pagina: number;
  totalPaginas: number;
  total: number;
  porPagina: number;
  setPagina: (n: number) => void;
  setPorPagina: (n: number) => void;
  nombre?: string;
}) {
  if (!total) return null;
  const desde = (pagina - 1) * porPagina + 1;
  const hasta = Math.min(total, pagina * porPagina);
  const botonPagina = "inline-flex h-7 min-w-7 items-center justify-center rounded-lg px-2 text-[0.78rem] font-medium transition-colors disabled:opacity-35";
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-black/[0.06] px-4 py-2 text-[0.75rem] text-text/55">
      <span>
        Mostrando <strong className="text-text/75 tabular-nums">{desde}–{hasta}</strong> de <strong className="text-text/75 tabular-nums">{total}</strong> {nombre}
      </span>
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-1.5">
          Por página
          <select
            value={porPagina}
            onChange={(e) => setPorPagina(Number(e.target.value))}
            className="rounded-lg border border-white/70 bg-white/60 px-1.5 py-1 text-[0.78rem] text-text outline-none focus:border-guinda/40"
          >
            {TAMANOS.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        {totalPaginas > 1 && (
          <nav className="flex items-center gap-0.5" aria-label="Paginación">
            <button type="button" onClick={() => setPagina(pagina - 1)} disabled={pagina === 1} className={`${botonPagina} hover:bg-guinda/10 hover:text-guinda`} aria-label="Página anterior">
              <ChevronLeft className="h-4 w-4" />
            </button>
            {numeros(pagina, totalPaginas).map((n, i) =>
              n === "…" ? (
                <span key={`e${i}`} className="px-1 text-text/35">…</span>
              ) : (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPagina(n)}
                  aria-current={n === pagina ? "page" : undefined}
                  className={`${botonPagina} tabular-nums ${n === pagina ? "vidrio-activo font-semibold text-guinda-strong" : "text-text/65 hover:bg-white/60 hover:text-text"}`}
                >
                  {n}
                </button>
              )
            )}
            <button type="button" onClick={() => setPagina(pagina + 1)} disabled={pagina === totalPaginas} className={`${botonPagina} hover:bg-guinda/10 hover:text-guinda`} aria-label="Página siguiente">
              <ChevronRight className="h-4 w-4" />
            </button>
          </nav>
        )}
      </div>
    </div>
  );
}
