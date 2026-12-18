import nearestPointOnLine from "@turf/nearest-point-on-line";
import type { FeatureCollection, Geometry, LineString, MultiLineString } from "geojson";
import type { Trazo } from "../types";

/** Una línea de fibra candidata: de una capa importada o un trazo propio. */
export interface LineaFibra {
  origen: string; // nombre de la capa o del trazo
  nombre: string | null; // nombre del tramo dentro de la capa, si tiene
  color: string;
  geometria: LineString | MultiLineString;
}

export interface FibraCercana {
  desde: [number, number]; // [lat, lon] de la cámara
  hasta: [number, number]; // [lat, lon] del punto más cercano sobre la fibra
  distancia_m: number;
  origen: string;
  nombre: string | null;
  color: string;
}

/** Solo las líneas cuentan; puntos y polígonos de una capa se ignoran. */
function lineasDe(g: Geometry | null | undefined): (LineString | MultiLineString)[] {
  if (!g) return [];
  if (g.type === "LineString" || g.type === "MultiLineString") return [g];
  if (g.type === "GeometryCollection") return g.geometries.flatMap(lineasDe);
  return [];
}

export function lineasDeCapa(datos: FeatureCollection, origen: string, color: string): LineaFibra[] {
  return datos.features.flatMap((f) =>
    lineasDe(f.geometry).map((geometria) => ({
      origen,
      nombre: (f.properties?.nombre as string | undefined) ?? null,
      color,
      geometria,
    }))
  );
}

export function lineasDeTrazos(trazos: Trazo[]): LineaFibra[] {
  return trazos.map((t) => ({ origen: "Trazo propio", nombre: t.nombre, color: t.color, geometria: t.geometria }));
}

/** El punto de fibra más cercano a una cámara (distancia geodésica). */
export function fibraMasCercana(lat: number, lon: number, lineas: LineaFibra[]): FibraCercana | null {
  let mejor: FibraCercana | null = null;
  for (const l of lineas) {
    if (l.geometria.coordinates.length === 0) continue;
    const p = nearestPointOnLine(l.geometria, [lon, lat], { units: "meters" });
    const d = p.properties.pointDistance;
    if (!Number.isFinite(d)) continue;
    if (!mejor || d < mejor.distancia_m) {
      const [plon, plat] = p.geometry.coordinates;
      mejor = { desde: [lat, lon], hasta: [plat, plon], distancia_m: Math.round(d), origen: l.origen, nombre: l.nombre, color: l.color };
    }
  }
  return mejor;
}
