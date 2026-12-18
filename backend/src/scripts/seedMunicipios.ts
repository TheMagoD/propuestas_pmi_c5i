import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { pool } from "../config/db";

/**
 * Carga los 570 municipios de Oaxaca con su polígono. Fuente:
 * INEGI, Marco Geoestadístico 2023 (ver src/data/FUENTE.md). Idempotente:
 * reemplaza por clave, así que se puede volver a correr con un archivo
 * más nuevo.
 */
const aqui = dirname(fileURLToPath(import.meta.url));
const archivo = join(aqui, "..", "data", "oaxaca-municipios.json");

function bbox(geom: Polygon | MultiPolygon): [number, number, number, number] {
  let o = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  const anillos = geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates;
  for (const poligono of anillos) {
    for (const anillo of poligono) {
      for (const [x, y] of anillo) {
        if (x < o) o = x;
        if (x > e) e = x;
        if (y < s) s = y;
        if (y > n) n = y;
      }
    }
  }
  return [o, s, e, n];
}

async function main() {
  const fc = JSON.parse(readFileSync(archivo, "utf8")) as FeatureCollection<Polygon | MultiPolygon>;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    let n = 0;
    for (const f of fc.features) {
      const p = f.properties as { CVEGEO: string; NOMGEO: string };
      const [o, s, e, no] = bbox(f.geometry);
      await client.query(
        `INSERT INTO municipio (clave_inegi, nombre, geometria, bbox_oeste, bbox_sur, bbox_este, bbox_norte)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (clave_inegi) DO UPDATE
           SET nombre = EXCLUDED.nombre, geometria = EXCLUDED.geometria,
               bbox_oeste = EXCLUDED.bbox_oeste, bbox_sur = EXCLUDED.bbox_sur,
               bbox_este = EXCLUDED.bbox_este, bbox_norte = EXCLUDED.bbox_norte`,
        [p.CVEGEO, p.NOMGEO, JSON.stringify(f.geometry), o, s, e, no]
      );
      n++;
    }
    await client.query("COMMIT");
    console.log(`${n} municipios cargados`);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
