import length from "@turf/length";
import L from "leaflet";
import { Cctv } from "lucide-react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PmiBase, PmiCercano } from "../types";
import { infoEstado } from "./estilos";

/** Centro de la ciudad de Oaxaca (zócalo). */
export const CENTRO_OAXACA: [number, number] = [17.0608, -96.7253];
export const ZOOM_INICIAL = 13;

/** Mapas base que el usuario puede elegir en el panel de capas. */
export type IdMapaBase = "calles" | "osm" | "satelite";

export interface MapaBase {
  id: IdMapaBase;
  etiqueta: string;
  url: string;
  atribucion: string;
  /** Zoom máximo que el proveedor sirve; arriba de eso Leaflet amplía la última tesela. */
  maxNativeZoom: number;
}

const ATRIBUCION_OSM = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

export const MAPAS_BASE: MapaBase[] = [
  {
    id: "calles",
    etiqueta: "Calles",
    // Esri World Street Map: sin API key y casi sin íconos de comercios.
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
    atribucion: "Mapa &copy; Esri, HERE, Garmin, OpenStreetMap",
    maxNativeZoom: 19,
  },
  {
    id: "osm",
    etiqueta: "OpenStreetMap",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    atribucion: ATRIBUCION_OSM,
    maxNativeZoom: 19,
  },
  {
    id: "satelite",
    etiqueta: "Satélite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    atribucion: "Imágenes &copy; Esri, Maxar, Earthstar Geographics",
    maxNativeZoom: 18,
  },
];

export function mapaBase(id: string | undefined): MapaBase {
  return MAPAS_BASE.find((m) => m.id === id) ?? MAPAS_BASE[0];
}

export const COLOR_PMI = "#737373";
/** En satélite y OpenStreetMap el gris se pierde: amarillo suave con cámara oscura. */
export const COLOR_PMI_RESALTADO = "#f2d36b";
/** Guinda institucional: color de acento de la interfaz. */
export const COLOR_GUINDA = "#9f2241";
/** Límites municipales: fucsia, se distingue sobre calles y sobre satélite. */
export const COLOR_MUNICIPIOS = "#d946ef";
/** Línea de "dónde estaba antes": fucsia más intenso que los límites municipales. */
export const COLOR_RECORRIDO = "#c026d3";

/** PMI existente: placa con una cámara de videovigilancia (una instancia por variante, compartida). */
function crearIconoPmi(fondo: string, camara: string, clase = "") {
  return L.divIcon({
    className: "",
    html: `<div class="marcador-pmi ${clase}" style="background:${fondo}">${renderToStaticMarkup(
      createElement(Cctv, { size: 13, color: camara, strokeWidth: 2.25 })
    )}</div>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10],
    popupAnchor: [0, -10],
    tooltipAnchor: [10, 0],
  });
}
export const iconoPmi = crearIconoPmi(COLOR_PMI, "#fff");
export const iconoPmiResaltado = crearIconoPmi(COLOR_PMI_RESALTADO, "#422006", "resaltado");

export function iconoPropuesta(estado: string, seleccionada = false, arrastrable = false) {
  const color = infoEstado(estado).color;
  return L.divIcon({
    className: "",
    html: `<div class="marcador-propuesta${seleccionada ? " seleccionada" : ""}${arrastrable ? " arrastrable" : ""}" style="background:${color}"></div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 22],
    popupAnchor: [0, -22],
  });
}

/** Pin vacío y punteado: dónde estuvo una propuesta antes de moverla. */
export const iconoFantasma = L.divIcon({
  className: "",
  html: '<div class="marcador-fantasma"></div>',
  iconSize: [22, 22],
  iconAnchor: [11, 22],
  tooltipAnchor: [0, 0],
});

export const iconoVertice = L.divIcon({
  className: "",
  html: '<div class="marcador-vertice"></div>',
  iconSize: [10, 10],
  iconAnchor: [5, 5],
});

/** Metros de una polilínea [lat, lon][] (geodésica, igual que el backend). */
export function metrosDeLinea(puntos: [number, number][]): number {
  if (puntos.length < 2) return 0;
  const km = length(
    { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: puntos.map(([lat, lon]) => [lon, lat]) } },
    { units: "kilometers" }
  );
  return Math.round(km * 1000 * 10) / 10;
}

/** Distancia en metros entre dos puntos (Haversine). */
export function distanciaM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371008.8;
  const r = Math.PI / 180;
  const dLat = (lat2 - lat1) * r;
  const dLon = (lon2 - lon1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function pmiMasCercano(lat: number, lon: number, pmis: PmiBase[]): PmiCercano | null {
  let mejor: PmiCercano | null = null;
  for (const p of pmis) {
    const d = distanciaM(lat, lon, p.latitud, p.longitud);
    if (!mejor || d < mejor.distancia_m) mejor = { clave: p.clave, nombre: p.nombre, distancia_m: Math.round(d) };
  }
  return mejor;
}

/** Valor del filtro para las cámaras que no cayeron en ningún municipio. */
export const SIN_MUNICIPIO = "__sin_municipio__";

export interface OpcionMunicipio {
  clave: string;
  nombre: string;
  pmi: number;
  propuestas: number;
}

/** Municipios que tienen al menos un PMI o una propuesta, ordenados por nombre. */
export function contarPorMunicipio(
  pmis: Pick<PmiBase, "municipio_clave" | "municipio_nombre">[],
  propuestas: { municipio_clave: string | null; municipio_nombre: string | null }[]
): OpcionMunicipio[] {
  const mapa = new Map<string, OpcionMunicipio>();
  const sumar = (clave: string | null, nombre: string | null, campo: "pmi" | "propuestas") => {
    const k = clave ?? SIN_MUNICIPIO;
    let o = mapa.get(k);
    if (!o) mapa.set(k, (o = { clave: k, nombre: clave ? nombre ?? clave : "Sin municipio", pmi: 0, propuestas: 0 }));
    o[campo]++;
  };
  for (const p of pmis) sumar(p.municipio_clave, p.municipio_nombre, "pmi");
  for (const p of propuestas) sumar(p.municipio_clave, p.municipio_nombre, "propuestas");
  return [...mapa.values()].sort((a, b) =>
    a.clave === SIN_MUNICIPIO ? 1 : b.clave === SIN_MUNICIPIO ? -1 : a.nombre.localeCompare(b.nombre, "es")
  );
}

/** Lo que el usuario puede prender/apagar. Las capas importadas van por id. */
export interface Visibilidad {
  base: IdMapaBase;
  pmi: boolean;
  propuestas: boolean;
  trazos: boolean;
  municipios: boolean;
  capas: Record<number, boolean>;
}

const CLAVE_VISIBILIDAD = "rutaspmi:visibilidad";

export function leerVisibilidad(): Partial<Visibilidad> {
  try {
    const v = localStorage.getItem(CLAVE_VISIBILIDAD);
    return v ? JSON.parse(v) : {};
  } catch {
    return {};
  }
}

export function guardarVisibilidad(v: Visibilidad) {
  try {
    localStorage.setItem(CLAVE_VISIBILIDAD, JSON.stringify(v));
  } catch {
    /* solo se pierde la preferencia */
  }
}
