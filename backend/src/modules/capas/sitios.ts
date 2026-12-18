import type { FeatureCollection } from "geojson";
import { pool } from "../../config/db";
import { localizarMunicipio } from "../municipios/municipio.service";

/**
 * "Sitios" = los puntos de las capas (p. ej. una capa de sitios de repetición),
 * a los que una propuesta se puede conectar por enlace. Cada sitio se
 * identifica por la capa y su posición (índice) entre los puntos de la capa.
 */
export interface Sitio {
  indice: number;
  nombre: string;
  latitud: number;
  longitud: number;
  municipio: string | null;
}

export interface CapaConSitios {
  id_capa: number;
  nombre: string;
  color: string;
  icono: string | null;
  sitios: Sitio[];
}

/** Los puntos de una capa en orden (un MultiPoint aporta varios). */
function puntosDe(fc: FeatureCollection) {
  const puntos: { nombre: string; latitud: number; longitud: number }[] = [];
  for (const f of fc.features ?? []) {
    const g = f.geometry;
    const base = String(f.properties?.nombre ?? f.properties?.name ?? "").trim();
    const coords = g?.type === "Point" ? [g.coordinates] : g?.type === "MultiPoint" ? g.coordinates : [];
    coords.forEach(([lon, lat], i) => {
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
      const nombre = base ? (coords.length > 1 ? `${base} (${i + 1})` : base) : "";
      puntos.push({ nombre, latitud: lat, longitud: lon });
    });
  }
  return puntos.map((p, i) => ({ ...p, nombre: p.nombre || `Sitio ${i + 1}` }));
}

// El municipio de cada sitio se calcula una vez por versión de la capa.
const cache = new Map<string, Sitio[]>();

async function sitiosDe(id: number, total: number, fc: FeatureCollection): Promise<Sitio[]> {
  const clave = `${id}:${total}:${JSON.stringify(fc).length}`;
  const guardado = cache.get(clave);
  if (guardado) return guardado;
  const sitios: Sitio[] = [];
  for (const [indice, p] of puntosDe(fc).entries()) {
    const m = await localizarMunicipio(p.latitud, p.longitud);
    sitios.push({ indice, ...p, municipio: m?.nombre ?? null });
  }
  for (const k of cache.keys()) if (k.startsWith(`${id}:`)) cache.delete(k);
  cache.set(clave, sitios);
  return sitios;
}

/**
 * Capas tipo "otra" que tienen puntos (p. ej. sitios de repetición), con sus
 * sitios. Las de fibra (sus puntos son cajas de empalme, no sitios) y las de
 * incidentes no entran. Primero las que se llaman "sitio…" o "repetición…".
 */
export async function capasConSitios(): Promise<CapaConSitios[]> {
  const { rows } = await pool.query(
    `SELECT id_capa, nombre, color, icono, total_elementos, geojson FROM capa
      WHERE tipo = 'otra'
        AND jsonb_path_exists(geojson, '$.features[*].geometry ? (@.type == "Point" || @.type == "MultiPoint")')`
  );
  const capas: CapaConSitios[] = [];
  for (const r of rows) {
    const sitios = await sitiosDe(r.id_capa, r.total_elementos, r.geojson);
    if (sitios.length) capas.push({ id_capa: r.id_capa, nombre: r.nombre, color: r.color, icono: r.icono, sitios });
  }
  const prioridad = (n: string) => (/sitio|repeti|enlace|torre|antena/i.test(n) ? 0 : 1);
  return capas.sort((a, b) => prioridad(a.nombre) - prioridad(b.nombre) || a.nombre.localeCompare(b.nombre, "es"));
}

/** Un sitio concreto (para guardar su "foto" en la propuesta). */
export async function buscarSitio(id_capa: number, indice: number) {
  const { rows } = await pool.query("SELECT id_capa, nombre, total_elementos, geojson FROM capa WHERE id_capa = $1", [id_capa]);
  if (!rows[0]) return null;
  const sitio = (await sitiosDe(rows[0].id_capa, rows[0].total_elementos, rows[0].geojson))[indice];
  return sitio ? { capa: rows[0].nombre as string, sitio } : null;
}
