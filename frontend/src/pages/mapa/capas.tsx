import { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import "leaflet.heat";
import type { FeatureCollection } from "geojson";
import { CircleMarker, GeoJSON, Marker, Polyline, Popup, Tooltip, useMap, useMapEvents } from "react-leaflet";
import type { FibraCercana } from "../../lib/fibra";
import { COLOR_MUNICIPIOS, COLOR_RECORRIDO, distanciaM, iconoFantasma, iconoPmi, iconoPmiResaltado, iconoPropuesta, iconoVertice, metrosDeLinea } from "../../lib/mapa";
import { infoEstado } from "../../lib/estilos";
import { esPunto, iconoLeaflet } from "../../lib/iconosCapa";
import { metros } from "../../lib/formato";
import type { PmiBase, Propuesta, Trazo } from "../../types";

/* ---------------- PMI existentes ---------------- */
export function CapaPmis({ pmis, onClic, resaltado = false }: { pmis: PmiBase[]; onClic?: (p: PmiBase) => void; resaltado?: boolean }) {
  // Sobre satélite y OpenStreetMap el gris se pierde: ahí se usa la versión amarilla.
  const icono = resaltado ? iconoPmiResaltado : iconoPmi;
  return (
    <>
      {pmis.map((p) => (
        <Marker
          key={p.id_pmi_base}
          position={[p.latitud, p.longitud]}
          icon={icono}
          eventHandlers={onClic ? { click: () => onClic(p) } : undefined}
        >
          <Popup>
            <p className="font-mono text-[0.72rem] text-text-dim">{p.clave}</p>
            <p className="font-semibold">{p.nombre ?? "PMI existente"}</p>
            {p.direccion && <p className="text-text-dim">{p.direccion}</p>}
            <p className="mt-1 text-text-dim">{p.municipio_nombre ?? p.municipio_origen ?? "Municipio desconocido"}</p>
          </Popup>
        </Marker>
      ))}
    </>
  );
}

/* ---------------- Propuestas ---------------- */
interface CapaPropuestasProps {
  propuestas: Propuesta[];
  seleccionada: number | null;
  arrastrableId: number | null;
  onSeleccionar: (id: number) => void;
  onArrastrada: (id: number, lat: number, lon: number) => void;
}

export function CapaPropuestas({ propuestas, seleccionada, arrastrableId, onSeleccionar, onArrastrada }: CapaPropuestasProps) {
  return (
    <>
      {propuestas.map((p) => {
        const arrastrable = arrastrableId === p.id_propuesta;
        return (
          <Marker
            key={p.id_propuesta}
            position={[p.latitud, p.longitud]}
            icon={iconoPropuesta(p.estado, seleccionada === p.id_propuesta, arrastrable)}
            draggable={arrastrable}
            zIndexOffset={seleccionada === p.id_propuesta ? 1000 : 0}
            eventHandlers={{
              click: () => onSeleccionar(p.id_propuesta),
              dragend: (e) => {
                const ll = (e.target as L.Marker).getLatLng();
                onArrastrada(p.id_propuesta, ll.lat, ll.lng);
              },
            }}
          >
            <Tooltip direction="top" offset={[0, -20]}>
              <span className="font-mono text-[0.7rem]">{p.clave}</span> · {p.nombre}
              <br />
              <span style={{ color: infoEstado(p.estado).color }}>{infoEstado(p.estado).etiqueta}</span>
              {p.cambio_municipio && <span className="text-warning-strong"> · cambió de municipio</span>}
            </Tooltip>
          </Marker>
        );
      })}
    </>
  );
}

/* ---------------- Trazos guardados ---------------- */
export function CapaTrazos({ trazos, onSeleccionar }: { trazos: Trazo[]; onSeleccionar?: (t: Trazo) => void }) {
  return (
    <>
      {trazos.map((t) => (
        <Polyline
          key={t.id_trazo}
          positions={t.geometria.coordinates.map(([lon, lat]) => [lat, lon] as [number, number])}
          pathOptions={{ color: t.color, weight: 4, opacity: 0.9, dashArray: "8 6" }}
          eventHandlers={onSeleccionar ? { click: () => onSeleccionar(t) } : undefined}
        >
          <Tooltip sticky>
            <span className="font-semibold">{t.nombre}</span> · {metros(t.longitud_m)}
          </Tooltip>
        </Polyline>
      ))}
    </>
  );
}

/* ---------------- Trazo en curso (dibujo) ---------------- */
interface TrazoEnCursoProps {
  puntos: [number, number][];
  onAgregar: (lat: number, lon: number) => void;
  onMoverVertice: (i: number, lat: number, lon: number) => void;
  onTerminar: () => void;
  onDeshacer: () => void;
}

export function TrazoEnCurso({ puntos, onAgregar, onMoverVertice, onTerminar, onDeshacer }: TrazoEnCursoProps) {
  // Ctrl+Z / Retroceso quitan el último punto (salvo que se esté escribiendo en un campo).
  useEffect(() => {
    function alTeclear(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      const deshacer = ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") || e.key === "Backspace";
      if (deshacer) {
        e.preventDefault();
        onDeshacer();
      }
    }
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [onDeshacer]);

  useMapEvents({
    click: (e) => onAgregar(e.latlng.lat, e.latlng.lng),
    dblclick: (e) => {
      L.DomEvent.stop(e as unknown as L.LeafletEvent);
      onTerminar();
    },
  });
  const map = useMap();
  useEffect(() => {
    map.doubleClickZoom.disable();
    return () => {
      map.doubleClickZoom.enable();
    };
  }, [map]);

  const metrosActual = useMemo(() => metrosDeLinea(puntos), [puntos]);

  return (
    <>
      {puntos.length >= 2 && (
        <Polyline positions={puntos} pathOptions={{ color: "#0f766e", weight: 4, opacity: 0.9 }}>
          <Tooltip permanent direction="right" offset={[8, 0]} className="font-semibold">
            {metros(metrosActual)}
          </Tooltip>
        </Polyline>
      )}
      {puntos.map((p, i) => (
        <Marker
          key={i}
          position={p}
          icon={iconoVertice}
          draggable
          eventHandlers={{
            dragend: (e) => {
              const ll = (e.target as L.Marker).getLatLng();
              onMoverVertice(i, ll.lat, ll.lng);
            },
            // Clic en el último vértice también termina.
            click: () => {
              if (i === puntos.length - 1 && puntos.length >= 2) onTerminar();
            },
          }}
        />
      ))}
    </>
  );
}

/* ---------------- Clic para colocar (nueva propuesta / reubicar) ---------------- */
export function CapturaClic({ onClic }: { onClic: (lat: number, lon: number) => void }) {
  useMapEvents({ click: (e) => onClic(e.latlng.lat, e.latlng.lng) });
  return null;
}

/* ---------------- Capa importada: líneas / polígonos / puntos ---------------- */
export function CapaGeoJson({ datos, color, id, icono }: { datos: FeatureCollection; color: string; id: number; icono?: string | null }) {
  return (
    <GeoJSON
      key={`${id}-${color}-${icono ?? ""}`}
      data={datos}
      style={() => ({ color, weight: 3, opacity: 0.9, fillColor: color, fillOpacity: 0.15 })}
      pointToLayer={(_f, latlng) =>
        esPunto(icono)
          ? L.circleMarker(latlng, { radius: 5, color: "#fff", weight: 1, fillColor: color, fillOpacity: 0.9 })
          : L.marker(latlng, { icon: iconoLeaflet(icono!, color) })
      }
      onEachFeature={(f, layer) => {
        const p = f.properties ?? {};
        const partes = [p.nombre, p.descripcion].filter(Boolean).map((x) => `<div>${escapar(String(x))}</div>`);
        // Capas que juntan varios archivos: de cuál salió este elemento.
        if (p.archivo) partes.push(`<div style="margin-top:4px;font-size:11px;color:#6b7280">${escapar(String(p.archivo))}</div>`);
        if (partes.length) layer.bindPopup(partes.join(""));
      }}
    />
  );
}

/* ---------------- Tramos de enlace (propuesta → sitio) ---------------- */
export const COLOR_ENLACE = "#7c3aed";

/**
 * Solo la propuesta seleccionada (con clic), si es por enlace: línea punteada
 * hasta su sitio con la distancia, y el sitio marcado con una torre. Sin
 * propuesta seleccionada no se dibuja nada.
 */
export function CapaEnlaces({ propuestas, seleccionada }: { propuestas: Propuesta[]; seleccionada: number | null }) {
  const conEnlace = propuestas.filter((p) => p.id_propuesta === seleccionada && p.conexion === "enlace" && p.enlace_sitio);
  // Un sitio puede recibir varias propuestas: una sola torre por sitio.
  const sitios = new Map<string, NonNullable<Propuesta["enlace_sitio"]>>();
  for (const p of conEnlace) sitios.set(`${p.enlace_sitio!.latitud},${p.enlace_sitio!.longitud}`, p.enlace_sitio!);

  return (
    <>
      {conEnlace.map((p) => {
        const s = p.enlace_sitio!;
        const activa = p.id_propuesta === seleccionada;
        const d = Math.round(distanciaM(p.latitud, p.longitud, s.latitud, s.longitud));
        return (
          <Polyline
            key={`${p.id_propuesta}-${activa}`}
            positions={[[p.latitud, p.longitud], [s.latitud, s.longitud]]}
            pathOptions={{ color: COLOR_ENLACE, weight: activa ? 4 : 2.5, opacity: activa ? 1 : 0.75, dashArray: activa ? "10 6" : "6 6" }}
          >
            <Tooltip permanent={activa} direction="center" className="!rounded-lg !border-0 !bg-white/90 !px-2 !py-0.5 !text-[11px] !font-semibold !text-violet-700 !shadow">
              Enlace · {metros(d)}
            </Tooltip>
          </Polyline>
        );
      })}
      {[...sitios.values()].map((s) => (
        <Marker key={`${s.latitud},${s.longitud}`} position={[s.latitud, s.longitud]} icon={iconoLeaflet("torre", COLOR_ENLACE)}>
          <Tooltip direction="top" offset={[0, -12]}>
            <strong>{s.nombre}</strong>
            <br />
            {s.municipio ?? "Fuera de Oaxaca"} · {s.capa}
          </Tooltip>
        </Marker>
      ))}
    </>
  );
}

function escapar(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/* ---------------- Mapa de calor (incidentes) ---------------- */
export function CapaCalor({ datos, radio = 25 }: { datos: FeatureCollection; radio?: number }) {
  const map = useMap();
  const capaRef = useRef<L.Layer | null>(null);

  useEffect(() => {
    const puntos: [number, number, number][] = [];
    let maxPeso = 1;
    for (const f of datos.features) {
      const peso = Number(f.properties?.peso ?? 1) || 1;
      if (peso > maxPeso) maxPeso = peso;
      if (f.geometry.type === "Point") {
        const [lon, lat] = f.geometry.coordinates;
        puntos.push([lat, lon, peso]);
      } else if (f.geometry.type === "MultiPoint") {
        for (const [lon, lat] of f.geometry.coordinates) puntos.push([lat, lon, peso]);
      }
    }
    const capa = (L as any).heatLayer(puntos, {
      radius: radio,
      blur: Math.round(radio * 0.7),
      maxZoom: 17,
      max: maxPeso,
      gradient: { 0.2: "#2563eb", 0.45: "#16a34a", 0.65: "#e08700", 0.85: "#ea580c", 1: "#dc2626" },
    });
    capa.addTo(map);
    capaRef.current = capa;
    return () => {
      capa.remove();
      capaRef.current = null;
    };
  }, [datos, map, radio]);

  return null;
}

/* ---------------- Límites municipales ---------------- */
// Leaflet simplifica las líneas al dibujar (por omisión, 1 px). Con límites
// municipales eso mueve el borde varios metros al alejar el mapa; con 0.25 px
// el trazo sigue casi exacto al polígono oficial en cualquier zoom.
const FIEL = { smoothFactor: 0.25 } as object;

// Dos capas: un halo blanco debajo y la línea de color encima, para que el
// límite se lea igual sobre calles que sobre la vista satelital.
export function CapaMunicipios({ datos }: { datos: FeatureCollection }) {
  return (
    <>
      <GeoJSON {...FIEL} data={datos} interactive={false} style={() => ({ color: "#ffffff", weight: 4, opacity: 0.55, fill: false })} />
      <GeoJSON
        {...FIEL}
        data={datos}
        style={() => ({ color: COLOR_MUNICIPIOS, weight: 1.8, opacity: 0.95, fillColor: COLOR_MUNICIPIOS, fillOpacity: 0.03, dashArray: "6 4" })}
        onEachFeature={(f, layer) => {
          layer.bindTooltip(String(f.properties?.nombre ?? ""), { sticky: true });
        }}
      />
    </>
  );
}

/* ---------------- Municipio filtrado: contorno resaltado ---------------- */
export function ContornoMunicipio({ datos, clave }: { datos: FeatureCollection; clave: string }) {
  const unico = useMemo<FeatureCollection>(
    () => ({ type: "FeatureCollection", features: datos.features.filter((f) => f.properties?.clave_inegi === clave) }),
    [datos, clave]
  );
  return (
    <>
      <GeoJSON {...FIEL} key={`halo-${clave}`} data={unico} interactive={false} style={() => ({ color: "#ffffff", weight: 6, opacity: 0.6, fill: false })} />
      <GeoJSON
        {...FIEL}
        key={clave}
        data={unico}
        interactive={false}
        style={() => ({ color: COLOR_MUNICIPIOS, weight: 3, opacity: 1, fillColor: COLOR_MUNICIPIOS, fillOpacity: 0.05 })}
      />
    </>
  );
}

/* ---------------- Posición anterior de una propuesta (solo visual) ---------------- */
export function PinFantasma({ lat, lon, etiqueta, actual }: { lat: number; lon: number; etiqueta: string; actual: [number, number] }) {
  return (
    <>
      {/* Halo blanco + línea fucsia: se lee sobre calles y sobre satélite. */}
      <Polyline positions={[[lat, lon], actual]} interactive={false} pathOptions={{ color: "#ffffff", weight: 6, opacity: 0.65 }} />
      <Polyline
        positions={[[lat, lon], actual]}
        interactive={false}
        pathOptions={{ color: COLOR_RECORRIDO, weight: 3, opacity: 0.95, dashArray: "7 6", lineCap: "round" }}
      />
      <Marker position={[lat, lon]} icon={iconoFantasma} interactive={false} keyboard={false} zIndexOffset={1500}>
        <Tooltip permanent direction="top" offset={[0, -24]} className="tooltip-fantasma">
          {etiqueta}
        </Tooltip>
      </Marker>
    </>
  );
}

/* ---------------- Línea punteada de una cámara a la fibra más cercana ---------------- */
export function LineaAFibra({ fibra }: { fibra: FibraCercana }) {
  return (
    <>
      <Polyline positions={[fibra.desde, fibra.hasta]} interactive={false} pathOptions={{ color: "#ffffff", weight: 5, opacity: 0.7 }} />
      <Polyline positions={[fibra.desde, fibra.hasta]} pathOptions={{ color: "#0ea5e9", weight: 2.5, opacity: 1, dashArray: "2 7", lineCap: "round" }}>
        <Tooltip permanent direction="center" className="tooltip-fibra">
          <span className="font-semibold">{metros(fibra.distancia_m)}</span> a fibra
        </Tooltip>
      </Polyline>
      <CircleMarker center={fibra.hasta} radius={5} pathOptions={{ color: "#fff", weight: 2, fillColor: fibra.color, fillOpacity: 1 }} />
    </>
  );
}

/* ---------------- Encuadrar un conjunto de puntos cuando cambia la clave ---------------- */
export function Encuadrar({ puntos, clave }: { puntos: [number, number][]; clave: string | null }) {
  const map = useMap();
  const puntosRef = useRef(puntos);
  puntosRef.current = puntos;
  useEffect(() => {
    const pts = puntosRef.current;
    if (!clave || !pts.length) return;
    if (pts.length === 1) return void map.flyTo(pts[0], Math.max(map.getZoom(), 16), { duration: 0.8 });
    // Dejar libre lo que tapan el menú lateral y los paneles flotantes, para
    // que el municipio completo quede en la parte visible del mapa.
    const ancho = map.getContainer().clientWidth;
    const menu = parseInt(getComputedStyle(map.getContainer()).getPropertyValue("--margen-menu")) || 0;
    const escritorio = ancho >= 1024;
    map.flyToBounds(L.latLngBounds(pts), {
      paddingTopLeft: escritorio ? [menu + 330, 90] : [24, 80],
      paddingBottomRight: escritorio ? [60, 40] : [24, 120],
      maxZoom: 16,
      duration: 0.8,
    });
  }, [clave, map]);
  return null;
}

/* ---------------- Volar a un punto cuando cambia ---------------- */
export function VolarA({ destino }: { destino: { lat: number; lon: number; zoom?: number; n: number } | null }) {
  const map = useMap();
  useEffect(() => {
    if (!destino) return;
    map.flyTo([destino.lat, destino.lon], destino.zoom ?? Math.max(map.getZoom(), 16), { duration: 0.8 });
  }, [destino, map]);
  return null;
}

/* ---------------- Marca del destino al que se llegó (búsqueda / "ver en mapa") ---------------- */
const iconoMarcaDestino = L.divIcon({
  className: "marca-destino",
  html: '<span class="marca-destino-onda"></span><span class="marca-destino-onda marca-destino-onda-2"></span><span class="marca-destino-aro"></span>',
  iconSize: [64, 64],
  iconAnchor: [32, 32],
});

/**
 * Aros que laten alrededor del PMI o propuesta al que se llevó al usuario,
 * con su clave y nombre. Se quita sola a los 12 s o al hacer clic en el mapa.
 */
export function MarcaDestino({ lat, lon, titulo, subtitulo, onQuitar }: { lat: number; lon: number; titulo: string; subtitulo?: string; onQuitar: () => void }) {
  useMapEvents({ click: onQuitar });
  useEffect(() => {
    const t = setTimeout(onQuitar, 12000);
    return () => clearTimeout(t);
  }, [onQuitar]);
  return (
    <Marker position={[lat, lon]} icon={iconoMarcaDestino} interactive={false} zIndexOffset={-500}>
      <Tooltip permanent direction="top" offset={[0, -30]} className="tooltip-destino">
        <strong>{titulo}</strong>
        {subtitulo && <span className="block text-[0.72rem] font-normal opacity-75">{subtitulo}</span>}
      </Tooltip>
    </Marker>
  );
}

/* ---------------- Marcador temporal (nueva propuesta / destino de reubicación) ---------------- */
export function MarcadorTemporal({ lat, lon, estado = "en_analisis", etiqueta }: { lat: number; lon: number; estado?: string; etiqueta?: string }) {
  return (
    <Marker position={[lat, lon]} icon={iconoPropuesta(estado, true)} zIndexOffset={2000}>
      {etiqueta && (
        <Tooltip permanent direction="top" offset={[0, -22]}>
          {etiqueta}
        </Tooltip>
      )}
    </Marker>
  );
}
