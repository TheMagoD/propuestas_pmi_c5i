import { useEffect, useMemo, useState } from "react";
import { Cctv, Check, Copy, Database, ExternalLink, FileSpreadsheet, FileUp, MapPin, MapPinned, Target } from "lucide-react";
import { Link } from "react-router-dom";
import * as XLSX from "xlsx";
import api, { mensajeDeError } from "../../api/axios";
import ComboBusqueda from "../../components/ComboBusqueda";
import {
  BotonLimpiar, BuscadorVidrio, Encabezado, InterruptorVidrio, Kpi, TablaVidrio, Td, Th,
  Paginacion, barraFiltrosVidrio, botonAccion, usePaginacion, botonGuinda, botonVerde, campoVidrio, paginaVidrio,
} from "../../components/vidrio";
import { mensajeError } from "../../lib/estilos";
import { coordenada, enlaceGoogleMaps, fechaHora } from "../../lib/formato";
import { SIN_MUNICIPIO, contarPorMunicipio, distanciaM } from "../../lib/mapa";
import type { PmiBase, Propuesta, ResumenPmi } from "../../types";

/** Radio para contar propuestas "cerca" de un PMI. */
const RADIO_CERCA_M = 500;

const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * PMI existentes (los que se importan de monitoreoc5): consulta, filtros y
 * acciones. Aquí no se editan: la única fuente de PMI es la importación.
 */
export default function PmiPage() {
  const [pmis, setPmis] = useState<PmiBase[]>([]);
  const [propuestas, setPropuestas] = useState<Propuesta[]>([]);
  const [resumen, setResumen] = useState<ResumenPmi | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [busqueda, setBusqueda] = useState("");
  const [municipio, setMunicipio] = useState<string | null>(null);
  const [conNoVigentes, setConNoVigentes] = useState(false);
  const [soloConPropuestas, setSoloConPropuestas] = useState(false);
  const [copiado, setCopiado] = useState<number | null>(null);

  useEffect(() => {
    Promise.all([api.get("/pmi", { params: { todos: 1 } }), api.get("/pmi/resumen"), api.get("/propuestas")])
      .then(([p, r, pr]) => {
        setPmis(p.data.data);
        setResumen(r.data.data);
        setPropuestas(pr.data.data);
      })
      .catch((e) => setError(mensajeDeError(e)))
      .finally(() => setCargando(false));
  }, []);

  // Propuestas a menos de RADIO_CERCA_M de cada PMI (descarte rápido por caja antes de medir).
  const cercanas = useMemo(() => {
    const m = new Map<number, number>();
    const caja = RADIO_CERCA_M / 100000; // ~grados
    for (const p of pmis) {
      let n = 0;
      for (const x of propuestas) {
        if (Math.abs(x.latitud - p.latitud) > caja || Math.abs(x.longitud - p.longitud) > caja) continue;
        if (distanciaM(p.latitud, p.longitud, x.latitud, x.longitud) <= RADIO_CERCA_M) n++;
      }
      m.set(p.id_pmi_base, n);
    }
    return m;
  }, [pmis, propuestas]);

  const base = useMemo(() => (conNoVigentes ? pmis : pmis.filter((p) => p.vigente)), [pmis, conNoVigentes]);

  const municipios = useMemo(
    () => contarPorMunicipio(base, []).map((m) => ({ valor: m.clave, etiqueta: m.nombre, detalle: String(m.pmi) })),
    [base]
  );

  const filtrados = useMemo(() => {
    const q = normalizar(busqueda.trim());
    return base.filter(
      (p) =>
        (!municipio || (p.municipio_clave ?? SIN_MUNICIPIO) === municipio) &&
        (!soloConPropuestas || (cercanas.get(p.id_pmi_base) ?? 0) > 0) &&
        (!q || [p.clave, p.nombre, p.direccion, p.localidad, p.municipio_nombre].some((x) => x && normalizar(x).includes(q)))
    );
  }, [base, busqueda, municipio, soloConPropuestas, cercanas]);

  const pag = usePaginacion(filtrados);

  const hayFiltros = Boolean(busqueda || municipio || soloConPropuestas || conNoVigentes);

  async function copiar(p: PmiBase) {
    try {
      await navigator.clipboard.writeText(`${p.latitud}, ${p.longitud}`);
      setCopiado(p.id_pmi_base);
      setTimeout(() => setCopiado((c) => (c === p.id_pmi_base ? null : c)), 1500);
    } catch {
      setError("No se pudo copiar al portapapeles");
    }
  }

  function exportar() {
    const datos = filtrados.map((p) => ({
      Clave: p.clave,
      Nombre: p.nombre ?? "",
      Dirección: p.direccion ?? "",
      Municipio: p.municipio_nombre ?? p.municipio_origen ?? "",
      Localidad: p.localidad ?? "",
      Latitud: p.latitud,
      Longitud: p.longitud,
      [`Propuestas a menos de ${RADIO_CERCA_M} m`]: cercanas.get(p.id_pmi_base) ?? 0,
      Vigente: p.vigente ? "SÍ" : "NO",
      "Importado el": fechaHora(p.importado_en),
      "Google Maps": enlaceGoogleMaps(p.latitud, p.longitud),
    }));
    const ws = XLSX.utils.json_to_sheet(datos);
    ws["!cols"] = [{ wch: 14 }, { wch: 32 }, { wch: 40 }, { wch: 26 }, { wch: 22 }, { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 9 }, { wch: 18 }, { wch: 30 }];
    const libro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(libro, ws, "PMI");
    XLSX.writeFile(libro, `pmi-existentes-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  return (
    <main className={paginaVidrio}>
      <Encabezado
        antetitulo="Inventario"
        titulo="PMI existentes"
        descripcion="Los PMI importados de monitoreoc5. Aquí se consultan; para actualizarlos, vuelve a importar el archivo."
        acciones={
          <>
            <Link to="/importar-pmi" className={botonGuinda}><FileUp className="h-4 w-4" /> Importar PMI</Link>
            <button type="button" onClick={exportar} disabled={!filtrados.length} className={botonVerde}>
              <FileSpreadsheet className="h-4 w-4" /> Descargar Excel ({filtrados.length})
            </button>
          </>
        }
      />

      {resumen && (
        <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <Kpi etiqueta="PMI vigentes" valor={resumen.vigentes} icono={<Cctv className="h-5 w-5" />} gradiente="from-neutral-500 to-neutral-700" />
          <Kpi etiqueta="Municipios con PMI" valor={resumen.municipios} icono={<MapPinned className="h-5 w-5" />} gradiente="from-sky-500 to-indigo-500" />
          <Kpi etiqueta="Con propuestas cerca" valor={pmis.filter((p) => p.vigente && (cercanas.get(p.id_pmi_base) ?? 0) > 0).length} detalle={`a menos de ${RADIO_CERCA_M} m`} icono={<Target className="h-5 w-5" />} gradiente="from-guinda to-guinda-soft" />
          <Kpi etiqueta="Última importación" valor={<span className="text-[1.05rem]">{resumen.ultima_importacion ? fechaHora(resumen.ultima_importacion) : "—"}</span>} detalle={resumen.no_vigentes ? `${resumen.no_vigentes} ya no vigentes` : undefined} icono={<Database className="h-5 w-5" />} gradiente="from-emerald-500 to-teal-600" />
        </section>
      )}

      <section className={barraFiltrosVidrio}>
        <BuscadorVidrio valor={busqueda} onCambio={setBusqueda} placeholder="Buscar clave, nombre, dirección…" />
        <div className="w-full sm:w-[240px]">
          <ComboBusqueda
            valor={municipio}
            onCambio={setMunicipio}
            textoTodos="Todos los municipios"
            placeholder="Escribe un municipio…"
            opciones={municipios}
            claseCampo={campoVidrio}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3 xl:ml-auto">
          <InterruptorVidrio activo={soloConPropuestas} onCambio={setSoloConPropuestas}>Con propuestas cerca</InterruptorVidrio>
          <InterruptorVidrio activo={conNoVigentes} onCambio={setConNoVigentes}>Incluir no vigentes</InterruptorVidrio>
          {hayFiltros && (
            <BotonLimpiar onClick={() => { setBusqueda(""); setMunicipio(null); setSoloConPropuestas(false); setConNoVigentes(false); }} />
          )}
        </div>
      </section>

      {error && <p className={mensajeError}>{error}</p>}

      <TablaVidrio scrollRef={pag.scrollRef} pie={<Paginacion {...pag} nombre={filtrados.length === base.length ? "PMI" : `PMI (de ${base.length})`} />}>
        <thead>
          <tr>
            <Th>PMI</Th>
            <Th className="hidden w-[190px] md:table-cell">Municipio</Th>
            <Th className="hidden w-[170px] lg:table-cell">Coordenadas</Th>
            <Th className="w-[120px]">Propuestas cerca</Th>
            <Th className="w-[136px] text-right">Acciones</Th>
          </tr>
        </thead>
        <tbody>
          {!cargando && filtrados.length === 0 && (
            <tr>
              <td colSpan={6} className="px-4 py-16 text-center text-text/50">
                {pmis.length ? "No hay PMI con esos filtros." : <>Aún no hay PMI. <Link to="/importar-pmi" className="font-semibold text-guinda hover:underline">Impórtalos de monitoreoc5</Link>.</>}
              </td>
            </tr>
          )}
          {pag.visibles.map((p) => {
            const n = cercanas.get(p.id_pmi_base) ?? 0;
            return (
              <tr key={p.id_pmi_base} className={`group transition-colors hover:bg-white/45 ${p.vigente ? "" : "opacity-60"}`}>
                <Td>
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-neutral-600 text-white shadow-sm">
                      <Cctv className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold" title={p.nombre ?? ""}>{p.nombre ?? "PMI sin nombre"}</p>
                      <p className="truncate font-mono text-[0.7rem] text-text/50">
                        {p.clave}
                        {!p.vigente && <span className="ml-1.5 rounded-full bg-danger/10 px-1.5 py-px font-sans font-semibold text-danger">No vigente</span>}
                      </p>
                      <p className="truncate text-[0.72rem] text-text/60 md:hidden">{p.municipio_nombre ?? p.municipio_origen ?? "Sin municipio"}</p>
                    </div>
                  </div>
                </Td>
                <Td className="hidden md:table-cell">
                  <p className="truncate">{p.municipio_nombre ?? <span className="text-warning-strong">{p.municipio_origen ?? "Sin municipio"}</span>}</p>
                  {p.localidad && <p className="truncate text-[0.72rem] text-text/50">{p.localidad}</p>}
                </Td>
                <Td className="hidden font-mono text-[0.72rem] whitespace-nowrap text-text/60 lg:table-cell">{coordenada(p.latitud, 5)}, {coordenada(p.longitud, 5)}</Td>
                <Td>
                  {n > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-guinda/10 px-2 py-0.5 text-[0.72rem] font-semibold text-guinda">
                      <Target className="h-3 w-3" /> {n}
                    </span>
                  ) : (
                    <span className="text-text/35">—</span>
                  )}
                </Td>
                <Td className="text-right">
                  <div className="inline-flex items-center gap-1">
                    <Link to={`/mapa?pmi=${p.id_pmi_base}`} title="Ver en el mapa (con su distancia a la fibra)" className={botonAccion("guinda")}>
                      <MapPin className="h-4 w-4" />
                    </Link>
                    <a href={enlaceGoogleMaps(p.latitud, p.longitud)} target="_blank" rel="noreferrer" title="Abrir en Google Maps" className={botonAccion()}>
                      <ExternalLink className="h-4 w-4" />
                    </a>
                    <button type="button" onClick={() => copiar(p)} title="Copiar coordenadas" className={botonAccion()}>
                      {copiado === p.id_pmi_base ? <Check className="h-4 w-4 text-ok" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </div>
                </Td>
              </tr>
            );
          })}
        </tbody>
      </TablaVidrio>
    </main>
  );
}
