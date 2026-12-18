import { pool } from "../config/db";
import { invalidarCache, localizarMunicipio } from "../modules/municipios/municipio.service";

/**
 * Vuelve a calcular el municipio de todo lo que ya está cargado, con los
 * polígonos que haya hoy en la tabla `municipio`. Se corre después de
 * `seed:municipios` cuando cambian los límites.
 *
 *   - PMI: municipio_clave / municipio_nombre.
 *   - Propuestas: municipio actual y municipio original (el del punto donde
 *     se creó, tomado del historial).
 *   - Historial: el municipio anterior/nuevo de cada creación y reubicación,
 *     y si de verdad cambió de municipio. Con los límites viejos había
 *     "cambios de municipio" que no existían.
 *
 * Uso:  pnpm municipios:recalcular            (solo muestra qué cambiaría)
 *       pnpm municipios:recalcular --aplicar  (guarda los cambios)
 */
const aplicar = process.argv.includes("--aplicar");

async function main() {
  invalidarCache();
  const ubicar = async (lat: number | null, lon: number | null) =>
    lat === null || lon === null ? null : await localizarMunicipio(Number(lat), Number(lon));

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    /* ---------- PMI ---------- */
    const { rows: pmis } = await client.query(
      "SELECT id_pmi_base, clave, latitud::float8 AS lat, longitud::float8 AS lon, municipio_clave, municipio_nombre FROM pmi_base"
    );
    let pmiCambiados = 0;
    for (const p of pmis) {
      const m = await ubicar(p.lat, p.lon);
      if ((m?.clave_inegi ?? null) === p.municipio_clave) continue;
      pmiCambiados++;
      console.log(`PMI ${p.clave}: ${p.municipio_nombre ?? "sin municipio"} → ${m?.nombre ?? "sin municipio"}`);
      await client.query("UPDATE pmi_base SET municipio_clave = $2, municipio_nombre = $3 WHERE id_pmi_base = $1", [
        p.id_pmi_base, m?.clave_inegi ?? null, m?.nombre ?? null,
      ]);
    }

    /* ---------- Propuestas ---------- */
    const { rows: props } = await client.query(
      `SELECT p.id_propuesta, p.clave, p.latitud::float8 AS lat, p.longitud::float8 AS lon,
              p.municipio_clave, p.municipio_nombre, p.municipio_original,
              h.latitud_nueva::float8 AS lat0, h.longitud_nueva::float8 AS lon0
         FROM propuesta p
         LEFT JOIN LATERAL (
           SELECT latitud_nueva, longitud_nueva FROM propuesta_historial
            WHERE id_propuesta = p.id_propuesta AND tipo = 'creacion'
            ORDER BY fecha, id_historial LIMIT 1
         ) h ON TRUE`
    );
    let propCambiadas = 0;
    for (const p of props) {
      const actual = await ubicar(p.lat, p.lon);
      const original = p.lat0 !== null ? await ubicar(p.lat0, p.lon0) : actual;
      const nuevaClave = actual?.clave_inegi ?? null;
      const nuevoNombre = actual?.nombre ?? null;
      const nuevoOriginal = original?.nombre ?? null;
      if (nuevaClave === p.municipio_clave && nuevoNombre === p.municipio_nombre && nuevoOriginal === p.municipio_original) continue;
      propCambiadas++;
      console.log(
        `Propuesta ${p.clave}: actual ${p.municipio_nombre ?? "fuera"} → ${nuevoNombre ?? "fuera"}; original ${p.municipio_original ?? "fuera"} → ${nuevoOriginal ?? "fuera"}`
      );
      await client.query(
        "UPDATE propuesta SET municipio_clave = $2, municipio_nombre = $3, municipio_original = $4 WHERE id_propuesta = $1",
        [p.id_propuesta, nuevaClave, nuevoNombre, nuevoOriginal]
      );
    }

    /* ---------- Historial ---------- */
    const { rows: hist } = await client.query(
      `SELECT id_historial, tipo,
              latitud_anterior::float8 AS la, longitud_anterior::float8 AS loa,
              latitud_nueva::float8 AS ln, longitud_nueva::float8 AS lon_n,
              municipio_anterior, municipio_nuevo, cambio_municipio
         FROM propuesta_historial WHERE tipo IN ('creacion', 'reubicacion')`
    );
    let histCambiados = 0;
    for (const h of hist) {
      const ant = h.tipo === "reubicacion" ? (await ubicar(h.la, h.loa))?.nombre ?? null : h.municipio_anterior;
      const nue = (await ubicar(h.ln, h.lon_n))?.nombre ?? null;
      const cambio = h.tipo === "reubicacion" ? ant !== nue : h.cambio_municipio;
      if (ant === h.municipio_anterior && nue === h.municipio_nuevo && cambio === h.cambio_municipio) continue;
      histCambiados++;
      await client.query(
        "UPDATE propuesta_historial SET municipio_anterior = $2, municipio_nuevo = $3, cambio_municipio = $4 WHERE id_historial = $1",
        [h.id_historial, ant, nue, cambio]
      );
    }

    console.log(`\nPMI con otro municipio: ${pmiCambiados} de ${pmis.length}`);
    console.log(`Propuestas corregidas: ${propCambiadas} de ${props.length}`);
    console.log(`Registros de historial corregidos: ${histCambiados} de ${hist.length}`);

    if (aplicar) {
      await client.query("COMMIT");
      console.log("Cambios guardados.");
    } else {
      await client.query("ROLLBACK");
      console.log("Simulación: no se guardó nada. Para guardar: pnpm municipios:recalcular --aplicar");
    }
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
