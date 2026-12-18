import { useState } from "react";
import { Cctv, ChevronDown, ChevronUp, Layers, MapPin, MapPinned, Pencil, Route, Search, Undo2, X } from "lucide-react";
import { ESTADOS_PROPUESTA, alternarEstado, chipBoton, chipBotonActivo, inputClase } from "../../lib/estilos";
import { metros } from "../../lib/formato";
import { COLOR_MUNICIPIOS, COLOR_PMI, COLOR_PMI_RESALTADO, MAPAS_BASE, type OpcionMunicipio, type Visibilidad } from "../../lib/mapa";
import ComboBusqueda from "../../components/ComboBusqueda";
import type { Capa, PmiBase, Propuesta } from "../../types";

export type Herramienta = "ninguna" | "nueva" | "trazar" | "reubicar";

interface Props {
  visibilidad: Visibilidad;
  onVisibilidad: (v: Visibilidad) => void;
  capas: Capa[];
  conteos: { pmi: number; propuestas: number; trazos: number };
  /** Estados elegidos; vacío = todas. */
  filtroEstado: string[];
  onFiltroEstado: (e: string[]) => void;
  municipios: OpcionMunicipio[];
  filtroMunicipio: string | null;
  onFiltroMunicipio: (clave: string | null) => void;
  herramienta: Herramienta;
  onHerramienta: (h: Herramienta) => void;
  pmis: PmiBase[];
  propuestas: Propuesta[];
  onIrA: (lat: number, lon: number, idPropuesta?: number, marca?: { titulo: string; subtitulo?: string }) => void;
  puntosTrazo: number;
  metrosTrazo: number;
  onTerminarTrazo: () => void;
  onDeshacerTrazo: () => void;
  onCancelarTrazo: () => void;
}

/** Panel flotante izquierdo del mapa: búsqueda, herramientas y capas. */
export default function PanelCapas(p: Props) {
  const [plegado, setPlegado] = useState(false);
  const [busqueda, setBusqueda] = useState("");

  const v = p.visibilidad;
  const set = (parcial: Partial<Visibilidad>) => p.onVisibilidad({ ...v, ...parcial });
  const setCapa = (id: number, visible: boolean) => set({ capas: { ...v.capas, [id]: visible } });
  const setTodas = (ids: number[], visible: boolean) => set({ capas: { ...v.capas, ...Object.fromEntries(ids.map((id) => [id, visible])) } });
  const activa = (c: Capa) => v.capas[c.id_capa] ?? c.visible;

  const q = busqueda.trim().toLowerCase();
  const resultados = q.length >= 2
    ? [
        ...p.propuestas
          .filter((x) => x.clave.toLowerCase().includes(q) || x.nombre.toLowerCase().includes(q))
          .slice(0, 6)
          .map((x) => ({ tipo: "Propuesta", clave: x.clave, nombre: x.nombre, lat: x.latitud, lon: x.longitud, id: x.id_propuesta })),
        ...p.pmis
          .filter((x) => x.clave.toLowerCase().includes(q) || (x.nombre ?? "").toLowerCase().includes(q))
          .slice(0, 6)
          .map((x) => ({ tipo: "PMI", clave: x.clave, nombre: x.nombre ?? "", lat: x.latitud, lon: x.longitud, id: undefined as number | undefined })),
      ]
    : [];

  const fibra = p.capas.filter((c) => c.tipo === "fibra");
  const otras = p.capas.filter((c) => c.tipo === "otra");

  return (
    <div className="pointer-events-auto flex w-[300px] max-w-[calc(100vw-2rem)] flex-col rounded-[22px] vidrio">
      {/* Búsqueda */}
      <div className="relative p-3">
        <Search className="pointer-events-none absolute top-1/2 left-6 h-4 w-4 -translate-y-1/2 text-text-dim" />
        <input
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar PMI o propuesta…"
          className={`${inputClase} w-full pl-9`}
        />
        {busqueda && (
          <button type="button" onClick={() => setBusqueda("")} aria-label="Limpiar" className="absolute top-1/2 right-6 -translate-y-1/2 text-text-dim hover:text-text">
            <X className="h-4 w-4" />
          </button>
        )}
        {resultados.length > 0 && (
          <ul className="absolute right-3 left-3 z-10 mt-1 max-h-56 overflow-y-auto rounded-2xl vidrio py-1">
            {resultados.map((r) => (
              <li key={`${r.tipo}-${r.clave}`}>
                <button
                  type="button"
                  onClick={() => {
                    p.onIrA(r.lat, r.lon, r.id, { titulo: `${r.tipo} ${r.clave}`, subtitulo: r.nombre || undefined });
                    setBusqueda("");
                  }}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-accent/10"
                >
                  <span className={`rounded px-1.5 py-0.5 text-[0.65rem] font-semibold ${r.tipo === "PMI" ? "bg-text-dim/10 text-text-dim" : "bg-accent/10 text-accent"}`}>{r.tipo}</span>
                  <span className="font-mono text-[0.72rem] text-text-dim">{r.clave}</span>
                  <span className="truncate">{r.nombre}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Herramientas */}
      <div className="border-t border-black/[0.06] px-3 py-2.5">
        <p className="mb-2 text-[0.68rem] font-semibold tracking-[0.12em] text-text-dim uppercase">Herramientas</p>
        {p.herramienta === "trazar" ? (
          <div className="rounded-lg border border-accent/30 bg-accent/5 p-2.5 text-[0.8rem]">
            <p className="font-semibold text-accent">Trazando fibra</p>
            <p className="mt-0.5 text-text-dim">
              Clic para agregar puntos; clic en una propuesta o PMI para conectar el trazo a esa cámara. Doble clic o clic en el último punto para terminar.
              Arrastra un punto para corregirlo; Ctrl+Z o Retroceso quita el último.
            </p>
            <p className="mt-1.5 font-mono text-[0.78rem]">
              {p.puntosTrazo} punto{p.puntosTrazo === 1 ? "" : "s"} · <span className="font-semibold text-text">{metros(p.metrosTrazo)}</span>
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={p.onTerminarTrazo} disabled={p.puntosTrazo < 2} className={`${chipBotonActivo} disabled:opacity-50`}>Terminar</button>
              <button type="button" onClick={p.onDeshacerTrazo} disabled={p.puntosTrazo === 0} title="Quitar el último punto (Ctrl+Z)" className={`inline-flex items-center gap-1.5 ${chipBoton} disabled:opacity-50`}>
                <Undo2 className="h-3.5 w-3.5" /> Deshacer punto
              </button>
              <button type="button" onClick={p.onCancelarTrazo} className={chipBoton}>Cancelar</button>
            </div>
          </div>
        ) : p.herramienta === "reubicar" ? (
          <div className="rounded-lg border border-warning/30 bg-warning/8 p-2.5 text-[0.8rem]">
            <p className="font-semibold text-warning-strong">Reubicando propuesta</p>
            <p className="mt-0.5 text-text-dim">Arrastra el marcador o haz clic en la nueva ubicación.</p>
            <button type="button" onClick={() => p.onHerramienta("ninguna")} className={`${chipBoton} mt-2`}>Cancelar</button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => p.onHerramienta(p.herramienta === "nueva" ? "ninguna" : "nueva")}
              className={`inline-flex items-center gap-1.5 ${p.herramienta === "nueva" ? chipBotonActivo : chipBoton}`}
            >
              <MapPin className="h-3.5 w-3.5" /> Nueva propuesta
            </button>
            <button type="button" onClick={() => p.onHerramienta("trazar")} className={`inline-flex items-center gap-1.5 ${chipBoton}`}>
              <Pencil className="h-3.5 w-3.5" /> Trazar fibra
            </button>
          </div>
        )}
        {p.herramienta === "nueva" && (
          <p className="mt-2 text-[0.78rem] text-text-dim">Haz clic en el mapa donde iría la nueva cámara.</p>
        )}
      </div>

      {/* Capas */}
      <div className="border-t border-black/[0.06]">
        <button type="button" onClick={() => setPlegado((x) => !x)} className="flex w-full items-center justify-between px-3 py-2.5 text-left">
          <span className="inline-flex items-center gap-1.5 text-[0.68rem] font-semibold tracking-[0.12em] text-text-dim uppercase">
            <Layers className="h-3.5 w-3.5" /> Capas
          </span>
          {plegado ? <ChevronDown className="h-4 w-4 text-text-dim" /> : <ChevronUp className="h-4 w-4 text-text-dim" />}
        </button>
        {!plegado && (
          <div className="scroll-vidrio max-h-[42vh] overflow-y-auto rounded-b-[22px] px-3 pb-3">
            <div className="mb-2 flex rounded-xl bg-black/[0.05] p-0.5" role="radiogroup" aria-label="Mapa base">
              {MAPAS_BASE.map((m) => {
                const activo = (v.base ?? "calles") === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="radio"
                    aria-checked={activo}
                    onClick={() => set({ base: m.id })}
                    className={`flex-1 rounded-[10px] px-2 py-1 text-[0.75rem] font-medium transition-all ${activo ? "vidrio-activo text-guinda-strong" : "text-text-dim hover:text-guinda-strong"}`}
                  >
                    {m.etiqueta}
                  </button>
                );
              })}
            </div>
            <div className="mb-2">
              <label htmlFor="filtro-municipio" className="mb-1 flex items-center gap-1.5 text-[0.72rem] font-medium text-text-dim">
                <MapPinned className="h-3.5 w-3.5" /> Municipio
              </label>
              <ComboBusqueda
                id="filtro-municipio"
                valor={p.filtroMunicipio}
                onCambio={p.onFiltroMunicipio}
                textoTodos="Todos los municipios"
                placeholder="Escribe un municipio…"
                opciones={p.municipios.map((m) => ({ valor: m.clave, etiqueta: m.nombre, detalle: String(m.pmi + m.propuestas) }))}
                claseCampo={`${inputClase} w-full py-1 text-sm`}
              />
            </div>
            <Fila activo={v.pmi} onCambio={(x) => set({ pmi: x })} color={(v.base ?? "calles") !== "calles" ? COLOR_PMI_RESALTADO : COLOR_PMI} forma="pmi" etiqueta="PMI existentes" detalle={`${p.conteos.pmi}`} />
            <Fila activo={v.propuestas} onCambio={(x) => set({ propuestas: x })} color="#171717" forma="pin" etiqueta="Propuestas" detalle={`${p.conteos.propuestas}`} />
            {v.propuestas && (
              <div className="mb-2 ml-7 flex flex-wrap gap-1">
                <button type="button" onClick={() => p.onFiltroEstado([])} className={`px-2 py-0.5 text-[0.7rem] ${!p.filtroEstado.length ? chipBotonActivo : chipBoton}`}>Todas</button>
                {ESTADOS_PROPUESTA.map((e) => (
                  <button key={e.valor} type="button" onClick={() => p.onFiltroEstado(alternarEstado(p.filtroEstado, e.valor))} className={`px-2 py-0.5 text-[0.7rem] ${p.filtroEstado.includes(e.valor) ? chipBotonActivo : chipBoton}`}>
                    {e.etiqueta}
                  </button>
                ))}
              </div>
            )}
            <Fila activo={v.trazos} onCambio={(x) => set({ trazos: x })} color="#0f766e" forma="linea" etiqueta="Trazos de fibra (propios)" detalle={`${p.conteos.trazos}`} />
            <Fila activo={v.municipios} onCambio={(x) => set({ municipios: x })} color={COLOR_MUNICIPIOS} forma="borde" etiqueta="Límites municipales" />

            <GrupoPlegable id="fibra" titulo="Fibra óptica importada" icono={<Route className="h-3.5 w-3.5" />} capas={fibra} activa={activa} onTodas={setTodas}>
              {fibra.map((c) => (
                <Fila key={c.id_capa} activo={activa(c)} onCambio={(x) => setCapa(c.id_capa, x)} color={c.color} forma="linea" etiqueta={c.nombre} detalle={c.longitud_m ? metros(c.longitud_m) : `${c.total_elementos}`} />
              ))}
            </GrupoPlegable>
            {/* Las capas de calor de incidentes van en el panel de Incidentes. */}
            <GrupoPlegable id="otras" titulo="Otras capas" icono={<Layers className="h-3.5 w-3.5" />} capas={otras} activa={activa} onTodas={setTodas}>
              {otras.map((c) => (
                <Fila key={c.id_capa} activo={activa(c)} onCambio={(x) => setCapa(c.id_capa, x)} color={c.color} forma="punto" etiqueta={c.nombre} detalle={`${c.total_elementos}`} />
              ))}
            </GrupoPlegable>
          </div>
        )}
      </div>
    </div>
  );
}

const CLAVE_PLEGADO = "rutaspmi.grupoCapas.";

function leerPlegado(id: string): boolean {
  try {
    const x = localStorage.getItem(CLAVE_PLEGADO + id);
    return x === null ? true : x === "1"; // de inicio plegado, para que la lista sea corta
  } catch {
    return true;
  }
}

/**
 * Grupo de capas importadas que se pliega/despliega (se recuerda en este
 * navegador). Plegado enseña cuántas están prendidas; la casilla del
 * encabezado prende o apaga todas las del grupo.
 */
export function GrupoPlegable({
  id, titulo, icono, capas, activa, onTodas, children,
}: {
  id: string;
  titulo: string;
  icono: React.ReactNode;
  capas: Capa[];
  activa: (c: Capa) => boolean;
  onTodas: (ids: number[], visible: boolean) => void;
  children: React.ReactNode;
}) {
  const [plegado, setPlegado] = useState(() => leerPlegado(id));
  if (!capas.length) return null;

  const prendidas = capas.filter(activa).length;
  const todas = prendidas === capas.length;

  function alternar() {
    setPlegado((x) => {
      try { localStorage.setItem(CLAVE_PLEGADO + id, x ? "0" : "1"); } catch { /* sin almacenamiento */ }
      return !x;
    });
  }

  return (
    <div className="mt-2">
      <div className="flex items-center gap-1.5 rounded-xl px-1.5 py-1 hover:bg-white/50">
        <input
          type="checkbox"
          checked={todas}
          ref={(el) => { if (el) el.indeterminate = prendidas > 0 && !todas; }}
          onChange={() => onTodas(capas.map((c) => c.id_capa), !todas)}
          title={todas ? "Apagar todas" : "Prender todas"}
          aria-label={`${todas ? "Apagar" : "Prender"} todas: ${titulo}`}
          className="h-4 w-4 accent-accent"
        />
        <button type="button" onClick={alternar} aria-expanded={!plegado} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
          <span className="inline-flex min-w-0 flex-1 items-center gap-1.5 text-[0.68rem] font-semibold tracking-[0.1em] text-text-dim uppercase">
            {icono} <span className="truncate">{titulo}</span>
          </span>
          <span className="shrink-0 font-mono text-[0.7rem] text-text-dim">{prendidas}/{capas.length}</span>
          {plegado ? <ChevronDown className="h-4 w-4 shrink-0 text-text-dim" /> : <ChevronUp className="h-4 w-4 shrink-0 text-text-dim" />}
        </button>
      </div>
      {!plegado && <div className="ml-3 border-l border-black/[0.06] pl-1">{children}</div>}
    </div>
  );
}

export function Fila({
  activo, onCambio, color, forma, etiqueta, detalle,
}: {
  activo: boolean;
  onCambio: (v: boolean) => void;
  color: string;
  forma: "punto" | "pmi" | "pin" | "linea" | "borde" | "calor";
  etiqueta: string;
  detalle?: string;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 rounded-xl px-1.5 py-1.5 hover:bg-white/50">
      <input type="checkbox" checked={activo} onChange={(e) => onCambio(e.target.checked)} className="h-4 w-4 accent-accent" />
      <Simbolo color={color} forma={forma} />
      <span className="min-w-0 flex-1 truncate text-sm">{etiqueta}</span>
      {detalle && <span className="shrink-0 font-mono text-[0.7rem] text-text-dim">{detalle}</span>}
    </label>
  );
}

function Simbolo({ color, forma }: { color: string; forma: "punto" | "pmi" | "pin" | "linea" | "borde" | "calor" }) {
  if (forma === "pmi") return <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px]" style={{ background: color }}><Cctv className="h-2.5 w-2.5" style={{ color: color === COLOR_PMI_RESALTADO ? "#422006" : "#fff" }} strokeWidth={2.5} /></span>;
  if (forma === "linea") return <span className="h-0.5 w-5 shrink-0 rounded" style={{ background: color }} />;
  if (forma === "borde") return <span className="h-3.5 w-5 shrink-0 rounded-sm border border-dashed" style={{ borderColor: color }} />;
  if (forma === "calor") return <span className="h-3.5 w-5 shrink-0 rounded-full" style={{ background: `radial-gradient(${color}, transparent 70%)` }} />;
  if (forma === "pin") return <span className="h-3.5 w-3.5 shrink-0 rotate-[-45deg] rounded-[999px_999px_999px_0] border border-white" style={{ background: color }} />;
  return <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-white" style={{ background: color, boxShadow: "0 0 0 1px rgba(0,0,0,.25)" }} />;
}
