import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Eye, FileUp, Flame, Layers, Loader2, Pencil, Plus, Route, Trash2, Upload, X } from "lucide-react";
import api, { mensajeDeError } from "../../api/axios";
import DialogoConfirmar from "../../components/DialogoConfirmar";
import Modal from "../../components/Modal";
import {
  BuscadorVidrio, Chip, Encabezado, GrupoChips, InterruptorVidrio, Kpi, TablaVidrio, Td, Th,
  barraFiltrosVidrio, botonAccion, botonGuinda, paginaVidrio,
} from "../../components/vidrio";
import {
  botonPrimario, chipBoton, etiquetaCampo, inputClase, mensajeError, mensajeExito, pieModal,
} from "../../lib/estilos";
import { fechaHora, metros } from "../../lib/formato";
import { olvidarSitios } from "../../components/SelectorConexion";
import SelectorIcono from "../../components/SelectorIcono";
import { esPunto, infoIcono } from "../../lib/iconosCapa";
import type { Capa, TipoCapa } from "../../types";

const TIPOS: { valor: TipoCapa; etiqueta: string; ayuda: string; icono: typeof Route; color: string }[] = [
  { valor: "fibra", etiqueta: "Fibra óptica", ayuda: "Líneas (KMZ/KML). Se pintan como trazo y se calculan sus metros.", icono: Route, color: "#2563eb" },
  { valor: "incidentes", etiqueta: "Incidentes (mapa de calor)", ayuda: "Puntos (KMZ/KML/CSV). Se pintan como mapa de calor; una columna peso/total intensifica.", icono: Flame, color: "#dc2626" },
  { valor: "otra", etiqueta: "Otra", ayuda: "Cualquier KMZ/KML/GeoJSON con puntos, líneas o polígonos.", icono: Layers, color: "#16a34a" },
];
/** Igual que MAX_ARCHIVOS_CAPA del backend (utils/subida.ts). */
const MAX_ARCHIVOS = 20;

const infoTipo = (t: TipoCapa) => TIPOS.find((x) => x.valor === t) ?? TIPOS[2];

const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Importar y administrar las capas del mapa. */
export default function CapasPage() {
  const [capas, setCapas] = useState<Capa[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const [busqueda, setBusqueda] = useState("");
  const [tipo, setTipo] = useState<TipoCapa | null>(null);

  const [importando, setImportando] = useState(false);
  const [editando, setEditando] = useState<Capa | null>(null);
  const [eliminando, setEliminando] = useState<Capa | null>(null);

  function cargar() {
    olvidarSitios(); // si cambió una capa, el selector de enlace debe traer los sitios nuevos
    api.get("/capas")
      .then((r) => setCapas(r.data.data))
      .catch((e) => setError(mensajeDeError(e)))
      .finally(() => setCargando(false));
  }
  useEffect(cargar, []);

  const conteo = useMemo(() => {
    const c: Record<string, number> = {};
    for (const x of capas) c[x.tipo] = (c[x.tipo] ?? 0) + 1;
    return c;
  }, [capas]);

  const filtradas = useMemo(() => {
    const q = normalizar(busqueda.trim());
    return capas.filter((c) => (!tipo || c.tipo === tipo) && (!q || normalizar(c.nombre).includes(q)));
  }, [capas, busqueda, tipo]);

  const kmFibra = capas.filter((c) => c.tipo === "fibra").reduce((s, c) => s + (c.longitud_m ?? 0), 0);
  const puntosIncidentes = capas.filter((c) => c.tipo === "incidentes").reduce((s, c) => s + c.total_elementos, 0);

  /** El interruptor de la tabla: si la capa aparece prendida al abrir el mapa. Se guarda al momento. */
  async function cambiarVisible(c: Capa, visible: boolean) {
    setCapas((l) => l.map((x) => (x.id_capa === c.id_capa ? { ...x, visible } : x)));
    try {
      await api.put(`/capas/${c.id_capa}`, { nombre: c.nombre, tipo: c.tipo, color: c.color, visible });
    } catch (err) {
      setCapas((l) => l.map((x) => (x.id_capa === c.id_capa ? { ...x, visible: !visible } : x)));
      setError(mensajeDeError(err));
    }
  }

  return (
    <main className={paginaVidrio}>
      <Encabezado
        antetitulo="Mapa"
        titulo="Capas del mapa"
        descripcion="Fibra óptica, incidentes para el mapa de calor y cualquier otro KMZ. Cada quien decide en el mapa cuáles ver."
        acciones={
          <button type="button" onClick={() => setImportando(true)} className={botonGuinda}>
            <Upload className="h-4 w-4" /> Importar capa
          </button>
        }
      />

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi etiqueta="Capas" valor={capas.length} detalle={`${capas.filter((c) => c.visible).length} prendidas al abrir el mapa`} icono={<Layers className="h-5 w-5" />} gradiente="from-guinda to-guinda-soft" />
        <Kpi etiqueta="Fibra óptica" valor={kmFibra ? metros(kmFibra) : "—"} detalle={`${conteo.fibra ?? 0} capa${conteo.fibra === 1 ? "" : "s"}`} icono={<Route className="h-5 w-5" />} gradiente="from-sky-500 to-indigo-500" />
        <Kpi etiqueta="Incidentes" valor={puntosIncidentes} detalle={`puntos en ${conteo.incidentes ?? 0} capa${conteo.incidentes === 1 ? "" : "s"}`} icono={<Flame className="h-5 w-5" />} gradiente="from-amber-400 to-orange-500" />
        <Kpi etiqueta="Otras" valor={conteo.otra ?? 0} detalle="capas de otro tipo" icono={<Eye className="h-5 w-5" />} gradiente="from-emerald-500 to-teal-600" />
      </section>

      <section className={barraFiltrosVidrio}>
        <BuscadorVidrio valor={busqueda} onCambio={setBusqueda} placeholder="Buscar capa…" />
        <GrupoChips>
          <Chip activo={tipo === null} onClick={() => setTipo(null)}>Todas <span className="tabular-nums opacity-60">{capas.length}</span></Chip>
          {TIPOS.map((t) => {
            const Icono = t.icono;
            return (
              <Chip key={t.valor} activo={tipo === t.valor} onClick={() => setTipo(tipo === t.valor ? null : t.valor)}>
                <Icono className="h-3.5 w-3.5" style={{ color: t.color }} />
                {t.etiqueta.replace(" (mapa de calor)", "")} <span className="tabular-nums opacity-60">{conteo[t.valor] ?? 0}</span>
              </Chip>
            );
          })}
        </GrupoChips>
      </section>

      {error && <p className={mensajeError}>{error}</p>}
      {aviso && (
        <p className={`${mensajeExito} flex items-center justify-between gap-3`}>
          {aviso}
          <button type="button" onClick={() => setAviso(null)} aria-label="Cerrar aviso"><X className="h-4 w-4" /></button>
        </p>
      )}

      <TablaVidrio pie={filtradas.length > 0 ? <p className="border-t border-black/[0.06] px-4 py-2 text-[0.75rem] text-text/50">Mostrando <strong className="text-text/70">{filtradas.length}</strong> de {capas.length} capas</p> : undefined}>
        <thead>
          <tr>
            <Th>Capa</Th>
            <Th className="w-[150px]">Tipo</Th>
            <Th className="hidden w-[110px] md:table-cell">Elementos</Th>
            <Th className="hidden w-[120px] md:table-cell">Longitud</Th>
            <Th className="hidden w-[150px] lg:table-cell">Prendida al abrir</Th>
            <Th className="hidden w-[200px] xl:table-cell">Importada</Th>
            <Th className="w-[100px] text-right">Acciones</Th>
          </tr>
        </thead>
        <tbody>
          {!cargando && filtradas.length === 0 && (
            <tr>
              <td colSpan={7} className="px-4 py-16 text-center text-text/50">
                {capas.length ? "No hay capas con esos filtros." : "Aún no hay capas importadas. Usa “Importar capa”."}
              </td>
            </tr>
          )}
          {filtradas.map((c) => {
            const t = infoTipo(c.tipo);
            const IconoTipo = t.icono;
            // En el cuadrito de la fila: el ícono elegido para sus puntos, o el del tipo.
            const Icono = c.tipo !== "incidentes" && !esPunto(c.icono) ? infoIcono(c.icono).Icono : IconoTipo;
            return (
              <tr key={c.id_capa} className="group transition-colors hover:bg-white/45">
                <Td>
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] text-white shadow-sm" style={{ background: c.color }}>
                      <Icono className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold" title={c.nombre}>{c.nombre}</p>
                      <p className="truncate text-[0.72rem] text-text/50 md:hidden">
                        {c.total_elementos} elementos{c.longitud_m ? ` · ${metros(c.longitud_m)}` : ""}
                      </p>
                    </div>
                  </div>
                </Td>
                <Td>
                  <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.72rem] font-semibold whitespace-nowrap" style={{ background: `${t.color}1a`, color: t.color }}>
                    <IconoTipo className="h-3 w-3" /> {t.etiqueta.replace(" (mapa de calor)", "")}
                  </span>
                </Td>
                <Td className="hidden tabular-nums md:table-cell">{c.total_elementos}</Td>
                <Td className="hidden tabular-nums md:table-cell">{c.longitud_m ? metros(c.longitud_m) : <span className="text-text/35">—</span>}</Td>
                <Td className="hidden lg:table-cell">
                  <InterruptorVidrio activo={c.visible} onCambio={(v) => cambiarVisible(c, v)}>{c.visible ? "Sí" : "No"}</InterruptorVidrio>
                </Td>
                <Td className="hidden text-[0.78rem] text-text/60 xl:table-cell">
                  <p className="truncate">{fechaHora(c.creado_en)}</p>
                  <p className="truncate text-[0.7rem] text-text/45">{c.creado_por}</p>
                </Td>
                <Td className="text-right">
                  <div className="inline-flex items-center gap-1">
                    <button type="button" onClick={() => setEditando(c)} className={botonAccion()} title="Editar"><Pencil className="h-4 w-4" /></button>
                    <button type="button" onClick={() => setEliminando(c)} className={botonAccion("peligro")} title="Eliminar"><Trash2 className="h-4 w-4" /></button>
                  </div>
                </Td>
              </tr>
            );
          })}
        </tbody>
      </TablaVidrio>

      <ModalImportarCapa
        abierto={importando}
        onCerrar={() => setImportando(false)}
        onImportada={(c) => {
          setImportando(false);
          setAviso(`Capa "${c.nombre}" importada: ${c.total_elementos} elemento${c.total_elementos === 1 ? "" : "s"}${c.longitud_m ? ` · ${metros(c.longitud_m)} de línea` : ""}. Ya se puede prender en el mapa.`);
          cargar();
        }}
      />
      {/* Quitar/agregar archivos se aplica al momento: se recarga la tabla sin cerrar la ventana. */}
      <ModalEditarCapa capa={editando} onCerrar={() => setEditando(null)} onGuardada={() => { setEditando(null); cargar(); }} onArchivos={cargar} />
      <EliminarCapa capa={eliminando} onCancelar={() => setEliminando(null)} onEliminada={() => { setEliminando(null); cargar(); }} />
    </main>
  );
}

/** El formulario de importar, ahora en una ventana. */
function ModalImportarCapa({ abierto, onCerrar, onImportada }: { abierto: boolean; onCerrar: () => void; onImportada: (c: Capa) => void }) {
  // Uno o varios: si son varios se juntan en una sola capa.
  const [archivos, setArchivos] = useState<File[]>([]);
  const [nombre, setNombre] = useState("");
  const [tipo, setTipo] = useState<TipoCapa>("fibra");
  const [color, setColor] = useState(TIPOS[0].color);
  const [icono, setIcono] = useState("punto");
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!abierto) return;
    setArchivos([]);
    setNombre("");
    setTipo("fibra");
    setColor(TIPOS[0].color);
    setIcono("punto");
    setError(null);
  }, [abierto]);

  /** Agrega archivos a la lista (sin repetir el mismo nombre). */
  function agregar(lista: FileList | null) {
    // Copia YA: el FileList es "vivo" y se vacía cuando se limpia el <input>
    // (justo después de llamar aquí), antes de que React corra el updater.
    const elegidos = lista ? Array.from(lista) : [];
    if (!elegidos.length) return;
    setError(null);
    setArchivos((prev) => {
      const nuevos = [...prev];
      for (const f of elegidos) if (!nuevos.some((x) => x.name === f.name)) nuevos.push(f);
      if (nuevos.length > MAX_ARCHIVOS) {
        setError(`Máximo ${MAX_ARCHIVOS} archivos por capa`);
        return nuevos.slice(0, MAX_ARCHIVOS);
      }
      return nuevos;
    });
  }

  const nombreSugerido = archivos.length === 1 ? archivos[0].name.replace(/\.[^.]+$/, "") : "";

  async function importar(e: FormEvent) {
    e.preventDefault();
    if (!archivos.length) return;
    if (!nombre.trim() && !nombreSugerido) {
      setError("Con varios archivos, ponle un nombre a la capa");
      return;
    }
    setSubiendo(true);
    setError(null);
    const fd = new FormData();
    for (const a of archivos) fd.append("archivos", a);
    fd.append("nombre", nombre.trim() || nombreSugerido);
    fd.append("tipo", tipo);
    fd.append("color", color);
    if (tipo !== "incidentes") fd.append("icono", icono);
    try {
      const { data } = await api.post("/capas/importar", fd);
      onImportada(data.data);
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setSubiendo(false);
    }
  }

  return (
    <Modal abierto={abierto} titulo="Importar capa" onCerrar={onCerrar} tamano="ancho" bloqueado={subiendo}>
      <form onSubmit={importar}>
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            agregar(e.dataTransfer.files);
          }}
          onClick={() => inputRef.current?.click()}
          className="flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-border px-4 py-4 transition-colors hover:border-guinda/50 hover:bg-guinda/[0.03]"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-guinda/10 text-guinda"><FileUp className="h-5 w-5" /></span>
          <div className="min-w-0 text-sm">
            <p className="truncate font-semibold">
              {archivos.length ? "Agregar más archivos" : "Elige o arrastra uno o varios archivos"}
            </p>
            <p className="text-[0.78rem] text-text-dim">.kmz, .kml, .csv o .geojson · varios se juntan en una sola capa</p>
          </div>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".kmz,.kml,.csv,.txt,.geojson,.json"
            className="hidden"
            onChange={(e) => {
              agregar(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        {archivos.length > 0 && (
          <div className="mt-3">
            <p className="mb-1.5 text-[0.78rem] text-text-dim">
              {archivos.length === 1 ? "1 archivo" : <><strong className="text-text">{archivos.length} archivos</strong> → se agrupan en una sola capa</>}
            </p>
            <ul className="max-h-40 divide-y divide-border overflow-y-auto rounded-lg border border-border text-sm">
              {archivos.map((a) => (
                <li key={a.name} className="flex items-center justify-between gap-3 px-3 py-1.5">
                  <span className="min-w-0 truncate" title={a.name}>{a.name}</span>
                  <span className="flex shrink-0 items-center gap-2 text-[0.75rem] text-text-dim">
                    {a.size >= 1024 * 1024 ? `${(a.size / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(a.size / 1024))} KB`}
                    <button
                      type="button"
                      onClick={() => setArchivos((l) => l.filter((x) => x !== a))}
                      disabled={subiendo}
                      className="rounded p-0.5 hover:bg-danger/10 hover:text-danger"
                      aria-label={`Quitar ${a.name}`}
                      title="Quitar"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <label className={`${etiquetaCampo} mt-4`}>Nombre{archivos.length > 1 && " de la capa"}</label>
        <input
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          maxLength={100}
          required={archivos.length > 1}
          placeholder={nombreSugerido || (archivos.length > 1 ? "Ej. Sitios de repetición (todas las regiones)" : "Ej. Fibra troncal 2026")}
          className={`${inputClase} w-full`}
        />

        <label className={`${etiquetaCampo} mt-4`}>Tipo</label>
        <div className="grid gap-2 sm:grid-cols-3">
          {TIPOS.map((t) => {
            const Icono = t.icono;
            return (
              <label key={t.valor} className={`flex cursor-pointer gap-2.5 rounded-lg border p-3 transition-colors ${tipo === t.valor ? "border-guinda/50 bg-guinda/5" : "border-border hover:border-guinda/30"}`}>
                <input type="radio" name="tipo" value={t.valor} checked={tipo === t.valor} onChange={() => { setTipo(t.valor); setColor(t.color); }} className="mt-0.5 accent-[var(--color-guinda)]" />
                <span>
                  <span className="inline-flex items-center gap-1.5 text-sm font-semibold"><Icono className="h-4 w-4" style={{ color: t.color }} /> {t.etiqueta}</span>
                  <span className="mt-0.5 block text-[0.76rem] text-text-dim">{t.ayuda}</span>
                </span>
              </label>
            );
          })}
        </div>

        <label className={`${etiquetaCampo} mt-4`}>Color</label>
        <div className="flex items-center gap-2">
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-9 w-14 cursor-pointer rounded border border-border bg-bg-panel p-1" />
          <span className="font-mono text-[0.78rem] text-text-dim">{color}</span>
        </div>

        {tipo !== "incidentes" && (
          <>
            <label className={`${etiquetaCampo} mt-4`}>Ícono de los puntos <span className="text-text-dim/70">(si el archivo trae puntos)</span></label>
            <SelectorIcono valor={icono} onCambio={setIcono} color={color} />
          </>
        )}

        <p className="mt-3 text-[0.78rem] text-text-dim">
          CSV de incidentes: columnas <code>latitud</code> y <code>longitud</code> (o lat/lon); opcionales <code>peso</code>/<code>total</code>, <code>tipo</code> y <code>descripcion</code>. Separador coma o punto y coma.
        </p>
        {error && <p className={`mt-4 ${mensajeError}`}>{error}</p>}
        <div className={pieModal}>
          <button type="button" onClick={onCerrar} disabled={subiendo} className={chipBoton}>Cancelar</button>
          <button type="submit" disabled={subiendo || !archivos.length} className={botonPrimario}>
            {subiendo ? "Importando…" : archivos.length > 1 ? `Importar ${archivos.length} archivos como una capa` : "Importar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

interface ArchivoDeCapa { archivo: string; elementos: number; longitud_m: number | null }

/**
 * Los archivos que forman la capa: quitar uno (se borran solo sus elementos)
 * o agregar más (uno con el mismo nombre reemplaza al que ya estaba).
 * Se aplica al momento, aparte del botón Guardar.
 */
function ArchivosCapa({ capa, onCambio }: { capa: Capa; onCambio: () => void }) {
  const [archivos, setArchivos] = useState<ArchivoDeCapa[] | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null); // "agregar" o el archivo que se está quitando
  const [porQuitar, setPorQuitar] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setArchivos(null);
    setError(null);
    setAviso(null);
    setPorQuitar(null);
    api.get(`/capas/${capa.id_capa}/archivos`)
      .then((r) => setArchivos(r.data.data))
      .catch((e) => setError(mensajeDeError(e)));
  }, [capa.id_capa]);

  async function agregar(lista: FileList | null) {
    if (!lista?.length) return;
    if (lista.length > MAX_ARCHIVOS) return setError(`Máximo ${MAX_ARCHIVOS} archivos a la vez`);
    const fd = new FormData();
    for (const f of Array.from(lista)) fd.append("archivos", f);
    setOcupado("agregar");
    setError(null);
    setAviso(null);
    try {
      const { data } = await api.post(`/capas/${capa.id_capa}/archivos`, fd);
      setArchivos(data.data.archivos);
      const { agregados, reemplazados } = data.data;
      setAviso(
        [agregados && `${agregados} agregado${agregados === 1 ? "" : "s"}`, reemplazados && `${reemplazados} reemplazado${reemplazados === 1 ? "" : "s"} (mismo nombre)`]
          .filter(Boolean)
          .join(" · ")
      );
      onCambio();
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setOcupado(null);
    }
  }

  async function quitar(archivo: string) {
    setOcupado(archivo);
    setError(null);
    setAviso(null);
    try {
      const { data } = await api.delete(`/capas/${capa.id_capa}/archivos`, { data: { archivo } });
      setArchivos(data.data.archivos);
      setAviso(`"${archivo}" quitado de la capa`);
      onCambio();
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setOcupado(null);
      setPorQuitar(null);
    }
  }

  const soloUno = (archivos?.length ?? 0) <= 1;

  return (
    <div className="mt-5 border-t border-border pt-4">
      <div className="mb-2 flex items-center justify-between gap-3">
        <label className={`${etiquetaCampo} !mb-0`}>
          Archivos de la capa {archivos && <span className="tabular-nums">({archivos.length})</span>}
        </label>
        <button type="button" onClick={() => inputRef.current?.click()} disabled={ocupado !== null || !archivos} className={`inline-flex items-center gap-1.5 ${chipBoton} disabled:opacity-50`}>
          {ocupado === "agregar" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
          {ocupado === "agregar" ? "Agregando…" : "Agregar archivos"}
        </button>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".kmz,.kml,.csv,.txt,.geojson,.json"
          className="hidden"
          onChange={(e) => {
            agregar(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {!archivos && !error && <p className="flex items-center gap-2 text-[0.8rem] text-text-dim"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Cargando archivos…</p>}
      {archivos && (
        <ul className="max-h-48 divide-y divide-border overflow-y-auto rounded-lg border border-border text-sm">
          {archivos.map((a) => (
            <li key={a.archivo} className="flex items-center justify-between gap-3 px-3 py-1.5">
              <span className="flex min-w-0 items-center gap-2">
                <FileUp className="h-3.5 w-3.5 shrink-0 text-text-dim" />
                <span className="truncate" title={a.archivo}>{a.archivo}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2 text-[0.75rem] text-text-dim">
                {a.elementos} elem.{a.longitud_m ? ` · ${metros(a.longitud_m)}` : ""}
                {porQuitar === a.archivo ? (
                  <span className="inline-flex items-center gap-1">
                    <button type="button" onClick={() => quitar(a.archivo)} disabled={ocupado !== null} className="rounded bg-danger px-2 py-0.5 text-[0.72rem] font-semibold text-white hover:bg-danger-strong">
                      {ocupado === a.archivo ? "Quitando…" : "Quitar"}
                    </button>
                    <button type="button" onClick={() => setPorQuitar(null)} disabled={ocupado !== null} className="rounded px-1.5 py-0.5 text-[0.72rem] hover:bg-bg-panel-alt">No</button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPorQuitar(a.archivo)}
                    disabled={ocupado !== null || soloUno}
                    className="rounded p-1 hover:bg-danger/10 hover:text-danger disabled:pointer-events-none disabled:opacity-30"
                    title={soloUno ? "Es el único archivo: para quitarlo elimina la capa" : "Quitar este archivo de la capa"}
                    aria-label={`Quitar ${a.archivo}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1.5 text-[0.75rem] text-text-dim">
        Se aplica al momento. Un archivo con el mismo nombre que uno ya cargado lo reemplaza (sirve para actualizarlo).
      </p>
      {aviso && <p className={`mt-2 ${mensajeExito}`}>{aviso}</p>}
      {error && <p className={`mt-2 ${mensajeError}`}>{error}</p>}
    </div>
  );
}

function ModalEditarCapa({ capa, onCerrar, onGuardada, onArchivos }: { capa: Capa | null; onCerrar: () => void; onGuardada: () => void; onArchivos: () => void }) {
  const [nombre, setNombre] = useState("");
  const [tipo, setTipo] = useState<TipoCapa>("fibra");
  const [color, setColor] = useState("#2563eb");
  const [visible, setVisible] = useState(true);
  const [icono, setIcono] = useState("punto");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (capa) {
      setNombre(capa.nombre);
      setTipo(capa.tipo);
      setColor(capa.color);
      setVisible(capa.visible);
      setIcono(infoIcono(capa.icono).id);
      setError(null);
    }
  }, [capa]);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!capa) return;
    setGuardando(true);
    setError(null);
    try {
      await api.put(`/capas/${capa.id_capa}`, { nombre: nombre.trim(), tipo, color, visible, icono });
      onGuardada();
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal abierto={capa !== null} titulo="Editar capa" descripcion={capa?.nombre} onCerrar={onCerrar} bloqueado={guardando}>
      <form onSubmit={guardar}>
        <label className={etiquetaCampo}>Nombre</label>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={100} required className={`${inputClase} w-full`} />
        <label className={`${etiquetaCampo} mt-3`}>Tipo</label>
        <select value={tipo} onChange={(e) => setTipo(e.target.value as TipoCapa)} className={`${inputClase} w-full`}>
          {TIPOS.map((t) => <option key={t.valor} value={t.valor}>{t.etiqueta}</option>)}
        </select>
        <div className="mt-3 flex items-end gap-6">
          <div>
            <label className={etiquetaCampo}>Color</label>
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-9 w-14 cursor-pointer rounded border border-border bg-bg-panel p-1" />
          </div>
          <label className="mb-2 inline-flex items-center gap-2 text-sm">
            <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} className="h-4 w-4 accent-accent" /> Visible por omisión
          </label>
        </div>
        {tipo !== "incidentes" && (
          <>
            <label className={`${etiquetaCampo} mt-4`}>Ícono de los puntos</label>
            <SelectorIcono valor={icono} onCambio={setIcono} color={color} />
          </>
        )}
        {capa && <ArchivosCapa capa={capa} onCambio={onArchivos} />}
        {error && <p className={`mt-3 ${mensajeError}`}>{error}</p>}
        <div className={pieModal}>
          <button type="button" onClick={onCerrar} disabled={guardando} className={chipBoton}>Cancelar</button>
          <button type="submit" disabled={guardando || !nombre.trim()} className={botonPrimario}>{guardando ? "Guardando…" : "Guardar"}</button>
        </div>
      </form>
    </Modal>
  );
}

function EliminarCapa({ capa, onCancelar, onEliminada }: { capa: Capa | null; onCancelar: () => void; onEliminada: () => void }) {
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function eliminar() {
    if (!capa) return;
    setProcesando(true);
    setError(null);
    try {
      await api.delete(`/capas/${capa.id_capa}`);
      onEliminada();
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setProcesando(false);
    }
  }
  return (
    <DialogoConfirmar abierto={capa !== null} nombre={capa?.nombre ?? ""} advertencia="La capa deja de verse en el mapa. Se puede volver a importar desde el archivo original." procesando={procesando} error={error} onConfirmar={eliminar} onCancelar={onCancelar} />
  );
}
