import { ReactNode, useEffect, useMemo, useState } from "react";
import { AlertTriangle, BarChart3, Cable, CheckCircle2, CircleHelp, ClipboardList, Download, FileSpreadsheet, History, MapPin, Pencil, RadioTower, Upload, Move, Search, Trash2, X } from "lucide-react";
import { Link } from "react-router-dom";
import api, { mensajeDeError } from "../../api/axios";
import ComboBusqueda from "../../components/ComboBusqueda";
import ConfirmarEliminarPropuesta from "../../components/ConfirmarEliminarPropuesta";
import ConfirmarEliminarEvento from "../../components/ConfirmarEliminarEvento";
import DialogoConfirmar from "../../components/DialogoConfirmar";
import HistorialTimeline from "../../components/HistorialTimeline";
import Modal from "../../components/Modal";
import ModalEditarPropuesta from "../../components/ModalEditarPropuesta";
import MetricasPropuestas from "../../components/MetricasPropuestas";
import { Chip, Paginacion, Td, Th, usePaginacion } from "../../components/vidrio";
import ConteoMunicipios from "./ConteoMunicipios";
import ImportarPropuestas from "./ImportarPropuestas";
import { ESTADOS_PROPUESTA, infoEstado, mensajeError, mensajeExito } from "../../lib/estilos";
import { descargarExcelPropuestas, eventosDe, type EventoHistorial } from "../../lib/excelPropuestas";
import { coordenada, fechaHora, metros } from "../../lib/formato";
import type { HistorialPropuesta, Municipio, PmiBase, Propuesta, ResumenPropuestas } from "../../types";

/**
 * Lista de propuestas: resumen, filtros, tabla y exportación. Ocupa toda la
 * altura de la pantalla; solo la tabla hace scroll.
 */
export default function PropuestasPage() {
  const [propuestas, setPropuestas] = useState<Propuesta[]>([]);
  const [resumen, setResumen] = useState<ResumenPropuestas | null>(null);
  const [municipios, setMunicipios] = useState<Municipio[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [busqueda, setBusqueda] = useState("");
  // Filtros de varios valores: lista vacía = sin filtro.
  const [estados, setEstados] = useState<string[]>([]);
  const [municipiosSel, setMunicipiosSel] = useState<string[]>([]);
  const [soloCambio, setSoloCambio] = useState(false);
  const [conexiones, setConexiones] = useState<FiltroConexion[]>([]);
  const [eliminandoTodas, setEliminandoTodas] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [porEliminar, setPorEliminar] = useState<Propuesta | null>(null);
  const [conHistorial, setConHistorial] = useState<Propuesta | null>(null);
  const [editando, setEditando] = useState<Propuesta | null>(null);
  const [importando, setImportando] = useState(false);
  const [pestana, setPestana] = useState<"propuestas" | "municipios">("propuestas");
  const [pmis, setPmis] = useState<PmiBase[]>([]);

  useEffect(() => {
    Promise.all([api.get("/propuestas"), api.get("/propuestas/resumen"), api.get("/municipios"), api.get("/pmi")])
      .then(([p, r, m, pm]) => {
        setPmis(pm.data.data);
        setPropuestas(p.data.data);
        setResumen(r.data.data);
        setMunicipios(m.data.data);
      })
      .catch((e) => setError(mensajeDeError(e)))
      .finally(() => setCargando(false));
  }, []);

  const filtradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return propuestas.filter(
      (p) =>
        (!estados.length || estados.includes(p.estado)) &&
        (!municipiosSel.length || (p.municipio_clave != null && municipiosSel.includes(p.municipio_clave))) &&
        (!soloCambio || p.cambio_municipio) &&
        (!conexiones.length || conexiones.includes(tipoConexion(p))) &&
        (!q || p.clave.toLowerCase().includes(q) || p.nombre.toLowerCase().includes(q) || (p.ultima_nota ?? "").toLowerCase().includes(q))
    );
  }, [propuestas, busqueda, estados, municipiosSel, soloCambio, conexiones]);

  const conteoConexion = useMemo(() => {
    const c: Record<FiltroConexion, number> = { por_definir: 0, fibra: 0, enlace: 0 };
    for (const p of propuestas) c[tipoConexion(p)]++;
    return c;
  }, [propuestas]);

  // Solo los municipios donde hay propuestas, para no enlistar 570.
  const municipiosConPropuestas = useMemo(() => {
    const claves = new Set(propuestas.map((p) => p.municipio_clave).filter(Boolean));
    return municipios.filter((m) => claves.has(m.clave_inegi));
  }, [municipios, propuestas]);

  const porMunicipio = useMemo(() => {
    const c: Record<string, number> = {};
    for (const p of propuestas) if (p.municipio_clave) c[p.municipio_clave] = (c[p.municipio_clave] ?? 0) + 1;
    return c;
  }, [propuestas]);

  const conteoEstados = useMemo(() => {
    const c: Record<string, number> = {};
    for (const p of propuestas) c[p.estado] = (c[p.estado] ?? 0) + 1;
    return c;
  }, [propuestas]);

  // Editar o borrar no regresa a la página 1; cambiar un filtro, sí.
  const pag = usePaginacion(filtradas, [busqueda, estados, municipiosSel, soloCambio, conexiones]);

  const hayFiltros = Boolean(busqueda || estados.length || municipiosSel.length || soloCambio || conexiones.length);

  /** Excel: propuestas filtradas + historial completo de cada una (todos sus cambios) + movimientos. */
  async function exportar() {
    setExportando(true);
    setError(null);
    try {
      const { data } = await api.get("/propuestas/historial");
      descargarExcelPropuestas(filtradas, data.data as EventoHistorial[], `propuestas-pmi-${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setExportando(false);
    }
  }

  const [exportandoKmz, setExportandoKmz] = useState(false);
  /** KMZ con TODAS las propuestas (sin importar filtros), para archivar el proyecto. */
  async function exportarKmz() {
    setExportandoKmz(true);
    setError(null);
    try {
      await descargarKmzPropuestas();
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setExportandoKmz(false);
    }
  }

  function refrescarResumen() {
    api.get("/propuestas/resumen").then((r) => setResumen(r.data.data)).catch(() => {});
  }

  function alEliminar(id: number) {
    setPorEliminar(null);
    setPropuestas((l) => l.filter((p) => p.id_propuesta !== id));
    refrescarResumen();
  }

  return (
    <main className="flex min-h-full w-full flex-col gap-4 p-4 pt-16 lg:h-full lg:p-5 lg:pt-5">
      {/* Encabezado */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[0.7rem] font-semibold tracking-[0.16em] text-guinda/80 uppercase">Seguimiento</p>
          <h1 className="text-[1.6rem] leading-tight font-bold tracking-tight">Propuestas de PMI</h1>
          <p className="text-[0.82rem] text-text/55">Estado, municipio y movimientos de cada propuesta; cuántos PMI y propuestas hay en cada municipio.</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setImportando(true)}
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-br from-guinda to-guinda-soft px-3 py-1.5 text-[0.8rem] font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_6px_16px_-6px_rgba(105,28,50,0.6)] transition-transform hover:-translate-y-px"
          >
            <Upload className="h-3.5 w-3.5" /> Cargar KMZ
          </button>
          <button
            type="button"
            onClick={exportar}
            disabled={exportando || !filtradas.length}
            title="Descargar en Excel las propuestas que se ven (con los filtros puestos) y su historial"
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-br from-emerald-500 to-emerald-700 px-3 py-1.5 text-[0.8rem] font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_6px_16px_-6px_rgba(4,120,87,0.6)] transition-transform hover:-translate-y-px disabled:translate-y-0 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> {exportando ? "Generando…" : <>Excel <span className="tabular-nums opacity-80">({filtradas.length})</span></>}
          </button>
          <button
            type="button"
            onClick={exportarKmz}
            disabled={exportandoKmz || !propuestas.length}
            title="Descargar TODAS las propuestas en KMZ (estado, conexión, municipio e historial) para archivarlas o abrirlas en Google Earth"
            className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 px-3 py-1.5 text-[0.8rem] font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_6px_16px_-6px_rgba(67,56,202,0.6)] transition-transform hover:-translate-y-px disabled:translate-y-0 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" /> {exportandoKmz ? "Generando…" : <>KMZ <span className="tabular-nums opacity-80">({propuestas.length})</span></>}
          </button>
          <button
            type="button"
            onClick={() => setEliminandoTodas(true)}
            disabled={!propuestas.length}
            className="inline-flex items-center gap-1.5 rounded-full border border-danger/30 bg-white/60 px-3 py-1.5 text-[0.8rem] font-semibold text-danger transition-colors hover:bg-danger/10 disabled:opacity-40"
            title="Eliminar todas las propuestas"
          >
            <Trash2 className="h-3.5 w-3.5" /> Eliminar todas
          </button>
        </div>
      </header>

      {/* Pestañas */}
      <nav className="vidrio flex w-fit gap-1 rounded-2xl p-1" aria-label="Secciones">
        {([
          ["propuestas", "Propuestas", ClipboardList],
          ["municipios", "Por municipio", BarChart3],
        ] as const).map(([valor, etiqueta, Icono]) => (
          <button
            key={valor}
            type="button"
            onClick={() => setPestana(valor)}
            aria-pressed={pestana === valor}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[0.82rem] font-semibold transition-all ${
              pestana === valor ? "vidrio-activo text-guinda-strong" : "text-text/60 hover:bg-white/50 hover:text-text"
            }`}
          >
            <Icono className="h-4 w-4" /> {etiqueta}
          </button>
        ))}
      </nav>

      {pestana === "municipios" ? (
        <ConteoMunicipios
          pmis={pmis}
          propuestas={propuestas}
          cargando={cargando}
          onVerPropuestas={(clave) => {
            setMunicipiosSel([clave]);
            setEstados([]);
            setBusqueda("");
            setSoloCambio(false);
            setConexiones([]);
            setPestana("propuestas");
          }}
        />
      ) : (
        <>
        {/* Resumen */}
        {resumen && <MetricasPropuestas propuestas={propuestas} />}

        {/* Filtros */}
        <section className="vidrio flex flex-col gap-3 rounded-[22px] p-3 xl:flex-row xl:items-center">
          <div className="relative xl:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-text/40" />
            <input
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar clave, nombre o nota…"
              className="w-full rounded-full border border-white/70 bg-white/55 py-2 pr-3 pl-9 text-sm outline-none transition focus:border-guinda/40 focus:ring-2 focus:ring-guinda/15"
            />
          </div>
          <div className="flex flex-wrap gap-1 rounded-2xl bg-black/[0.04] p-1">
            <Chip activo={!estados.length} onClick={() => setEstados([])}>Todas <span className="tabular-nums opacity-60">{propuestas.length}</span></Chip>
            {ESTADOS_PROPUESTA.map((e) => (
              <Chip key={e.valor} activo={estados.includes(e.valor)} onClick={() => setEstados((l) => alternar(l, e.valor))}>
                <span className="h-2 w-2 rounded-full" style={{ background: e.color }} />
                {e.etiqueta} <span className="tabular-nums opacity-60">{conteoEstados[e.valor] ?? 0}</span>
              </Chip>
            ))}
          </div>
          {/* Conexión: por definir / fibra / enlace */}
          <div className="flex flex-wrap gap-1 rounded-2xl bg-black/[0.04] p-1" role="group" aria-label="Filtrar por conexión">
            {CONEXIONES.map(({ valor, etiqueta, Icono }) => (
              <Chip key={valor} activo={conexiones.includes(valor)} onClick={() => setConexiones((l) => alternar(l, valor))}>
                <Icono className="h-3.5 w-3.5" /> {etiqueta} <span className="tabular-nums opacity-60">{conteoConexion[valor]}</span>
              </Chip>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3 xl:ml-auto">
            <div className="w-full sm:w-[240px]">
              <ComboBusqueda
                valor={null}
                onCambio={(v) => setMunicipiosSel((l) => (v ? (l.includes(v) ? l : [...l, v]) : []))}
                textoTodos={municipiosSel.length ? "Agregar otro municipio…" : "Todos los municipios"}
                placeholder="Escribe un municipio…"
                opciones={municipiosConPropuestas.filter((m) => !municipiosSel.includes(m.clave_inegi)).map((m) => ({ valor: m.clave_inegi, etiqueta: m.nombre, detalle: String(porMunicipio[m.clave_inegi] ?? 0) }))}
                claseCampo="w-full rounded-full border border-white/70 bg-white/55 px-3 py-2 text-sm outline-none focus:border-guinda/40 focus:ring-2 focus:ring-guinda/15"
              />
            </div>
            {/* Municipios elegidos: cada uno se quita con su ✕ */}
            {municipiosSel.map((clave) => (
              <span key={clave} className="inline-flex items-center gap-1 rounded-full bg-guinda/10 py-1 pr-1 pl-2.5 text-[0.78rem] font-medium text-guinda">
                {municipios.find((m) => m.clave_inegi === clave)?.nombre ?? clave}
                <span className="tabular-nums opacity-60">{porMunicipio[clave] ?? 0}</span>
                <button
                  type="button"
                  onClick={() => setMunicipiosSel((l) => l.filter((c) => c !== clave))}
                  className="rounded-full p-0.5 hover:bg-guinda/15"
                  aria-label="Quitar municipio del filtro"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            {/* Interruptor */}
            <label className="inline-flex cursor-pointer items-center gap-2 text-[0.82rem] text-text/70 select-none">
              <input type="checkbox" checked={soloCambio} onChange={(e) => setSoloCambio(e.target.checked)} className="peer sr-only" />
              <span className="relative h-5 w-9 rounded-full bg-black/15 transition-colors peer-checked:bg-guinda peer-focus-visible:ring-2 peer-focus-visible:ring-guinda/30 after:absolute after:top-0.5 after:left-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-4" />
              Cambiaron de municipio
            </label>
            {hayFiltros && (
              <button
                type="button"
                onClick={() => { setBusqueda(""); setEstados([]); setMunicipiosSel([]); setSoloCambio(false); setConexiones([]); }}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[0.78rem] font-medium text-guinda hover:bg-guinda/10"
              >
                <X className="h-3.5 w-3.5" /> Limpiar
              </button>
            )}
          </div>
        </section>

        {error && <p className={mensajeError}>{error}</p>}
        {aviso && (
          <p className={`${mensajeExito} flex items-center justify-between gap-3`}>
            {aviso}
            <button type="button" onClick={() => setAviso(null)} aria-label="Cerrar aviso"><X className="h-4 w-4" /></button>
          </p>
        )}

        {/* Tabla: ocupa el resto de la pantalla y hace scroll por dentro */}
        <section className="vidrio flex min-h-[320px] flex-1 flex-col overflow-hidden rounded-[22px]">
          <div ref={pag.scrollRef} className="scroll-vidrio min-h-0 flex-1 overflow-y-auto rounded-t-[22px]">
            <table className="w-full table-fixed border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  <Th>Propuesta</Th>
                  <Th className="w-[130px]">Estado</Th>
                  <Th className="hidden w-[170px] md:table-cell">Municipio</Th>
                  <Th className="hidden w-[120px] lg:table-cell">Movimientos</Th>
                  <Th className="hidden w-[150px] xl:table-cell">Actualizada</Th>
                  <Th className="hidden w-[24%] 2xl:table-cell">Última nota</Th>
                  <Th className="w-[172px] text-right">Acciones</Th>
                </tr>
              </thead>
              <tbody>
                {!cargando && filtradas.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-16 text-center text-text/50">
                      {propuestas.length ? "No hay propuestas con esos filtros." : "Todavía no hay propuestas. Créalas desde el mapa."}
                    </td>
                  </tr>
                )}
                {pag.visibles.map((p) => {
                  const est = infoEstado(p.estado);
                  return (
                    <tr key={p.id_propuesta} className="group transition-colors hover:bg-white/45">
                      <Td>
                        <div className="flex items-center gap-3">
                          <span className="h-9 w-1 shrink-0 rounded-full" style={{ background: est.color }} />
                          <div className="min-w-0">
                            <p className="truncate font-semibold" title={p.nombre}>{p.nombre}</p>
                            <p className="truncate font-mono text-[0.7rem] text-text/50">
                              {p.clave} · {coordenada(p.latitud, 5)}, {coordenada(p.longitud, 5)}
                            </p>
                            {/* En pantallas angostas, el municipio va aquí */}
                            <p className="truncate text-[0.72rem] text-text/60 md:hidden">{p.municipio_nombre ?? "Fuera de Oaxaca"}</p>
                          </div>
                        </div>
                      </Td>
                      <Td>
                        <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.72rem] font-semibold whitespace-nowrap" style={{ background: `${est.color}1a`, color: est.color }}>
                          <span className="h-1.5 w-1.5 rounded-full" style={{ background: est.color }} />
                          {est.etiqueta}
                        </span>
                        <TextoConexion p={p} />
                      </Td>
                      <Td className="hidden md:table-cell">
                        <p className="truncate">{p.municipio_nombre ?? <span className="text-danger">Fuera de Oaxaca</span>}</p>
                        {p.cambio_municipio && (
                          <p className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate text-[0.7rem] text-warning-strong">
                            <AlertTriangle className="h-3 w-3 shrink-0" /> antes: {p.municipio_original ?? "—"}
                          </p>
                        )}
                      </Td>
                      <Td className="hidden lg:table-cell">
                        {p.veces_reubicada > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/10 px-2 py-0.5 text-[0.72rem] font-semibold text-sky-700">
                            <Move className="h-3 w-3" /> {p.veces_reubicada}
                          </span>
                        ) : (
                          <span className="text-text/35">—</span>
                        )}
                      </Td>
                      <Td className="hidden whitespace-nowrap text-[0.78rem] text-text/60 xl:table-cell">{fechaHora(p.actualizado_en)}</Td>
                      <Td className="hidden 2xl:table-cell">
                        <p className="truncate text-text/60" title={p.ultima_nota ?? ""}>{p.ultima_nota ?? "—"}</p>
                        {p.pmi_cercano && (
                          <p className="truncate text-[0.7rem] text-text/45">PMI más cercano: {p.pmi_cercano.clave} · {metros(p.pmi_cercano.distancia_m)}</p>
                        )}
                      </Td>
                      <Td className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setEditando(p)}
                            title="Editar propuesta"
                            className="rounded-full p-2 text-text/55 transition-colors hover:bg-guinda/10 hover:text-guinda"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConHistorial(p)}
                            title="Ver historial"
                            className="rounded-full p-2 text-text/55 transition-colors hover:bg-guinda/10 hover:text-guinda"
                          >
                            <History className="h-4 w-4" />
                          </button>
                          <Link
                            to={`/mapa?propuesta=${p.id_propuesta}`}
                            title="Ver en el mapa"
                            className="rounded-full p-2 text-guinda/80 transition-colors hover:bg-guinda/10 hover:text-guinda"
                          >
                            <MapPin className="h-4 w-4" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => setPorEliminar(p)}
                            title="Eliminar propuesta"
                            className="rounded-full p-2 text-danger/60 transition-colors hover:bg-danger/10 hover:text-danger"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Paginacion {...pag} nombre={filtradas.length === propuestas.length ? "propuestas" : `propuestas (de ${propuestas.length})`} />
        </section>
        </>
      )}

      <ModalEditarPropuesta
        propuesta={editando}
        onCerrar={() => setEditando(null)}
        onGuardada={(x) => {
          setEditando(null);
          setPropuestas((l) => l.map((y) => (y.id_propuesta === x.id_propuesta ? x : y)));
          refrescarResumen();
        }}
      />
      <ImportarPropuestas
        abierto={importando}
        onCerrar={() => setImportando(false)}
        onImportadas={(nuevas) => {
          setImportando(false);
          setPropuestas((l) => [...nuevas, ...l]);
          refrescarResumen();
          setAviso(`Se importaron ${nuevas.length} propuesta${nuevas.length === 1 ? "" : "s"}.`);
        }}
      />
      <ModalHistorial
        propuesta={conHistorial}
        onCerrar={() => setConHistorial(null)}
        onActualizada={(x) => {
          setPropuestas((l) => l.map((y) => (y.id_propuesta === x.id_propuesta ? x : y)));
          setConHistorial(x); // objeto nuevo → la ventana vuelve a pedir el historial
        }}
      />
      <ConfirmarEliminarPropuesta propuesta={porEliminar} onCancelar={() => setPorEliminar(null)} onEliminada={alEliminar} />
      <ModalEliminarTodas
        abierto={eliminandoTodas}
        total={propuestas.length}
        onCerrar={() => setEliminandoTodas(false)}
        onEliminadas={(n) => {
          setEliminandoTodas(false);
          setPropuestas([]);
          refrescarResumen();
          setAviso(`Se eliminaron ${n} propuesta${n === 1 ? "" : "s"}. Su historial se conserva.`);
        }}
      />
    </main>
  );
}

/* ---------------- Conexión ---------------- */
type FiltroConexion = "por_definir" | "fibra" | "enlace";

/** Agrega el valor a la lista si no está; si ya está, lo quita. */
function alternar<T>(lista: T[], valor: T): T[] {
  return lista.includes(valor) ? lista.filter((v) => v !== valor) : [...lista, valor];
}

const CONEXIONES: { valor: FiltroConexion; etiqueta: string; Icono: typeof Cable }[] = [
  { valor: "por_definir", etiqueta: "Por definir", Icono: CircleHelp },
  { valor: "fibra", etiqueta: "Fibra", Icono: Cable },
  { valor: "enlace", etiqueta: "Enlace", Icono: RadioTower },
];

const tipoConexion = (p: Propuesta): FiltroConexion => p.conexion ?? "por_definir";

function TextoConexion({ p }: { p: Propuesta }) {
  const t = tipoConexion(p);
  const { Icono, etiqueta } = CONEXIONES.find((c) => c.valor === t)!;
  return (
    <p className={`mt-1 flex items-center gap-1 truncate text-[0.7rem] ${t === "por_definir" ? "text-text/40" : "text-text/65"}`} title={p.enlace_sitio ? `Enlace a ${p.enlace_sitio.nombre} (${p.enlace_sitio.municipio ?? "fuera de Oaxaca"})` : etiqueta}>
      <Icono className="h-3 w-3 shrink-0" />
      <span className="truncate">{t === "enlace" && p.enlace_sitio ? p.enlace_sitio.nombre : etiqueta}</span>
    </p>
  );
}

/* ---------------- Exportar KMZ ---------------- */
/** Pide al backend el KMZ de todas las propuestas y lo descarga. */
async function descargarKmzPropuestas() {
  const r = await api.get("/propuestas/exportar/kmz", { responseType: "blob" });
  const nombre =
    /filename="?([^";]+)"?/.exec(String(r.headers["content-disposition"] ?? ""))?.[1] ??
    `propuestas-${new Date().toISOString().slice(0, 10)}.kmz`;
  const url = URL.createObjectURL(r.data as Blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ---------------- Eliminar todas ---------------- */
function ModalEliminarTodas({ abierto, total, onCerrar, onEliminadas }: { abierto: boolean; total: number; onCerrar: () => void; onEliminadas: (n: number) => void }) {
  const [texto, setTexto] = useState("");
  const [motivo, setMotivo] = useState("");
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kmz, setKmz] = useState<"no" | "descargando" | "listo">("no");

  useEffect(() => {
    if (abierto) {
      setTexto("");
      setMotivo("");
      setError(null);
      setKmz("no");
    }
  }, [abierto]);

  async function guardarKmz() {
    setKmz("descargando");
    setError(null);
    try {
      await descargarKmzPropuestas();
      setKmz("listo");
    } catch (e) {
      setKmz("no");
      setError(mensajeDeError(e));
    }
  }

  async function eliminar() {
    setProcesando(true);
    setError(null);
    try {
      const { data } = await api.delete("/propuestas", { data: { confirmacion: "ELIMINAR", nota: motivo.trim() || null } });
      onEliminadas(data.data.eliminadas);
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setProcesando(false);
    }
  }

  return (
    <DialogoConfirmar
      abierto={abierto}
      titulo="Eliminar todas las propuestas"
      pregunta="¿Eliminar"
      nombre={`las ${total} propuesta${total === 1 ? "" : "s"}?`}
      advertencia="Desaparecen del mapa y de esta lista, sin importar los filtros. Su historial se conserva."
      textoConfirmar="Eliminar todas"
      procesando={procesando}
      error={error}
      confirmarDeshabilitado={texto.trim().toUpperCase() !== "ELIMINAR"}
      onConfirmar={eliminar}
      onCancelar={onCerrar}
    >
      {/* Sugerencia: archivar el proyecto en KMZ antes de borrar (opcional). */}
      <div className={`mb-3 rounded-xl border p-3 text-[0.8rem] ${kmz === "listo" ? "border-emerald-500/30 bg-emerald-500/10" : "border-sky-500/30 bg-sky-500/10"}`}>
        {kmz === "listo" ? (
          <p className="flex items-center gap-1.5 font-semibold text-emerald-700">
            <CheckCircle2 className="h-4 w-4 shrink-0" /> KMZ descargado. Ya puedes eliminar.
          </p>
        ) : (
          <>
            <p className="font-semibold text-sky-800">¿Ya guardaste el KMZ de las propuestas?</p>
            <p className="mt-0.5 text-text-dim">Guarda estado, conexión, municipio e historial de cada una, por si se ocupan después. Si no lo necesitas, sigue sin descargarlo.</p>
            <button
              type="button"
              onClick={guardarKmz}
              disabled={kmz === "descargando"}
              className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 px-3 py-1.5 text-[0.78rem] font-semibold text-white disabled:opacity-60"
            >
              <Download className="h-3.5 w-3.5" /> {kmz === "descargando" ? "Generando…" : "Descargar KMZ"}
            </button>
          </>
        )}
      </div>
      <label className="mb-1.5 block text-[0.82rem] text-text-dim">Motivo (opcional)</label>
      <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={1000} className="w-full rounded-lg border border-border bg-bg-panel px-3 py-2 text-sm outline-none focus:border-danger/50" placeholder="Ej. Se reinicia la planeación 2027" />
      <label className="mt-3 mb-1.5 block text-[0.82rem] text-text-dim">
        Para confirmar escribe <strong className="font-mono text-danger">ELIMINAR</strong>
      </label>
      <input value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off" className="w-full rounded-lg border border-border bg-bg-panel px-3 py-2 font-mono text-sm tracking-wider outline-none focus:border-danger/50" />
    </DialogoConfirmar>
  );
}

/* ---------------- Historial de una propuesta ---------------- */
function ModalHistorial({ propuesta: p, onCerrar, onActualizada }: { propuesta: Propuesta | null; onCerrar: () => void; onActualizada: (p: Propuesta) => void }) {
  const [historial, setHistorial] = useState<HistorialPropuesta[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [porEliminar, setPorEliminar] = useState<HistorialPropuesta | null>(null);

  useEffect(() => {
    if (!p) return;
    setHistorial(null);
    setError(null);
    api
      .get(`/propuestas/${p.id_propuesta}/historial`)
      .then((r) => setHistorial(r.data.data))
      .catch((e) => setError(mensajeDeError(e)));
  }, [p]);

  const est = p ? infoEstado(p.estado) : null;

  return (
    <Modal abierto={p !== null} titulo="Historial" descripcion={p ? `${p.clave} · ${p.nombre}` : undefined} onCerrar={onCerrar}>
      {p && est && (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-[0.8rem]">
            <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.72rem] font-semibold" style={{ background: `${est.color}1a`, color: est.color }}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: est.color }} />
              {est.etiqueta}
            </span>
            <span className="text-text-dim">
              {p.municipio_nombre ?? "Fuera de Oaxaca"} · {p.veces_reubicada} reubicaci{p.veces_reubicada === 1 ? "ón" : "ones"}
            </span>
          </div>
          {error && <p className={mensajeError}>{error}</p>}
          {!error && historial === null && <p className="text-sm text-text-dim">Cargando…</p>}
          {historial && <HistorialTimeline historial={historial} onEliminar={p.eliminada ? undefined : setPorEliminar} />}
          <ConfirmarEliminarEvento
            propuesta={p}
            evento={porEliminar}
            onCancelar={() => setPorEliminar(null)}
            onEliminado={(x) => {
              setPorEliminar(null);
              onActualizada(x);
            }}
          />
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={!historial?.length}
              onClick={() => historial && descargarExcelPropuestas([p], eventosDe(p, historial), `historial-${p.clave}.xlsx`)}
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600/10 px-3.5 py-1.5 text-[0.8rem] font-semibold text-emerald-700 transition-colors hover:bg-emerald-600/20 disabled:opacity-40"
            >
              <FileSpreadsheet className="h-4 w-4" /> Excel
            </button>
            <Link
              to={`/mapa?propuesta=${p.id_propuesta}`}
              className="inline-flex items-center gap-1.5 rounded-full bg-guinda px-3.5 py-1.5 text-[0.8rem] font-semibold text-white transition-colors hover:bg-guinda-strong"
            >
              <MapPin className="h-4 w-4" /> Ver en el mapa
            </Link>
          </div>
        </>
      )}
    </Modal>
  );
}

