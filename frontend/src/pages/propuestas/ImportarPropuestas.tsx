import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, FileUp, Upload } from "lucide-react";
import api, { mensajeDeError } from "../../api/axios";
import Modal from "../../components/Modal";
import { ESTADOS_PROPUESTA, botonPrimario, chipBoton, infoEstado, mensajeError, pieModal } from "../../lib/estilos";
import { coordenada } from "../../lib/formato";
import type { Propuesta } from "../../types";

interface PuntoVista {
  indice: number;
  nombre: string;
  descripcion: string | null;
  latitud: number;
  longitud: number;
  municipio: string | null;
  duplicado: { tipo: "propuesta" | "pmi" | "archivo"; clave: string; distancia_m: number } | null;
}

const TEXTO_DUPLICADO = { pmi: "Ya hay un PMI", propuesta: "Ya hay una propuesta", archivo: "Repetido en el archivo" } as const;

/**
 * Carga masiva de propuestas desde un KMZ/KML/CSV/GeoJSON en dos pasos:
 * elegir archivo → revisar la vista previa (se pueden desmarcar puntos y
 * corregir nombres) → importar. Los que ya existen (PMI o propuesta a menos
 * de 15 m) llegan desmarcados.
 */
export default function ImportarPropuestas({ abierto, onCerrar, onImportadas }: {
  abierto: boolean;
  onCerrar: () => void;
  onImportadas: (nuevas: Propuesta[]) => void;
}) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [importando, setImportando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [puntos, setPuntos] = useState<PuntoVista[] | null>(null);
  const [ignorados, setIgnorados] = useState(0);
  const [marcados, setMarcados] = useState<Set<number>>(new Set());
  const [nombres, setNombres] = useState<Record<number, string>>({});
  // Estado con el que nace cada propuesta (por omisión, "en análisis").
  const [estadoGeneral, setEstadoGeneral] = useState("en_analisis");
  const [estados, setEstados] = useState<Record<number, string>>({});
  const inputRef = useRef<HTMLInputElement>(null);

  // Cada vez que se abre, empieza de cero.
  useEffect(() => {
    if (!abierto) return;
    setArchivo(null);
    setPuntos(null);
    setError(null);
    setMarcados(new Set());
    setNombres({});
    setIgnorados(0);
    setEstadoGeneral("en_analisis");
    setEstados({});
  }, [abierto]);

  async function leer(f: File) {
    setArchivo(f);
    setLeyendo(true);
    setError(null);
    setPuntos(null);
    const fd = new FormData();
    fd.append("archivo", f);
    try {
      const { data } = await api.post("/propuestas/importar/vista-previa", fd);
      const ps: PuntoVista[] = data.data.puntos;
      setPuntos(ps);
      setIgnorados(data.data.ignorados);
      setMarcados(new Set(ps.filter((p) => !p.duplicado).map((p) => p.indice)));
      setNombres(Object.fromEntries(ps.map((p) => [p.indice, p.nombre])));
      setEstados(Object.fromEntries(ps.map((p) => [p.indice, estadoGeneral])));
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setLeyendo(false);
    }
  }

  async function importar() {
    if (!puntos || !archivo) return;
    setImportando(true);
    setError(null);
    try {
      const elegidos = puntos
        .filter((p) => marcados.has(p.indice))
        .map((p) => ({ nombre: (nombres[p.indice] ?? p.nombre).trim() || p.nombre, descripcion: p.descripcion, latitud: p.latitud, longitud: p.longitud, estado: estados[p.indice] ?? estadoGeneral }));
      const { data } = await api.post("/propuestas/importar", { archivo: archivo.name, puntos: elegidos });
      onImportadas(data.data);
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setImportando(false);
    }
  }

  const duplicados = useMemo(() => puntos?.filter((p) => p.duplicado).length ?? 0, [puntos]);
  const todos = puntos !== null && puntos.length > 0 && marcados.size === puntos.length;

  function alternar(i: number) {
    setMarcados((m) => {
      const n = new Set(m);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });
  }

  return (
    <Modal abierto={abierto} titulo="Cargar propuestas desde archivo" descripcion={archivo?.name} onCerrar={onCerrar} tamano="ancho" bloqueado={importando}>
      {/* Paso 1: archivo */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files?.[0];
          if (f) leer(f);
        }}
        onClick={() => inputRef.current?.click()}
        className="flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-border px-4 py-4 transition-colors hover:border-guinda/50 hover:bg-guinda/[0.03]"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-guinda/10 text-guinda">
          {leyendo ? <Upload className="h-5 w-5 animate-pulse" /> : <FileUp className="h-5 w-5" />}
        </span>
        <div className="min-w-0 text-sm">
          <p className="font-semibold">{leyendo ? "Leyendo archivo…" : archivo ? archivo.name : "Elige o arrastra un archivo"}</p>
          <p className="text-[0.78rem] text-text-dim">KMZ o KML con un marcador por propuesta (también CSV con latitud/longitud o GeoJSON). El nombre de cada marcador será el nombre de la propuesta.</p>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept=".kmz,.kml,.csv,.txt,.geojson,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) leer(f);
            e.target.value = "";
          }}
        />
      </div>

      {error && <p className={`mt-4 ${mensajeError}`}>{error}</p>}

      {/* Paso 2: vista previa */}
      {puntos && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.82rem]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ok"><CheckCircle2 className="h-4 w-4" /> {puntos.length} punto{puntos.length === 1 ? "" : "s"} en el archivo</span>
            {duplicados > 0 && (
              <span className="inline-flex items-center gap-1.5 text-warning-strong"><AlertTriangle className="h-4 w-4" /> {duplicados} parece{duplicados === 1 ? "" : "n"} repetido{duplicados === 1 ? "" : "s"} (desmarcado{duplicados === 1 ? "" : "s"})</span>
            )}
            {ignorados > 0 && <span className="text-text-dim">{ignorados} línea{ignorados === 1 ? "" : "s"} o polígono{ignorados === 1 ? "" : "s"} ignorado{ignorados === 1 ? "" : "s"}</span>}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-black/[0.03] px-3 py-2">
            <span className="text-[0.8rem] font-semibold">Estado para todas:</span>
            {ESTADOS_PROPUESTA.map((e) => {
              const activo = estadoGeneral === e.valor && puntos.every((p) => (estados[p.indice] ?? estadoGeneral) === e.valor);
              return (
                <button
                  key={e.valor}
                  type="button"
                  onClick={() => {
                    setEstadoGeneral(e.valor);
                    setEstados(Object.fromEntries(puntos.map((p) => [p.indice, e.valor])));
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.75rem] font-semibold transition-all ${activo ? "text-white shadow-sm" : "hover:brightness-95"}`}
                  style={activo ? { background: e.color } : { background: `${e.color}1a`, color: e.color }}
                >
                  {!activo && <span className="h-1.5 w-1.5 rounded-full" style={{ background: e.color }} />}
                  {e.etiqueta}
                </button>
              );
            })}
            <span className="text-[0.75rem] text-text-dim">· o cámbialo por propuesta en la tabla</span>
          </div>

          <div className="scroll-vidrio mt-3 max-h-[45vh] overflow-auto rounded-xl border border-border">
            <table className="w-full min-w-[760px] border-separate border-spacing-0 text-sm">
              <thead>
                <tr className="text-left text-[0.72rem] font-semibold tracking-wide text-text-dim uppercase">
                  <th className="sticky top-0 z-10 w-10 border-b border-border bg-bg-panel px-3 py-2">
                    <input
                      type="checkbox"
                      checked={todos}
                      onChange={() => setMarcados(todos ? new Set() : new Set(puntos.map((p) => p.indice)))}
                      className="h-4 w-4 accent-[var(--color-guinda)]"
                      aria-label="Marcar todos"
                    />
                  </th>
                  <th className="sticky top-0 z-10 border-b border-border bg-bg-panel px-3 py-2">Nombre</th>
                  <th className="sticky top-0 z-10 border-b border-border bg-bg-panel px-3 py-2">Estado</th>
                  <th className="sticky top-0 z-10 border-b border-border bg-bg-panel px-3 py-2">Municipio</th>
                  <th className="sticky top-0 z-10 border-b border-border bg-bg-panel px-3 py-2">Coordenadas</th>
                  <th className="sticky top-0 z-10 border-b border-border bg-bg-panel px-3 py-2">Revisión</th>
                </tr>
              </thead>
              <tbody>
                {puntos.map((p) => {
                  const marcado = marcados.has(p.indice);
                  return (
                    <tr key={p.indice} className={marcado ? "" : "opacity-55"}>
                      <td className="border-b border-border px-3 py-1.5">
                        <input type="checkbox" checked={marcado} onChange={() => alternar(p.indice)} className="h-4 w-4 accent-[var(--color-guinda)]" aria-label={`Importar ${p.nombre}`} />
                      </td>
                      <td className="border-b border-border px-3 py-1.5">
                        <input
                          value={nombres[p.indice] ?? p.nombre}
                          onChange={(e) => setNombres((n) => ({ ...n, [p.indice]: e.target.value }))}
                          maxLength={100}
                          className="w-full rounded-md border border-transparent bg-transparent px-1.5 py-1 hover:border-border focus:border-guinda/40 focus:bg-white focus:outline-none"
                        />
                      </td>
                      <td className="border-b border-border px-3 py-1.5">
                        <select
                          value={estados[p.indice] ?? estadoGeneral}
                          onChange={(e) => setEstados((x) => ({ ...x, [p.indice]: e.target.value }))}
                          className="rounded-full border-0 px-2 py-1 text-[0.75rem] font-semibold outline-none focus:ring-2 focus:ring-guinda/20"
                          style={{ background: `${infoEstado(estados[p.indice] ?? estadoGeneral).color}1a`, color: infoEstado(estados[p.indice] ?? estadoGeneral).color }}
                          aria-label={`Estado de ${p.nombre}`}
                        >
                          {ESTADOS_PROPUESTA.map((e) => <option key={e.valor} value={e.valor} style={{ color: "#171717" }}>{e.etiqueta}</option>)}
                        </select>
                      </td>
                      <td className="border-b border-border px-3 py-1.5 whitespace-nowrap">{p.municipio ?? <span className="text-danger">Fuera de Oaxaca</span>}</td>
                      <td className="border-b border-border px-3 py-1.5 font-mono text-[0.72rem] whitespace-nowrap text-text-dim">{coordenada(p.latitud, 5)}, {coordenada(p.longitud, 5)}</td>
                      <td className="border-b border-border px-3 py-1.5 text-[0.75rem] whitespace-nowrap">
                        {p.duplicado ? (
                          <span className="text-warning-strong">{TEXTO_DUPLICADO[p.duplicado.tipo]} a {p.duplicado.distancia_m} m{p.duplicado.tipo !== "archivo" && ` (${p.duplicado.clave})`}</span>
                        ) : (
                          <span className="text-ok">Nueva</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <div className={pieModal}>
        <button type="button" onClick={onCerrar} disabled={importando} className={chipBoton}>Cancelar</button>
        <button type="button" onClick={importar} disabled={importando || !puntos || marcados.size === 0} className={botonPrimario}>
          {importando ? "Importando…" : `Importar ${marcados.size} propuesta${marcados.size === 1 ? "" : "s"}`}
        </button>
      </div>
    </Modal>
  );
}
