import { FormEvent, useEffect, useState } from "react";
import { Database, FileUp, MapPin } from "lucide-react";
import api, { mensajeDeError } from "../../api/axios";
import TarjetaKpi from "../../components/TarjetaKpi";
import { botonPrimario, etiquetaCampo, inputClase, mensajeAviso, mensajeError, mensajeExito, subtitulo, tarjeta, tarjetaPlana, tdClase, thClase, tituloPagina } from "../../lib/estilos";
import { fechaHora } from "../../lib/formato";
import type { Importacion, ResumenImportacionPmi, ResumenPmi } from "../../types";

/** Importar la exportación de monitoreoc5. */
export default function ImportarPmiPage() {
  const [resumen, setResumen] = useState<ResumenPmi | null>(null);
  const [importaciones, setImportaciones] = useState<Importacion[]>([]);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<ResumenImportacionPmi | null>(null);

  function cargar() {
    Promise.all([api.get("/pmi/resumen"), api.get("/importaciones")])
      .then(([r, i]) => {
        setResumen(r.data.data);
        setImportaciones(i.data.data);
      })
      .catch((e) => setError(mensajeDeError(e)));
  }
  useEffect(cargar, []);

  async function importar(e: FormEvent) {
    e.preventDefault();
    if (!archivo) return;
    setSubiendo(true);
    setError(null);
    setResultado(null);
    const fd = new FormData();
    fd.append("archivo", archivo);
    try {
      const { data } = await api.post("/pmi/importar", fd);
      setResultado(data.data);
      setArchivo(null);
      (document.getElementById("archivo-pmi") as HTMLInputElement | null)?.form?.reset();
      cargar();
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setSubiendo(false);
    }
  }

  return (
    <main className="flex w-full max-w-5xl flex-col gap-6 px-5 py-7 sm:px-8">
      <div>
        <h1 className={tituloPagina}>Importar PMI</h1>
        <p className={subtitulo}>Los postes existentes no se capturan aquí: se cargan de la exportación de monitoreoc5 o de un KMZ. Cada carga reemplaza a la anterior.</p>
      </div>

      {resumen && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <TarjetaKpi etiqueta="PMI vigentes" valor={resumen.vigentes} tono="acento" icono={<MapPin className="h-5 w-5" />} />
          <TarjetaKpi etiqueta="Municipios con PMI" valor={resumen.municipios} tono="info" icono={<Database className="h-5 w-5" />} />
          <TarjetaKpi etiqueta="Última importación" valor={<span className="text-base">{fechaHora(resumen.ultima_importacion)}</span>} tono="neutro" icono={<FileUp className="h-5 w-5" />} />
        </div>
      )}

      <form onSubmit={importar} className={tarjeta}>
        <h2 className="mb-1 text-[1.05rem] font-bold">Cargar PMI</h2>
        <ul className="mb-4 list-disc space-y-1 pl-5 text-[0.82rem] text-text-dim">
          <li>
            <strong>Exportación de monitoreoc5 (.json):</strong> en monitoreoc5, con una cuenta de administrador, entra a <strong>PMI</strong> y presiona <strong>Exportar para Propuestas de PMI</strong>.
          </li>
          <li>
            <strong>KMZ / KML:</strong> cada punto es un PMI; su <strong>nombre</strong> se usa como clave y su descripción como dirección.
          </li>
          <li>
            <strong>No se compara con lo que había:</strong> cada carga <strong>reemplaza todos los PMI</strong>. Queda solo la última que se cargó, sea JSON o KMZ.
          </li>
          <li>A cada PMI se le detecta el municipio con los límites del INEGI.</li>
        </ul>
        <label className={etiquetaCampo}>Archivo .json, .kmz o .kml *</label>
        <input id="archivo-pmi" type="file" accept=".json,application/json,.kmz,.kml" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} className={`${inputClase} w-full file:mr-3 file:rounded-md file:border-0 file:bg-accent file:px-3 file:py-1 file:text-xs file:font-semibold file:text-white md:w-1/2`} />
        {resumen && resumen.vigentes > 0 && archivo && (
          <p className={`mt-3 ${mensajeAviso}`}>
            Se quitarán los <strong>{resumen.vigentes}</strong> PMI que hay ahora y quedarán solo los de <strong>{archivo.name}</strong>.
          </p>
        )}
        {error && <p className={`mt-4 ${mensajeError}`}>{error}</p>}
        {resultado && (
          <div className={`mt-4 ${mensajeExito}`}>
            <p className="font-semibold">
              Carga terminada: {resultado.origen === "kmz" ? "KMZ / KML" : `exportación de monitoreoc5${resultado.exportado_en ? ` del ${fechaHora(resultado.exportado_en)}` : ""}`}.
            </p>
            <ul className="mt-1 grid grid-cols-2 gap-x-6 gap-y-0.5 text-[0.8rem] sm:grid-cols-3">
              <li>PMI cargados: <strong>{resultado.cargados}</strong></li>
              <li>Reemplazaron a: <strong>{resultado.reemplazados}</strong></li>
              {resultado.sin_coordenadas > 0 && <li>Sin coordenadas (omitidos): <strong>{resultado.sin_coordenadas}</strong></li>}
              {resultado.fuera_de_oaxaca > 0 && <li>Fuera de Oaxaca: <strong>{resultado.fuera_de_oaxaca}</strong></li>}
              {resultado.claves_repetidas > 0 && <li>Claves repetidas (se les agregó -2, -3…): <strong>{resultado.claves_repetidas}</strong></li>}
            </ul>
          </div>
        )}
        <div className="mt-4 flex justify-end">
          <button type="submit" disabled={subiendo || !archivo} className={botonPrimario}>{subiendo ? "Importando…" : "Importar"}</button>
        </div>
      </form>

      <div className={`${tarjetaPlana} overflow-x-auto`}>
        <table className="w-full min-w-[640px] border-collapse">
          <thead>
            <tr>
              <th className={thClase}>Fecha</th>
              <th className={thClase}>Tipo</th>
              <th className={thClase}>Archivo</th>
              <th className={thClase}>Resultado</th>
              <th className={thClase}>Usuario</th>
            </tr>
          </thead>
          <tbody>
            {importaciones.length === 0 && <tr><td colSpan={5} className={`${tdClase} py-8 text-center text-text-dim`}>Todavía no se ha importado nada.</td></tr>}
            {importaciones.map((i) => (
              <tr key={i.id_importacion} className="hover:bg-bg-panel-alt">
                <td className={`${tdClase} whitespace-nowrap`}>{fechaHora(i.fecha)}</td>
                <td className={tdClase}>{i.tipo === "pmi" ? "PMI" : "Capa"}</td>
                <td className={`${tdClase} font-mono text-[0.76rem]`}>{i.archivo ?? "(JSON directo)"}</td>
                <td className={`${tdClase} text-[0.8rem] text-text-dim`}>{describirResumen(i)}</td>
                <td className={tdClase}>{i.usuario}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}

function describirResumen(i: Importacion): string {
  const r = i.resumen as Record<string, any>;
  if (i.tipo === "pmi") {
    // Cargas nuevas (reemplazan todo) y las de antes (sincronizaban por clave).
    if (r.cargados !== undefined) return `${r.cargados} PMI (${r.origen === "kmz" ? "KMZ" : "monitoreoc5"}), reemplazaron a ${r.reemplazados ?? 0}`;
    return `${r.nuevos ?? 0} nuevos, ${r.actualizados ?? 0} actualizados, ${r.sin_cambio ?? 0} sin cambio, ${r.no_vigentes ?? 0} no vigentes`;
  }
  return `${r.nombre ?? ""} (${r.tipo ?? ""}): ${r.elementos ?? 0} elementos`;
}
