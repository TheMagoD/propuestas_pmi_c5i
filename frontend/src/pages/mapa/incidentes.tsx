import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet.heat";
import { useMap } from "react-leaflet";
import { CalendarRange, ChevronDown, ChevronUp, Flame, Loader2, RefreshCw, Siren, Trash2, Upload } from "lucide-react";
import api, { mensajeDeError } from "../../api/axios";
import { inputClase } from "../../lib/estilos";
import type { Capa, CategoriaIncidentes, MapaIncidentes, PuntoIncidente } from "../../types";
import { Fila, GrupoPlegable } from "./PanelCapas";

/* ======================= Qué se ve (se recuerda en el navegador) ======================= */

export interface VisIncidentes {
  /** Interruptor general: si está apagado no se dibuja nada de incidentes. */
  mostrar: boolean;
  /** Panel desplegado u oculto. */
  abierto: boolean;
  /** Calor por sección (clave: título de la sección). */
  calor: Record<string, boolean>;
  /** Categorías (clave: "sección|categoría"). Sin clave = lo que dice el archivo. */
  categorias: Record<string, boolean>;
  desde: string; // YYYY-MM-DD o ""
  hasta: string;
}

const CLAVE = "rutaspmi.incidentes";

export function leerVisIncidentes(): VisIncidentes {
  const base: VisIncidentes = { mostrar: false, abierto: true, calor: {}, categorias: {}, desde: "", hasta: "" };
  try {
    const v = localStorage.getItem(CLAVE);
    return v ? { ...base, ...JSON.parse(v) } : base;
  } catch {
    return base;
  }
}

export function guardarVisIncidentes(v: VisIncidentes) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(v));
  } catch {
    /* solo se pierde la preferencia */
  }
}

const claveCat = (seccion: string, cat: CategoriaIncidentes) => `${seccion}|${cat.texto}`;
const catVisible = (v: VisIncidentes, seccion: string, cat: CategoriaIncidentes) => v.categorias[claveCat(seccion, cat)] ?? cat.on;
const PANE_PUNTOS = "puntosIncidentes";

// Un solo mapa de calor para todo (066 + 089 juntos); prendido por omisión.
const CALOR_UNICO = "todos";
const calorVisible = (v: VisIncidentes) => v.calor[CALOR_UNICO] ?? true;

interface CategoriaUnida {
  seccion: string;
  cat: CategoriaIncidentes;
}

/**
 * El archivo viene en secciones (Incidentes 066, Denuncias 089); aquí se
 * muestran juntas: una sola lista de categorías (las de más puntos arriba,
 * las que no entran al calor al final) y un solo mapa de calor.
 */
function useUnificado(mapa: MapaIncidentes | null) {
  return useMemo(() => {
    if (!mapa) return { categorias: [] as CategoriaUnida[], calor: null };
    const categorias = mapa.datos.secciones
      .flatMap((s) => s.categorias.map((cat) => ({ seccion: s.titulo, cat })))
      .sort((a, b) => Number(b.cat.enCalor) - Number(a.cat.enCalor) || b.cat.puntos.length - a.cat.puntos.length);
    // Opciones del calor: las de la primera sección que lo tenga (en el original, 066).
    const calor = mapa.datos.secciones.find((s) => s.calor)?.calor ?? null;
    return { categorias, calor };
  }, [mapa]);
}

/** Los puntos de cada categoría que pasan el filtro de fechas. */
function useFiltrados(mapa: MapaIncidentes | null, desde: string, hasta: string) {
  return useMemo(() => {
    const r = new Map<CategoriaIncidentes, PuntoIncidente[]>();
    if (!mapa) return r;
    const iFecha = mapa.datos.campos.indexOf("Fecha");
    const filtrar = iFecha >= 0 && (desde || hasta);
    for (const s of mapa.datos.secciones) {
      for (const c of s.categorias) {
        r.set(
          c,
          !filtrar
            ? c.puntos
            : c.puntos.filter((p) => {
                const f = (p[4 + iFecha] as string | null) ?? "";
                return (!desde || f >= desde) && (!hasta || f <= hasta);
              })
        );
      }
    }
    return r;
  }, [mapa, desde, hasta]);
}

/* ======================= Capa en el mapa ======================= */

/**
 * Dibuja los puntos (círculos, como en el mapa original) y UN solo mapa de
 * calor con todo junto (066 y 089). El calor sale de los puntos de los tipos
 * prendidos que entran al calor, así que también respeta el filtro de fechas.
 */
export function CapaIncidentes({ mapa, vis, interactivo }: { mapa: MapaIncidentes; vis: VisIncidentes; interactivo: boolean }) {
  const map = useMap();
  const filtrados = useFiltrados(mapa, vis.desde, vis.hasta);
  const unificado = useUnificado(mapa);
  // Un solo renderer de canvas (miles de círculos sin trabar el mapa) en un
  // pane propio, encima del calor (que leaflet.heat siempre pone en
  // overlayPane, z 400) y debajo de PMI y propuestas (markerPane, z 600).
  const renderer = useRef<L.Canvas | null>(null);
  if (!map.getPane(PANE_PUNTOS)) map.createPane(PANE_PUNTOS).style.zIndex = "450";
  renderer.current ??= L.canvas({ padding: 0.3, pane: PANE_PUNTOS });

  useEffect(() => {
    const grupo = L.layerGroup();
    const { campos, titulos } = mapa.datos;
    const puntosCalor: [number, number][] = [];

    // Al revés: las categorías grandes quedan abajo y las chicas encima, visibles.
    for (const { seccion, cat: c } of [...unificado.categorias].reverse()) {
      if (!catVisible(vis, seccion, c)) continue;
      for (const p of filtrados.get(c) ?? []) {
        L.circleMarker([p[0], p[1]], {
          renderer: renderer.current!,
          pane: PANE_PUNTOS,
          radius: c.radio,
          color: c.borde,
          weight: c.grosor,
          fillColor: p[3] ?? c.color,
          fillOpacity: c.opacidad,
          interactive: interactivo,
          bubblingMouseEvents: false,
        })
          .bindPopup(() => htmlPopup(titulos[p[2]] || c.texto, campos, p), { maxWidth: 290 })
          .addTo(grupo);
        if (c.enCalor) puntosCalor.push([p[0], p[1]]);
      }
    }

    const calor = unificado.calor;
    if (calor && calorVisible(vis) && puntosCalor.length) {
      // Un solo calor con todo lo prendido. Mismas opciones que el mapa
      // original (gradiente por omisión: azul → rojo). Va debajo de los puntos.
      const capaCalor = (L as any).heatLayer(puntosCalor, {
        radius: calor.radio, blur: calor.desenfoque, minOpacity: calor.opacidadMin, maxZoom: calor.maxZoom,
      });
      capaCalor.addTo(map);
      grupo.addTo(map);
      return () => {
        grupo.remove();
        capaCalor.remove();
      };
    }

    grupo.addTo(map);
    return () => {
      grupo.remove();
    };
  }, [map, mapa, vis, filtrados, unificado, interactivo]);

  return null;
}

function htmlPopup(titulo: string, campos: string[], p: PuntoIncidente) {
  const filas = campos
    .map((k, i) => [k, p[4 + i]] as const)
    .filter(([, v]) => v)
    .map(([k, v]) => `<div><span style="color:#6b7280">${esc(k)}:</span> ${esc(String(v))}</div>`)
    .join("");
  return `<div style="font-size:12px;line-height:1.5"><div style="font-weight:700;margin-bottom:2px">${esc(titulo)}</div>${filas}</div>`;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/* ======================= Panel ======================= */

interface PanelProps {
  mapa: MapaIncidentes | null;
  cargando: boolean;
  vis: VisIncidentes;
  onVis: (v: VisIncidentes) => void;
  onRecargar: () => void;
  /** Capas de calor importadas desde Capas (KMZ/CSV de tipo "incidentes"). */
  capasCalor: Capa[];
  capaVisible: (c: Capa) => boolean;
  onCapa: (id: number, visible: boolean) => void;
}

/** Panel propio de incidentes, aparte del de capas y herramientas. Se pliega. */
export function PanelIncidentes(p: PanelProps) {
  const { mapa, vis } = p;
  const set = (parcial: Partial<VisIncidentes>) => p.onVis({ ...vis, ...parcial });
  const filtrados = useFiltrados(mapa, vis.desde, vis.hasta);
  const archivoRef = useRef<HTMLInputElement>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");

  // Rango de fechas que trae el archivo, para el filtro.
  const rango = useMemo(() => {
    if (!mapa) return null;
    const i = mapa.datos.campos.indexOf("Fecha");
    if (i < 0) return null;
    let min = "";
    let max = "";
    for (const s of mapa.datos.secciones)
      for (const c of s.categorias)
        for (const pt of c.puntos) {
          const f = pt[4 + i] as string | null;
          if (!f) continue;
          if (!min || f < min) min = f;
          if (!max || f > max) max = f;
        }
    return min ? { min, max } : null;
  }, [mapa]);

  async function subir(archivo: File) {
    setSubiendo(true);
    setError("");
    setAviso("");
    try {
      const fd = new FormData();
      fd.append("archivo", archivo);
      const { data } = await api.post("/incidentes/importar", fd);
      setAviso(`Cargado: ${Number(data.data.meta.total).toLocaleString("es-MX")} incidentes.`);
      p.onRecargar();
      p.onVis({ ...vis, mostrar: true, abierto: true });
    } catch (e) {
      setError(mensajeDeError(e, "No se pudo cargar el archivo"));
    } finally {
      setSubiendo(false);
      if (archivoRef.current) archivoRef.current.value = "";
    }
  }

  async function quitar() {
    if (!confirm("¿Quitar el mapa de incidentes del sistema? Se puede volver a cargar el .html cuando quieras.")) return;
    try {
      await api.delete("/incidentes");
      p.onRecargar();
    } catch (e) {
      setError(mensajeDeError(e, "No se pudo quitar"));
    }
  }

  const unificado = useUnificado(mapa);
  const visiblesTotal = unificado.categorias.reduce(
    (t, { seccion, cat }) => t + (catVisible(vis, seccion, cat) ? filtrados.get(cat)?.length ?? 0 : 0),
    0
  );
  const todos = (on: boolean) =>
    set({ categorias: { ...vis.categorias, ...Object.fromEntries(unificado.categorias.map(({ seccion, cat }) => [claveCat(seccion, cat), on])) } });

  return (
    <div className="pointer-events-auto flex min-h-0 w-[300px] max-w-[calc(100vw-2rem)] flex-col rounded-[22px] vidrio">
      {/* Encabezado: plegar / desplegar */}
      <div className="flex items-center gap-2 px-3 py-2.5">
        <button type="button" onClick={() => set({ abierto: !vis.abierto })} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-red-500 to-orange-500 text-white">
            <Siren className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-[0.68rem] font-semibold tracking-[0.12em] text-text-dim uppercase">Incidentes</span>
            <span className="block truncate text-[0.78rem] text-text">
              {mapa ? `${mapa.datos.titulo}${mapa.datos.periodo ? ` · ${mapa.datos.periodo}` : ""}` : p.cargando ? "Cargando…" : "Sin mapa cargado"}
            </span>
          </span>
        </button>
        {mapa && (
          <label className="inline-flex shrink-0 cursor-pointer items-center" title={vis.mostrar ? "Ocultar incidentes del mapa" : "Mostrar incidentes en el mapa"}>
            <input type="checkbox" checked={vis.mostrar} onChange={(e) => set({ mostrar: e.target.checked })} className="peer sr-only" />
            <span className="relative h-5 w-9 rounded-full bg-black/15 transition-colors peer-checked:bg-guinda after:absolute after:top-0.5 after:left-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-4" />
          </label>
        )}
        <button type="button" onClick={() => set({ abierto: !vis.abierto })} aria-label={vis.abierto ? "Ocultar panel" : "Mostrar panel"} className="shrink-0 text-text-dim hover:text-text">
          {vis.abierto ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>

      {vis.abierto && (
        <div className="scroll-vidrio max-h-[32vh] min-h-0 overflow-y-auto rounded-b-[22px] border-t border-black/[0.06] px-3 pt-2 pb-3">
          {error && <p className="mb-2 rounded-lg bg-red-500/10 px-2.5 py-1.5 text-[0.75rem] text-red-700">{error}</p>}
          {aviso && <p className="mb-2 rounded-lg bg-emerald-500/10 px-2.5 py-1.5 text-[0.75rem] text-emerald-700">{aviso}</p>}

          {!mapa && !p.cargando && (
            <p className="mb-2 text-[0.78rem] text-text-dim">
              Carga el mapa de incidentes (.html) para ver los puntos y el mapa de calor aquí.
            </p>
          )}

          {mapa && (
            <div className={vis.mostrar ? "" : "pointer-events-none opacity-45"}>
              {/* Fechas */}
              {rango && (
                <div className="mb-2">
                  <p className="mb-1 flex items-center gap-1.5 text-[0.72rem] font-medium text-text-dim">
                    <CalendarRange className="h-3.5 w-3.5" /> Fechas
                    {(vis.desde || vis.hasta) && (
                      <button type="button" onClick={() => set({ desde: "", hasta: "" })} className="ml-auto text-[0.7rem] text-guinda hover:underline">
                        Todas
                      </button>
                    )}
                  </p>
                  <div className="flex items-center gap-1.5">
                    <input type="date" value={vis.desde} min={rango.min} max={vis.hasta || rango.max} onChange={(e) => set({ desde: e.target.value })} className={`${inputClase} w-full px-2 py-1 text-[0.75rem]`} aria-label="Desde" />
                    <span className="text-text-dim">–</span>
                    <input type="date" value={vis.hasta} min={vis.desde || rango.min} max={rango.max} onChange={(e) => set({ hasta: e.target.value })} className={`${inputClase} w-full px-2 py-1 text-[0.75rem]`} aria-label="Hasta" />
                  </div>
                </div>
              )}

              {/* Todo junto: un calor y una sola lista de tipos (066 y 089). */}
              <section className="border-t border-black/[0.06] pt-2">
                <div className="mb-1 flex items-baseline gap-2">
                  <p className="text-[0.68rem] font-semibold tracking-[0.1em] text-text-dim uppercase">Tipos</p>
                  <span className="ml-auto flex gap-2 text-[0.7rem]">
                    <button type="button" onClick={() => todos(true)} className="text-guinda hover:underline">Todos</button>
                    <button type="button" onClick={() => todos(false)} className="text-guinda hover:underline">Ninguno</button>
                  </span>
                </div>
                {unificado.calor && (
                  <label className="flex cursor-pointer items-center gap-2.5 rounded-xl px-1.5 py-1.5 hover:bg-white/50">
                    <input type="checkbox" checked={calorVisible(vis)} onChange={(e) => set({ calor: { ...vis.calor, [CALOR_UNICO]: e.target.checked } })} className="h-4 w-4 accent-accent" />
                    <span className="h-2 w-5 shrink-0 rounded-full" style={{ background: "linear-gradient(90deg,#3b82f6,#22c55e,#facc15,#ef4444)" }} />
                    <span className="min-w-0 flex-1 truncate text-sm">Mapa de calor</span>
                    <Flame className="h-3.5 w-3.5 text-orange-500" />
                  </label>
                )}
                {unificado.categorias.map(({ seccion, cat: c }) => (
                  <label key={claveCat(seccion, c)} className="flex cursor-pointer items-center gap-2.5 rounded-xl px-1.5 py-1.5 hover:bg-white/50">
                    <input
                      type="checkbox"
                      checked={catVisible(vis, seccion, c)}
                      onChange={(e) => set({ categorias: { ...vis.categorias, [claveCat(seccion, c)]: e.target.checked } })}
                      className="h-4 w-4 accent-accent"
                    />
                    <span
                      className="shrink-0 rounded-full"
                      style={{
                        width: c.tipo === "denuncia" ? 12 : 10,
                        height: c.tipo === "denuncia" ? 12 : 10,
                        background: c.color,
                        border: `${c.tipo === "denuncia" ? 1.5 : 1}px solid ${c.tipo === "denuncia" ? c.borde : "rgba(0,0,0,.2)"}`,
                      }}
                    />
                    <span className="min-w-0 flex-1 truncate text-sm" title={c.texto + (c.enCalor ? "" : " (no entra al mapa de calor)")}>{c.texto}</span>
                    <span className="shrink-0 font-mono text-[0.7rem] text-text-dim">{(filtrados.get(c)?.length ?? 0).toLocaleString("es-MX")}</span>
                  </label>
                ))}
              </section>

              {mapa.datos.nota && <p className="mt-2 text-[0.7rem] leading-snug text-text-dim">{mapa.datos.nota}</p>}
              <p className="mt-1 text-[0.7rem] text-text-dim">
                En el mapa: <strong className="text-text">{visiblesTotal.toLocaleString("es-MX")}</strong> puntos
              </p>
            </div>
          )}

          {/* Capas de calor importadas desde la sección Capas (KMZ/CSV) */}
          {p.capasCalor.length > 0 && (
            <div className="mt-2 border-t border-black/[0.06] pt-1">
              <GrupoPlegable
                id="calor"
                titulo="Capas de calor (KMZ/CSV)"
                icono={<Flame className="h-3.5 w-3.5" />}
                capas={p.capasCalor}
                activa={p.capaVisible}
                onTodas={(ids, x) => ids.forEach((id) => p.onCapa(id, x))}
              >
                {p.capasCalor.map((c) => (
                  <Fila key={c.id_capa} activo={p.capaVisible(c)} onCambio={(x) => p.onCapa(c.id_capa, x)} color={c.color} forma="calor" etiqueta={c.nombre} detalle={`${c.total_elementos} pts`} />
                ))}
              </GrupoPlegable>
            </div>
          )}

          {/* Cargar / reemplazar / quitar */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input ref={archivoRef} type="file" accept=".html,.htm,text/html" className="hidden" onChange={(e) => e.target.files?.[0] && subir(e.target.files[0])} />
            <button
              type="button"
              disabled={subiendo}
              onClick={() => archivoRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-full bg-guinda/10 px-3 py-1.5 text-[0.75rem] font-semibold text-guinda transition-colors hover:bg-guinda/20 disabled:opacity-50"
            >
              {subiendo ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : mapa ? <RefreshCw className="h-3.5 w-3.5" /> : <Upload className="h-3.5 w-3.5" />}
              {subiendo ? "Cargando…" : mapa ? "Reemplazar .html" : "Cargar mapa (.html)"}
            </button>
            {mapa && (
              <button type="button" onClick={quitar} title="Quitar el mapa de incidentes" className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[0.75rem] text-text-dim transition-colors hover:bg-red-500/10 hover:text-red-700">
                <Trash2 className="h-3.5 w-3.5" /> Quitar
              </button>
            )}
          </div>
          {mapa && (
            <p className="mt-1.5 truncate text-[0.68rem] text-text-dim" title={mapa.meta.archivo ?? ""}>
              {mapa.meta.archivo} · cargado {mapa.meta.cargado_en.slice(0, 10)}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
