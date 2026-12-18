import { kml } from "@tmcw/togeojson";
import length from "@turf/length";
import { DOMParser } from "@xmldom/xmldom";
import type { Feature, FeatureCollection, Geometry } from "geojson";
import JSZip from "jszip";
import { ApiError } from "../../utils/ApiError";
import { declararUtf8, decodificarTexto } from "../../utils/texto";

export interface CapaConvertida {
  geojson: FeatureCollection;
  total_elementos: number;
  longitud_m: number | null;
}

/**
 * Convierte el archivo subido a GeoJSON. Decide por la extensión:
 *   .kmz → zip con un .kml adentro (Google Earth)
 *   .kml → XML directo
 *   .csv → puntos con columnas de latitud/longitud
 *   .geojson / .json → se valida y se toma tal cual
 */
export async function convertirArchivo(nombre: string, contenido: Buffer): Promise<CapaConvertida> {
  const ext = (nombre.split(".").pop() ?? "").toLowerCase();
  let fc: FeatureCollection;

  // decodificarTexto: acentos y ñ bien aunque el archivo no venga en UTF-8
  // (CSV de Excel en Windows, KML en ISO-8859-1…).
  if (ext === "kmz") fc = await desdeKmz(contenido);
  else if (ext === "kml") fc = desdeKml(decodificarTexto(contenido));
  else if (ext === "csv" || ext === "txt") fc = desdeCsv(decodificarTexto(contenido));
  else if (ext === "geojson" || ext === "json") fc = desdeGeojson(decodificarTexto(contenido));
  else throw new ApiError(400, "Formato no admitido. Sube un .kmz, .kml, .csv o .geojson");

  // Solo geometrías que el mapa sabe pintar, y sin propiedades gigantes
  // (las descripciones HTML de Google Earth pueden pesar más que la línea).
  const features = fc.features
    .filter((f) => f && f.geometry && TIPOS_ADMITIDOS.has(f.geometry.type))
    .map(limpiarFeature);

  if (!features.length) {
    throw new ApiError(400, "El archivo no trae puntos ni líneas que se puedan pintar en el mapa");
  }

  const geojson: FeatureCollection = { type: "FeatureCollection", features };
  return { geojson, total_elementos: features.length, longitud_m: metrosDeLineas(features) };
}

/** Metros de todas las líneas (null si no hay líneas). */
export function metrosDeLineas(features: Feature[]): number | null {
  const metros = features
    .filter((f) => f.geometry?.type === "LineString" || f.geometry?.type === "MultiLineString")
    .reduce((acc, f) => acc + length(f as Feature<any>, { units: "kilometers" }) * 1000, 0);
  return metros > 0 ? Math.round(metros) : null;
}

const TIPOS_ADMITIDOS = new Set<Geometry["type"]>([
  "Point",
  "MultiPoint",
  "LineString",
  "MultiLineString",
  "Polygon",
  "MultiPolygon",
]);

function limpiarFeature(f: Feature): Feature {
  const p = f.properties ?? {};
  const nombre = typeof p.name === "string" ? p.name : typeof p.nombre === "string" ? p.nombre : null;
  // Google Earth la manda como HTML: { "@type": "html", value: "<b>…</b>" }.
  const crudo =
    typeof p.description === "string"
      ? p.description
      : typeof p.description?.value === "string"
        ? p.description.value
        : null;
  const descripcion = crudo
    ? crudo.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().slice(0, 300)
    : null;
  const peso = Number(p.peso ?? p.weight ?? p.intensidad ?? p.valor ?? 1);
  return {
    type: "Feature",
    geometry: f.geometry,
    properties: {
      nombre,
      descripcion: descripcion || null,
      peso: Number.isFinite(peso) && peso > 0 ? peso : 1,
    },
  };
}

async function desdeKmz(contenido: Buffer): Promise<FeatureCollection> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(contenido);
  } catch {
    throw new ApiError(400, "El .kmz no se pudo abrir (¿está dañado?)");
  }
  const entrada =
    zip.file("doc.kml") ?? zip.file(/\.kml$/i)[0] ?? null;
  if (!entrada) throw new ApiError(400, "El .kmz no contiene ningún archivo .kml");
  return desdeKml(decodificarTexto(await entrada.async("uint8array")));
}

function desdeKml(texto: string): FeatureCollection {
  let doc: ReturnType<DOMParser["parseFromString"]>;
  try {
    doc = new DOMParser({ onError: () => {} }).parseFromString(declararUtf8(texto), "text/xml");
  } catch {
    throw new ApiError(400, "El KML no es un XML válido");
  }
  const fc = kml(doc as any) as FeatureCollection;
  if (!fc || !Array.isArray(fc.features)) throw new ApiError(400, "No se pudo leer el KML");
  return fc;
}

function desdeGeojson(texto: string): FeatureCollection {
  let obj: any;
  try {
    obj = JSON.parse(texto);
  } catch {
    throw new ApiError(400, "El archivo no es un JSON válido");
  }
  if (obj?.type === "FeatureCollection" && Array.isArray(obj.features)) return obj;
  if (obj?.type === "Feature") return { type: "FeatureCollection", features: [obj] };
  throw new ApiError(400, "El GeoJSON debe ser un FeatureCollection");
}

/**
 * CSV de puntos. Encabezados tolerantes: lat / latitud / latitude / y, y
 * lon / lng / long / longitud / longitude / x. Una columna opcional de peso
 * (peso / weight / intensidad / valor / total) para el mapa de calor, y
 * nombre / descripción si vienen.
 */
function desdeCsv(texto: string): FeatureCollection {
  const lineas = texto.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lineas.length < 2) throw new ApiError(400, "El CSV no trae filas");

  const sep = detectarSeparador(lineas[0]);
  const encabezados = partir(lineas[0], sep).map(normalizar);

  const iLat = encabezados.findIndex((h) => ["LAT", "LATITUD", "LATITUDE", "Y"].includes(h));
  const iLon = encabezados.findIndex((h) =>
    ["LON", "LNG", "LONG", "LONGITUD", "LONGITUDE", "X"].includes(h)
  );
  if (iLat < 0 || iLon < 0) {
    throw new ApiError(
      400,
      "El CSV necesita una columna de latitud y una de longitud (lat / latitud y lon / longitud)"
    );
  }
  const iPeso = encabezados.findIndex((h) =>
    ["PESO", "WEIGHT", "INTENSIDAD", "VALOR", "TOTAL", "INCIDENTES"].includes(h)
  );
  const iNombre = encabezados.findIndex((h) => ["NOMBRE", "NAME", "TITULO", "TIPO", "DELITO"].includes(h));
  const iDesc = encabezados.findIndex((h) => ["DESCRIPCION", "DESCRIPTION", "OBSERVACIONES", "DIRECCION"].includes(h));

  const features: Feature[] = [];
  for (let i = 1; i < lineas.length; i++) {
    const c = partir(lineas[i], sep);
    const lat = Number(String(c[iLat] ?? "").replace(",", "."));
    const lon = Number(String(c[iLon] ?? "").replace(",", "."));
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) continue;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [lon, lat] },
      properties: {
        name: iNombre >= 0 ? c[iNombre] : null,
        description: iDesc >= 0 ? c[iDesc] : null,
        peso: iPeso >= 0 ? Number(c[iPeso]) : 1,
      },
    });
  }
  return { type: "FeatureCollection", features };
}

function detectarSeparador(linea: string): string {
  const cuenta = (s: string) => linea.split(s).length;
  return [";", ",", "\t"].sort((a, b) => cuenta(b) - cuenta(a))[0];
}

function partir(linea: string, sep: string): string[] {
  const out: string[] = [];
  let actual = "";
  let entreComillas = false;
  for (let i = 0; i < linea.length; i++) {
    const ch = linea[i];
    if (ch === '"') {
      if (entreComillas && linea[i + 1] === '"') {
        actual += '"';
        i++;
      } else entreComillas = !entreComillas;
    } else if (ch === sep && !entreComillas) {
      out.push(actual.trim());
      actual = "";
    } else actual += ch;
  }
  out.push(actual.trim());
  return out;
}

function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}
