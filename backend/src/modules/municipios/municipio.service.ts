import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { pool } from "../../config/db";

/**
 * Municipio en el que cae un punto.
 *
 * Los 570 polígonos se cargan de la base a memoria una sola vez (≈3 MB) y
 * cada consulta descarta primero por caja envolvente; solo a los pocos que
 * sobreviven se les aplica punto-en-polígono. Es lo que haría PostGIS, sin
 * instalar PostGIS en el servidor.
 */
interface MunicipioCargado {
  clave_inegi: string;
  nombre: string;
  bbox: [number, number, number, number]; // oeste, sur, este, norte
  feature: Feature<Polygon | MultiPolygon>;
}

let cache: MunicipioCargado[] | null = null;

export async function cargarMunicipios(): Promise<MunicipioCargado[]> {
  if (cache) return cache;
  const { rows } = await pool.query(
    `SELECT clave_inegi, nombre, geometria, bbox_oeste, bbox_sur, bbox_este, bbox_norte
       FROM municipio`
  );
  cache = rows.map((r) => ({
    clave_inegi: r.clave_inegi,
    nombre: r.nombre,
    bbox: [r.bbox_oeste, r.bbox_sur, r.bbox_este, r.bbox_norte],
    feature: { type: "Feature", properties: {}, geometry: r.geometria },
  }));
  return cache;
}

/** Para que un nuevo seed de municipios se vea sin reiniciar. */
export function invalidarCache() {
  cache = null;
}

export interface MunicipioUbicado {
  clave_inegi: string;
  nombre: string;
}

/**
 * Red de seguridad: si un punto no cae dentro de ningún polígono (por ejemplo
 * justo en la orilla del estado, o por la simplificación de los bordes) pero
 * está a menos de esto de un municipio, se le asigna ese municipio. Más lejos
 * sí se considera fuera de Oaxaca.
 */
const TOLERANCIA_BORDE_M = 1000;

// Distancias en una proyección local (equirectangular): sobra para medir
// unos cientos de metros dentro de Oaxaca.
const M_LAT = 110574;
function metrosAlSegmento(px: number, py: number, a: number[], b: number[], mLon: number) {
  const ax = (a[0] - px) * mLon, ay = (a[1] - py) * M_LAT;
  const bx = (b[0] - px) * mLon, by = (b[1] - py) * M_LAT;
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
  return Math.hypot(ax + t * dx, ay + t * dy);
}

function metrosAlBorde(lon: number, lat: number, g: Polygon | MultiPolygon) {
  const mLon = 111320 * Math.cos((lat * Math.PI) / 180);
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  let min = Infinity;
  for (const p of polys)
    for (const anillo of p)
      for (let i = 0; i < anillo.length - 1; i++) {
        const d = metrosAlSegmento(lon, lat, anillo[i], anillo[i + 1], mLon);
        if (d < min) min = d;
      }
  return min;
}

export async function localizarMunicipio(
  latitud: number,
  longitud: number
): Promise<MunicipioUbicado | null> {
  const municipios = await cargarMunicipios();
  const punto: [number, number] = [longitud, latitud];
  for (const m of municipios) {
    const [o, s, e, n] = m.bbox;
    if (longitud < o || longitud > e || latitud < s || latitud > n) continue;
    if (booleanPointInPolygon(punto, m.feature)) {
      return { clave_inegi: m.clave_inegi, nombre: m.nombre };
    }
  }

  // No cayó en ninguno: el municipio más cercano, si está a menos de la tolerancia.
  const margen = 0.012; // ≈1.3 km en grados, para descartar por caja
  let mejor: { m: MunicipioCargado; d: number } | null = null;
  for (const m of municipios) {
    const [o, s, e, n] = m.bbox;
    if (longitud < o - margen || longitud > e + margen || latitud < s - margen || latitud > n + margen) continue;
    const d = metrosAlBorde(longitud, latitud, m.feature.geometry);
    if (d <= TOLERANCIA_BORDE_M && (!mejor || d < mejor.d)) mejor = { m, d };
  }
  return mejor ? { clave_inegi: mejor.m.clave_inegi, nombre: mejor.m.nombre } : null;
}

/** Listado ligero (sin polígonos) para selectores y filtros. */
export async function listarMunicipios() {
  const { rows } = await pool.query(
    "SELECT clave_inegi, nombre FROM municipio ORDER BY nombre"
  );
  return rows as MunicipioUbicado[];
}

/** FeatureCollection con los límites, para pintarlos como capa en el mapa. */
/**
 * Límites para el mapa, ya serializados, con una versión (huella de lo que
 * hay en la tabla). La versión se recalcula en cada petición —es una consulta
 * barata— así que un `seed:municipios` nuevo se nota sin reiniciar y sin que
 * el navegador se quede con los polígonos viejos.
 */
let geojsonCache: { version: string; cuerpo: string } | null = null;

export async function geojsonMunicipios(): Promise<{ version: string; cuerpo: string }> {
  const { rows: v } = await pool.query(
    "SELECT md5(string_agg(clave_inegi || nombre || md5(geometria::text), ',' ORDER BY clave_inegi)) AS version FROM municipio"
  );
  const version = String(v[0].version ?? "vacio");
  if (geojsonCache?.version === version) return geojsonCache;

  const { rows } = await pool.query("SELECT clave_inegi, nombre, geometria FROM municipio ORDER BY nombre");
  const data = {
    type: "FeatureCollection",
    features: rows.map((r) => ({
      type: "Feature",
      properties: { clave_inegi: r.clave_inegi, nombre: r.nombre },
      geometry: r.geometria,
    })),
  };
  geojsonCache = { version, cuerpo: JSON.stringify({ ok: true, data }) };
  return geojsonCache;
}
