import { useEffect, useMemo, useState } from "react";
import L from "leaflet";
import { MapPinned, X } from "lucide-react";
import { Marker, Polyline, Tooltip, useMap } from "react-leaflet";
import { metros } from "../../lib/formato";
import { iconoLeaflet } from "../../lib/iconosCapa";
import { distanciaM } from "../../lib/mapa";
import type { CapaConSitios, SitioEnlace } from "../../types";
import { COLOR_ENLACE } from "./capas";

type Sitio = CapaConSitios["sitios"][number];

/**
 * Dentro del mapa: los sitios de la capa como torres. Al pasar el mouse se
 * dibuja el tramo de prueba desde la propuesta; con clic se elige.
 */
export function CapaElegirSitio({ capa, origen, actual, onElegir }: {
  capa: CapaConSitios;
  origen: { lat: number; lon: number };
  actual: SitioEnlace | null;
  onElegir: (s: SitioEnlace) => void;
}) {
  const map = useMap();
  const [encima, setEncima] = useState<Sitio | null>(null);

  // Encuadra la propuesta con sus sitios más cercanos para no empezar a buscar a ciegas.
  useEffect(() => {
    const cercanos = [...capa.sitios]
      .sort((a, b) => distanciaM(origen.lat, origen.lon, a.latitud, a.longitud) - distanciaM(origen.lat, origen.lon, b.latitud, b.longitud))
      .slice(0, 6);
    if (!cercanos.length) return;
    const caja = L.latLngBounds([[origen.lat, origen.lon], ...cercanos.map((s) => [s.latitud, s.longitud] as [number, number])]);
    map.flyToBounds(caja, { padding: [90, 90], maxZoom: 15, duration: 0.6 });
  }, [capa, origen.lat, origen.lon, map]);

  const elegido = actual && actual.id_capa === capa.id_capa ? actual.indice : null;
  const icono = iconoLeaflet("torre", capa.color);
  const iconoElegido = iconoLeaflet("torre", COLOR_ENLACE);
  const tramo = encima ?? (elegido !== null ? capa.sitios.find((s) => s.indice === elegido) ?? null : null);

  return (
    <>
      {tramo && (
        <Polyline
          positions={[[origen.lat, origen.lon], [tramo.latitud, tramo.longitud]]}
          pathOptions={{ color: COLOR_ENLACE, weight: 3, dashArray: "8 6", interactive: false }}
        >
          <Tooltip permanent direction="center" className="!rounded-lg !border-0 !bg-white/90 !px-2 !py-0.5 !text-[11px] !font-semibold !text-violet-700 !shadow">
            {metros(Math.round(distanciaM(origen.lat, origen.lon, tramo.latitud, tramo.longitud)))}
          </Tooltip>
        </Polyline>
      )}
      {capa.sitios.map((s) => (
        <Marker
          key={s.indice}
          position={[s.latitud, s.longitud]}
          icon={s.indice === elegido ? iconoElegido : icono}
          zIndexOffset={s.indice === elegido ? 1000 : 0}
          eventHandlers={{
            mouseover: () => setEncima(s),
            mouseout: () => setEncima((x) => (x === s ? null : x)),
            click: () => onElegir({ id_capa: capa.id_capa, capa: capa.nombre, ...s }),
          }}
        >
          <Tooltip direction="top" offset={[0, -12]}>
            <strong>{s.nombre}</strong>
            <br />
            {s.municipio ?? "Fuera de Oaxaca"} · {metros(Math.round(distanciaM(origen.lat, origen.lon, s.latitud, s.longitud)))}
          </Tooltip>
        </Marker>
      ))}
    </>
  );
}

/** Fuera del mapa: la barra de arriba con la instrucción, la capa y Cancelar. */
export function BarraElegirSitio({ capas, idCapa, onCapa, onCancelar }: {
  capas: CapaConSitios[];
  idCapa: number;
  onCapa: (id: number) => void;
  onCancelar: () => void;
}) {
  const capa = useMemo(() => capas.find((c) => c.id_capa === idCapa), [capas, idCapa]);
  return (
    <div className="pointer-events-none absolute inset-x-0 top-3 z-[1500] flex justify-center px-3">
      <div className="vidrio pointer-events-auto flex max-w-full flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl px-4 py-2.5 text-sm shadow-lg">
        <MapPinned className="h-5 w-5 shrink-0 text-guinda" />
        <span>
          <strong>Da clic en el sitio</strong> al que se conectará por enlace
          <span className="hidden text-text-dim sm:inline"> · pasa el mouse para ver el tramo</span>
        </span>
        {capas.length > 1 ? (
          <select
            value={idCapa}
            onChange={(e) => onCapa(Number(e.target.value))}
            className="rounded-lg border border-white/70 bg-white/70 px-2 py-1 text-[0.82rem] outline-none focus:border-guinda/40"
            aria-label="Capa de sitios"
          >
            {capas.map((c) => <option key={c.id_capa} value={c.id_capa}>{c.nombre} ({c.sitios.length})</option>)}
          </select>
        ) : (
          capa && <span className="text-[0.8rem] text-text-dim">{capa.nombre} · {capa.sitios.length} sitios</span>
        )}
        <button type="button" onClick={onCancelar} className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[0.8rem] font-medium text-guinda hover:bg-guinda/10">
          <X className="h-3.5 w-3.5" /> Cancelar <span className="text-text-dim">(Esc)</span>
        </button>
      </div>
    </div>
  );
}
