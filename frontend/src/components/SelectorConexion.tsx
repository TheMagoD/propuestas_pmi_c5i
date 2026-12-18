import { useEffect, useMemo, useState } from "react";
import { Cable, CircleHelp, Loader2, MapPinned, RadioTower } from "lucide-react";
import { useElegirSitio } from "./ElegirSitioContexto";
import api, { mensajeDeError } from "../api/axios";
import { etiquetaCampo, inputClase, mensajeAviso, mensajeError } from "../lib/estilos";
import { metros } from "../lib/formato";
import { distanciaM } from "../lib/mapa";
import type { CapaConSitios, SitioEnlace } from "../types";
import ComboBusqueda from "./ComboBusqueda";

export interface ValorConexion {
  conexion: "fibra" | "enlace" | null;
  sitio: SitioEnlace | null;
}

/** Lo que espera el backend (POST /propuestas y PATCH /propuestas/:id/conexion). */
export function cuerpoConexion(v: ValorConexion) {
  return {
    conexion: v.conexion,
    sitio: v.conexion === "enlace" && v.sitio ? { id_capa: v.sitio.id_capa, indice: v.sitio.indice } : null,
  };
}

/** ¿Está completo? (enlace sin sitio no se puede guardar). */
export const conexionCompleta = (v: ValorConexion) => v.conexion !== "enlace" || v.sitio !== null;

export const mismaConexion = (a: ValorConexion, b: ValorConexion) =>
  a.conexion === b.conexion &&
  (a.conexion !== "enlace" || (a.sitio?.id_capa === b.sitio?.id_capa && a.sitio?.indice === b.sitio?.indice));

// Los sitios se piden una vez por sesión de página (y se comparten entre ventanas).
let pedido: Promise<CapaConSitios[]> | null = null;
export function cargarSitios() {
  pedido ??= api.get("/capas/sitios").then((r) => r.data.data as CapaConSitios[]).catch((e) => {
    pedido = null;
    throw e;
  });
  return pedido;
}
/** Tras importar/editar capas, para que el siguiente selector traiga lo nuevo. */
export function olvidarSitios() {
  pedido = null;
}

/**
 * "¿Por fibra o por enlace?". Si es enlace, se escoge la capa (si hay varias)
 * y el sitio, con su municipio y la distancia desde la propuesta; los más
 * cercanos salen primero.
 */
export default function SelectorConexion({ valor, onCambio, origen }: {
  valor: ValorConexion;
  onCambio: (v: ValorConexion) => void;
  /** Ubicación de la propuesta, para medir y ordenar por cercanía. */
  origen: { lat: number; lon: number };
}) {
  const [capas, setCapas] = useState<CapaConSitios[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [idCapa, setIdCapa] = useState<number | null>(valor.sitio?.id_capa ?? null);
  const { elegir } = useElegirSitio();

  const esEnlace = valor.conexion === "enlace";

  /** Oculta la ventana, deja escoger el sitio con clic en el mapa y vuelve. */
  async function escogerEnMapa() {
    if (!elegir) return;
    try {
      const s = await elegir(idCapa, origen, valor.sitio);
      if (s) {
        setIdCapa(s.id_capa);
        onCambio({ conexion: "enlace", sitio: s });
      }
    } catch (e) {
      setError(mensajeDeError(e, "No se pudieron cargar los sitios"));
    }
  }

  useEffect(() => {
    if (!esEnlace || capas) return;
    cargarSitios()
      .then((c) => {
        setCapas(c);
        setIdCapa((actual) => actual ?? c[0]?.id_capa ?? null);
      })
      .catch((e) => setError(mensajeDeError(e, "No se pudieron cargar los sitios")));
  }, [esEnlace, capas]);

  const capa = capas?.find((c) => c.id_capa === idCapa) ?? null;

  const opciones = useMemo(() => {
    if (!capa) return [];
    return capa.sitios
      .map((s) => ({ s, d: distanciaM(origen.lat, origen.lon, s.latitud, s.longitud) }))
      .sort((a, b) => a.d - b.d)
      .map(({ s, d }) => ({
        valor: String(s.indice),
        etiqueta: `${s.nombre} — ${s.municipio ?? "fuera de Oaxaca"}`,
        detalle: metros(Math.round(d)),
      }));
  }, [capa, origen.lat, origen.lon]);

  function elegirSitio(v: string | null) {
    const s = capa?.sitios.find((x) => String(x.indice) === v);
    onCambio({
      conexion: "enlace",
      sitio: s && capa ? { id_capa: capa.id_capa, capa: capa.nombre, ...s } : null,
    });
  }

  const botonTipo = (activo: boolean) =>
    `flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-2 py-2 text-sm transition-colors ${
      activo ? "border-guinda/60 bg-guinda/5 font-semibold text-guinda-strong" : "border-border text-text-dim hover:border-guinda/30 hover:text-text"
    }`;

  const distancia = valor.sitio ? distanciaM(origen.lat, origen.lon, valor.sitio.latitud, valor.sitio.longitud) : null;

  return (
    <div>
      <label className={etiquetaCampo}>Conexión</label>
      <div className="flex gap-2" role="radiogroup" aria-label="Conexión">
        <button type="button" role="radio" aria-checked={valor.conexion === null} onClick={() => onCambio({ conexion: null, sitio: null })} className={botonTipo(valor.conexion === null)} title="Todavía no se sabe">
          <CircleHelp className="h-4 w-4" /> Por definir
        </button>
        <button type="button" role="radio" aria-checked={valor.conexion === "fibra"} onClick={() => onCambio({ conexion: "fibra", sitio: null })} className={botonTipo(valor.conexion === "fibra")}>
          <Cable className="h-4 w-4" /> Por fibra
        </button>
        <button type="button" role="radio" aria-checked={esEnlace} onClick={() => onCambio({ conexion: "enlace", sitio: valor.sitio })} className={botonTipo(esEnlace)}>
          <RadioTower className="h-4 w-4" /> Por enlace
        </button>
      </div>

      {esEnlace && (
        <div className="mt-3 rounded-lg border border-border bg-bg-panel-alt/50 p-3">
          {error && <p className={mensajeError}>{error}</p>}
          {!capas && !error && (
            <p className="flex items-center gap-2 text-[0.8rem] text-text-dim"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Cargando sitios…</p>
          )}
          {capas && !capas.length && (
            <p className={mensajeAviso}>No hay capas de sitios. Importa la capa (por ejemplo, sitios de repetición) en <strong>Capas</strong> con el tipo <strong>“Otra”</strong>.</p>
          )}
          {capas && capas.length > 0 && (
            <>
              {capas.length > 1 && (
                <>
                  <label className={etiquetaCampo}>Capa de sitios</label>
                  <select
                    value={idCapa ?? ""}
                    onChange={(e) => {
                      setIdCapa(Number(e.target.value));
                      onCambio({ conexion: "enlace", sitio: null });
                    }}
                    className={`${inputClase} mb-3 w-full`}
                  >
                    {capas.map((c) => <option key={c.id_capa} value={c.id_capa}>{c.nombre} ({c.sitios.length})</option>)}
                  </select>
                </>
              )}
              <div className="mb-1.5 flex items-end justify-between gap-2">
                <label className={`${etiquetaCampo} !mb-0`}>Sitio al que se conecta *</label>
                {elegir && (
                  <button
                    type="button"
                    onClick={escogerEnMapa}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-guinda px-2.5 py-1 text-[0.78rem] font-semibold text-white shadow-sm transition hover:brightness-110"
                  >
                    <MapPinned className="h-3.5 w-3.5" /> Escoger en el mapa
                  </button>
                )}
              </div>
              <ComboBusqueda
                opciones={opciones}
                valor={valor.sitio && valor.sitio.id_capa === idCapa ? String(valor.sitio.indice) : null}
                onCambio={elegirSitio}
                textoTodos="Escoge un sitio…"
                placeholder="Busca por sitio o municipio…"
                claseCampo={`${inputClase} w-full`}
              />
              <p className="mt-1.5 text-[0.75rem] text-text-dim">
                Ordenados del más cercano al más lejano. Puedes buscar por nombre o municipio{elegir ? ", o escogerlo con clic en el mapa" : ""}.
              </p>
            </>
          )}
          {valor.sitio && (
            <p className="mt-2 flex items-center gap-1.5 text-[0.82rem]">
              <RadioTower className="h-4 w-4 shrink-0 text-guinda" />
              <span>
                <strong>{valor.sitio.nombre}</strong> · {valor.sitio.municipio ?? "fuera de Oaxaca"}
                {distancia !== null && <> · tramo de <strong>{metros(Math.round(distancia))}</strong></>}
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
