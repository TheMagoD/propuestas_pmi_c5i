import { ReactNode, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronRight, FileSpreadsheet, Loader2, Search } from "lucide-react";
import * as XLSX from "xlsx";
import api, { mensajeDeError } from "../../api/axios";
import MetricasPropuestas from "../../components/MetricasPropuestas";
import { Chip, Paginacion, usePaginacion } from "../../components/vidrio";
import { ESTADOS_PROPUESTA } from "../../lib/estilos";
import { COLOR_PMI, SIN_MUNICIPIO } from "../../lib/mapa";
import type { PmiBase, Propuesta } from "../../types";

interface Fila {
  clave: string;
  nombre: string;
  pmi: number;
  propuestas: number;
  porEstado: Record<string, number>;
  total: number;
}

type Orden = "nombre" | "pmi" | "propuestas" | "total";

const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const COLOR_PROPUESTAS = "#9f2241";
const ANIO_ACTUAL = new Date().getFullYear();
// Años que se pueden elegir para el límite: dos atrás y tres adelante.
const ANIOS = Array.from({ length: 6 }, (_, i) => ANIO_ACTUAL - 2 + i);

/**
 * Cuántos PMI existentes y cuántas propuestas hay en cada municipio. Solo
 * lista los municipios que tienen al menos uno de los dos. Al pulsar un
 * municipio se ven sus propuestas en la otra pestaña.
 */
export default function ConteoMunicipios({ pmis, propuestas, cargando, onVerPropuestas }: {
  pmis: PmiBase[];
  propuestas: Propuesta[];
  cargando: boolean;
  onVerPropuestas: (claveMunicipio: string) => void;
}) {
  const [busqueda, setBusqueda] = useState("");
  const [orden, setOrden] = useState<Orden>("total");
  const [desc, setDesc] = useState(true);
  // Tipos (estados) de propuesta que se cuentan; vacío = todos.
  const [estados, setEstados] = useState<Set<string>>(new Set());
  // Límite de PMI por municipio para el año elegido (lo escribe el usuario).
  const [anio, setAnio] = useState(ANIO_ACTUAL);
  const [limites, setLimites] = useState<Record<string, number>>({});
  const [errorLimites, setErrorLimites] = useState("");
  // Con un filtro de estado, la proporción muestra solo esas propuestas: mezclar
  // los PMI existentes con un subconjunto de propuestas confunde. Y la tabla
  // solo lista los municipios que tienen alguna de esas propuestas.
  const filtrado = estados.size > 0;

  useEffect(() => {
    let vigente = true;
    setLimites({});
    api
      .get(`/municipios/limites?anio=${anio}`)
      .then((r) => vigente && (setLimites(r.data.data), setErrorLimites("")))
      .catch((e) => vigente && setErrorLimites(mensajeDeError(e, "No se pudieron cargar los límites")));
    return () => {
      vigente = false;
    };
  }, [anio]);

  async function guardarLimite(clave: string, limite: number | null) {
    await api.put(`/municipios/${clave}/limites/${anio}`, { limite });
    setLimites((l) => {
      const n = { ...l };
      if (limite === null) delete n[clave];
      else n[clave] = limite;
      return n;
    });
  }

  const propuestasContadas = useMemo(
    () => (estados.size ? propuestas.filter((p) => estados.has(p.estado)) : propuestas),
    [propuestas, estados]
  );
  const conteoEstados = useMemo(() => {
    const c: Record<string, number> = {};
    for (const p of propuestas) c[p.estado] = (c[p.estado] ?? 0) + 1;
    return c;
  }, [propuestas]);

  function alternarEstado(e: string) {
    setEstados((s) => {
      const n = new Set(s);
      if (n.has(e)) n.delete(e);
      else n.add(e);
      return n;
    });
  }

  const filas = useMemo(() => {
    const m = new Map<string, Fila>();
    const fila = (clave: string | null, nombre: string | null) => {
      const k = clave ?? SIN_MUNICIPIO;
      let f = m.get(k);
      if (!f) m.set(k, (f = { clave: k, nombre: clave ? nombre ?? clave : "Sin municipio", pmi: 0, propuestas: 0, porEstado: {}, total: 0 }));
      return f;
    };
    for (const p of pmis) {
      const f = fila(p.municipio_clave, p.municipio_nombre);
      f.pmi++;
      f.total++;
    }
    for (const p of propuestasContadas) {
      const f = fila(p.municipio_clave, p.municipio_nombre);
      f.propuestas++;
      f.total++;
      f.porEstado[p.estado] = (f.porEstado[p.estado] ?? 0) + 1;
    }
    return [...m.values()];
  }, [pmis, propuestasContadas]);

  const visibles = useMemo(() => {
    const q = normalizar(busqueda.trim());
    const lista = filas.filter((f) => (!q || normalizar(f.nombre).includes(q)) && (!filtrado || f.propuestas > 0));
    const signo = desc ? -1 : 1;
    return [...lista].sort((a, b) => {
      if (a.clave === SIN_MUNICIPIO) return 1;
      if (b.clave === SIN_MUNICIPIO) return -1;
      if (orden === "nombre") return signo * a.nombre.localeCompare(b.nombre, "es");
      return signo * (a[orden] - b[orden]) || a.nombre.localeCompare(b.nombre, "es");
    });
  }, [filas, busqueda, orden, desc, filtrado]);

  const totales = useMemo(
    () => visibles.reduce((t, f) => ({ pmi: t.pmi + f.pmi, propuestas: t.propuestas + f.propuestas, total: t.total + f.total }), { pmi: 0, propuestas: 0, total: 0 }),
    [visibles]
  );
  // Lo que mide la barra de proporción: con filtro, solo las propuestas.
  const enBarra = (f: Fila) => (filtrado ? f.propuestas : f.total);
  const maximo = Math.max(1, ...visibles.map(enBarra));
  const totalLimites = visibles.reduce((s, f) => s + (limites[f.clave] ?? 0), 0);
  const pag = usePaginacion(visibles);

  function ordenarPor(o: Orden) {
    if (orden === o) setDesc((d) => !d);
    else {
      setOrden(o);
      setDesc(o !== "nombre");
    }
  }

  function exportar() {
    const datos = visibles.map((f) => ({
      Municipio: f.nombre,
      "PMI existentes": f.pmi,
      [`Límite de PMI ${anio}`]: limites[f.clave] ?? "",
      Propuestas: f.propuestas,
      ...Object.fromEntries(ESTADOS_PROPUESTA.map((e) => [`Propuestas ${e.etiqueta.toLowerCase()}`, f.porEstado[e.valor] ?? 0])),
      Total: f.total,
    }));
    datos.push({ Municipio: "TOTAL", "PMI existentes": totales.pmi, [`Límite de PMI ${anio}`]: totalLimites, Propuestas: totales.propuestas, ...Object.fromEntries(ESTADOS_PROPUESTA.map((e) => [`Propuestas ${e.etiqueta.toLowerCase()}`, visibles.reduce((s, f) => s + (f.porEstado[e.valor] ?? 0), 0)])), Total: totales.total });
    const ws = XLSX.utils.json_to_sheet(datos);
    ws["!cols"] = [{ wch: 34 }, ...Object.keys(datos[0] ?? {}).slice(1).map(() => ({ wch: 16 }))];
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, ws, "Por municipio");
    XLSX.writeFile(libro, `pmi-y-propuestas-por-municipio-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  return (
    <>
      {/* Resumen */}
      <MetricasPropuestas propuestas={propuestas} />

      {/* Barra */}
      <section className="vidrio flex flex-wrap items-center gap-3 rounded-[22px] p-3">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-text/40" />
          <input
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar municipio…"
            className="w-full rounded-full border border-white/70 bg-white/55 py-2 pr-3 pl-9 text-sm outline-none transition focus:border-guinda/40 focus:ring-2 focus:ring-guinda/15"
          />
        </div>
        <div className="flex flex-wrap gap-1 rounded-2xl bg-black/[0.04] p-1">
          <Chip activo={estados.size === 0} onClick={() => setEstados(new Set())}>Todas <span className="tabular-nums opacity-60">{propuestas.length}</span></Chip>
          {ESTADOS_PROPUESTA.map((e) => (
            <Chip key={e.valor} activo={estados.has(e.valor)} onClick={() => alternarEstado(e.valor)}>
              <span className="h-2 w-2 rounded-full" style={{ background: e.color }} />
              {e.etiqueta} <span className="tabular-nums opacity-60">{conteoEstados[e.valor] ?? 0}</span>
            </Chip>
          ))}
        </div>
        <label className="inline-flex items-center gap-2 text-[0.82rem] text-text/70">
          Límite del año
          <select
            value={anio}
            onChange={(e) => setAnio(Number(e.target.value))}
            className="rounded-full border border-white/70 bg-white/55 px-3 py-1.5 text-sm font-semibold outline-none focus:border-guinda/40 focus:ring-2 focus:ring-guinda/15"
          >
            {ANIOS.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        {errorLimites && <span className="text-[0.78rem] text-red-600">{errorLimites}</span>}
        <button
          type="button"
          onClick={exportar}
          disabled={!visibles.length}
          className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-emerald-600/10 px-3.5 py-2 text-[0.8rem] font-semibold text-emerald-700 transition-colors hover:bg-emerald-600/20 disabled:opacity-40"
        >
          <FileSpreadsheet className="h-4 w-4" /> Excel
        </button>
      </section>

      {/* Tabla */}
      <section className="vidrio flex min-h-[320px] flex-1 flex-col overflow-hidden rounded-[22px]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-black/[0.06] px-4 py-2 text-[0.72rem] text-text/60">
          <span className="font-semibold tracking-wide uppercase">Proporción:</span>
          {!filtrado && <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: COLOR_PMI }} /> PMI existentes</span>}
          {ESTADOS_PROPUESTA.filter((e) => !estados.size || estados.has(e.valor)).map((e) => (
            <span key={e.valor} className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: e.color }} /> {e.etiqueta}</span>
          ))}
        </div>
        <div ref={pag.scrollRef} className="scroll-vidrio min-h-0 flex-1 overflow-y-auto">
          <table className="w-full table-fixed border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <Th orden="nombre" actual={orden} desc={desc} onOrdenar={ordenarPor}>Municipio</Th>
                <Th orden="pmi" actual={orden} desc={desc} onOrdenar={ordenarPor} className="w-[110px] text-right">PMI</Th>
                <Th className="w-[130px] text-right">Límite {anio}</Th>
                <Th orden="propuestas" actual={orden} desc={desc} onOrdenar={ordenarPor} className="w-[120px] text-right">Propuestas</Th>
                <Th className="hidden w-[30%] lg:table-cell">Propuestas por estado</Th>
                <Th orden="total" actual={orden} desc={desc} onOrdenar={ordenarPor} className="w-[90px] text-right">Total</Th>
                <Th className="hidden w-[22%] md:table-cell">Proporción</Th>
                <Th className="w-[52px]" />
              </tr>
            </thead>
            <tbody>
              {!cargando && visibles.length === 0 && (
                <tr><td colSpan={8} className="px-4 py-16 text-center text-text/50">{filas.length ? "Ningún municipio coincide con la búsqueda." : "Aún no hay PMI ni propuestas."}</td></tr>
              )}
              {pag.visibles.map((f) => (
                <tr key={f.clave} className="group transition-colors hover:bg-white/45">
                  <Td><p className="truncate font-semibold" title={f.nombre}>{f.nombre}</p></Td>
                  <Td className="text-right tabular-nums">{f.pmi || <span className="text-text/30">0</span>}</Td>
                  <Td className="text-right">
                    {f.clave !== SIN_MUNICIPIO && (
                      // key con año y valor: al cambiar de año o guardar, la celda arranca con el valor nuevo.
                      <CeldaLimite key={`${anio}-${limites[f.clave] ?? ""}`} valor={limites[f.clave] ?? null} onGuardar={(v) => guardarLimite(f.clave, v)} />
                    )}
                  </Td>
                  <Td className="text-right font-semibold tabular-nums" style={{ color: f.propuestas ? COLOR_PROPUESTAS : undefined }}>{f.propuestas || <span className="font-normal text-text/30">0</span>}</Td>
                  <Td className="hidden lg:table-cell">
                    <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-[0.72rem] text-text/65">
                      {ESTADOS_PROPUESTA.filter((e) => f.porEstado[e.valor]).map((e) => (
                        <span key={e.valor} className="inline-flex items-center gap-1">
                          <span className="h-1.5 w-1.5 rounded-full" style={{ background: e.color }} />
                          {e.etiqueta} <strong className="tabular-nums">{f.porEstado[e.valor]}</strong>
                        </span>
                      ))}
                      {!f.propuestas && <span className="text-text/30">—</span>}
                    </div>
                  </Td>
                  <Td className="text-right font-bold tabular-nums">{f.total}</Td>
                  <Td className="hidden md:table-cell">
                    {/* Barra apilada: gris = PMI y un tramo por cada tipo de propuesta con su color.
                        Con un filtro de estado solo van las propuestas filtradas (sin PMI).
                        El largo es relativo al municipio con más. */}
                    {enBarra(f) > 0 ? (
                      <div
                        className="flex h-2.5 overflow-hidden rounded-full bg-black/[0.05]"
                        style={{ width: `${Math.max(4, (enBarra(f) / maximo) * 100)}%` }}
                        title={[...(filtrado ? [] : [`${f.pmi} PMI`]), ...ESTADOS_PROPUESTA.filter((e) => f.porEstado[e.valor]).map((e) => `${f.porEstado[e.valor]} ${e.etiqueta.toLowerCase()}`)].join(" · ")}
                      >
                        {!filtrado && f.pmi > 0 && <span style={{ width: `${(f.pmi / enBarra(f)) * 100}%`, background: COLOR_PMI }} />}
                        {ESTADOS_PROPUESTA.map((e) =>
                          f.porEstado[e.valor] ? <span key={e.valor} style={{ width: `${(f.porEstado[e.valor] / enBarra(f)) * 100}%`, background: e.color }} /> : null
                        )}
                      </div>
                    ) : (
                      <span className="text-[0.72rem] text-text/30">—</span>
                    )}
                  </Td>
                  <Td className="text-right">
                    {f.propuestas > 0 && f.clave !== SIN_MUNICIPIO && (
                      <button
                        type="button"
                        onClick={() => onVerPropuestas(f.clave)}
                        title="Ver las propuestas de este municipio"
                        className="rounded-full p-1.5 text-text/40 transition-colors hover:bg-guinda/10 hover:text-guinda"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
            {visibles.length > 0 && (
              <tfoot>
                <tr className="font-bold">
                  <td className="sticky bottom-0 border-t border-black/[0.08] bg-white/80 px-4 py-2.5 backdrop-blur-md">Total{(busqueda || filtrado) && " (filtrados)"} · {visibles.length} municipios</td>
                  <td className="sticky bottom-0 border-t border-black/[0.08] bg-white/80 px-4 py-2.5 text-right tabular-nums backdrop-blur-md">{totales.pmi}</td>
                  <td className="sticky bottom-0 border-t border-black/[0.08] bg-white/80 px-4 py-2.5 text-right tabular-nums backdrop-blur-md" title={`Suma de los límites ${anio} de los municipios listados`}>{totalLimites || ""}</td>
                  <td className="sticky bottom-0 border-t border-black/[0.08] bg-white/80 px-4 py-2.5 text-right tabular-nums backdrop-blur-md" style={{ color: COLOR_PROPUESTAS }}>{totales.propuestas}</td>
                  <td className="sticky bottom-0 hidden border-t border-black/[0.08] bg-white/80 backdrop-blur-md lg:table-cell" />
                  <td className="sticky bottom-0 border-t border-black/[0.08] bg-white/80 px-4 py-2.5 text-right tabular-nums backdrop-blur-md">{totales.total}</td>
                  <td className="sticky bottom-0 hidden border-t border-black/[0.08] bg-white/80 backdrop-blur-md md:table-cell" />
                  <td className="sticky bottom-0 border-t border-black/[0.08] bg-white/80 backdrop-blur-md" />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <Paginacion {...pag} nombre="municipios" />
      </section>
    </>
  );
}

/**
 * Límite de PMI escrito a mano. Se guarda al salir del campo o con Enter;
 * Esc deshace. Vacío = sin límite.
 */
function CeldaLimite({ valor, onGuardar }: { valor: number | null; onGuardar: (v: number | null) => Promise<void> }) {
  const [texto, setTexto] = useState(valor === null ? "" : String(valor));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");

  async function guardar() {
    const limpio = texto.trim();
    const nuevo = limpio === "" ? null : Number(limpio);
    if (nuevo !== null && (!Number.isInteger(nuevo) || nuevo < 0)) {
      setError("Escribe un número entero (0 o más) o déjalo vacío");
      return;
    }
    if (nuevo === valor) {
      setError("");
      return;
    }
    setGuardando(true);
    try {
      await onGuardar(nuevo);
      setError("");
    } catch (e) {
      setError(mensajeDeError(e, "No se pudo guardar"));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <span className="relative inline-flex items-center justify-end gap-1">
      {guardando && <Loader2 className="h-3.5 w-3.5 animate-spin text-text/40" />}
      <input
        type="text"
        inputMode="numeric"
        value={texto}
        placeholder="—"
        title={error || "Límite de PMI para este municipio en el año elegido. Vacío = sin límite."}
        onChange={(e) => setTexto(e.target.value.replace(/[^\d]/g, ""))}
        onBlur={guardar}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            setTexto(valor === null ? "" : String(valor));
            setError("");
          }
        }}
        className={`w-20 rounded-lg border bg-white/55 px-2 py-1 text-right text-sm font-semibold tabular-nums outline-none transition placeholder:font-normal placeholder:text-text/30 focus:bg-white/80 focus:ring-2 ${
          error ? "border-red-400 focus:ring-red-300/40" : "border-white/70 focus:border-guinda/40 focus:ring-guinda/15"
        }`}
      />
    </span>
  );
}


function Th({ orden, actual, desc, onOrdenar, className = "", children }: {
  orden?: Orden;
  actual?: Orden;
  desc?: boolean;
  onOrdenar?: (o: Orden) => void;
  className?: string;
  children?: ReactNode;
}) {
  const activo = orden && orden === actual;
  return (
    <th className={`sticky top-0 z-10 border-b border-black/[0.06] bg-white/75 px-4 py-3 text-left text-[0.7rem] font-semibold tracking-wide text-text/55 uppercase backdrop-blur-md ${className}`}>
      {orden && onOrdenar ? (
        <button type="button" onClick={() => onOrdenar(orden)} className={`inline-flex items-center gap-1 uppercase hover:text-text ${activo ? "text-guinda" : ""}`}>
          {children}
          {activo && (desc ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />)}
        </button>
      ) : (
        children
      )}
    </th>
  );
}

function Td({ className = "", style, children }: { className?: string; style?: React.CSSProperties; children?: ReactNode }) {
  return <td className={`border-b border-black/[0.05] px-4 py-2.5 align-middle ${className}`} style={style}>{children}</td>;
}
