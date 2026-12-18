import type { FeatureCollection } from "geojson";
import { pool } from "../../config/db";
import { ApiError } from "../../utils/ApiError";
import { localizarMunicipio } from "../municipios/municipio.service";

/**
 * Formato del archivo que exporta monitoreoc5 (`GET /api/pmis/exportar/rutas`,
 * solo administrador). Los PMI entran por este archivo o por un KMZ/KML; aquí
 * no se capturan postes a mano.
 */
export interface ArchivoExportacionPmi {
  sistema: "monitoreoc5";
  version: number;
  exportado_en: string;
  exportado_por?: string;
  pmis: PmiExportado[];
}

export interface PmiExportado {
  clave: string;
  nombre: string | null;
  direccion?: string | null;
  latitud: number | string | null;
  longitud: number | string | null;
  municipio?: string | null;
  municipio_clave_inegi?: string | null;
  localidad?: string | null;
}

export interface ResumenImportacionPmi {
  /** De dónde vinieron: la exportación de monitoreoc5 o un KMZ/KML. */
  origen: "monitoreoc5" | "kmz";
  recibidos: number;
  /** Cuántos quedaron cargados (reemplazan a todos los anteriores). */
  cargados: number;
  /** Cuántos había antes de esta carga (se quitaron). */
  reemplazados: number;
  sin_coordenadas: number;
  fuera_de_oaxaca: number;
  /** Claves repetidas en el archivo (se les agregó -2, -3…). */
  claves_repetidas: number;
  exportado_en: string | null;
}

/** Un PMI listo para guardar, venga del JSON o del KMZ. */
export interface PmiEntrada {
  clave: string;
  nombre: string | null;
  direccion: string | null;
  latitud: number;
  longitud: number;
  municipio_origen: string | null;
  localidad: string | null;
}

const MAX_CLAVE = 100;

export function validarArchivo(cuerpo: unknown): ArchivoExportacionPmi {
  const a = cuerpo as Partial<ArchivoExportacionPmi>;
  if (!a || a.sistema !== "monitoreoc5" || !Array.isArray(a.pmis)) {
    throw new ApiError(
      400,
      "El archivo no es una exportación de monitoreoc5. Descárgalo desde PMI › Exportar para Propuestas de PMI."
    );
  }
  if (!a.exportado_en) throw new ApiError(400, "El archivo no trae la fecha de exportación");
  return a as ArchivoExportacionPmi;
}

/** Los PMI de la exportación de monitoreoc5, ya en el formato común. */
export function desdeExportacion(archivo: ArchivoExportacionPmi): { pmis: PmiEntrada[]; sinCoordenadas: number } {
  const pmis: PmiEntrada[] = [];
  let sinCoordenadas = 0;
  for (const p of archivo.pmis) {
    const clave = String(p.clave ?? "").trim();
    if (!clave) continue;
    const lat = Number(p.latitud);
    const lon = Number(p.longitud);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || (lat === 0 && lon === 0)) {
      sinCoordenadas++;
      continue;
    }
    pmis.push({
      clave,
      nombre: p.nombre ?? null,
      direccion: p.direccion ?? null,
      latitud: lat,
      longitud: lon,
      municipio_origen: p.municipio ?? null,
      localidad: p.localidad ?? null,
    });
  }
  return { pmis, sinCoordenadas };
}

/**
 * Los puntos de un KMZ/KML (ya convertido): el nombre del punto es su clave
 * (si no tiene, PMI-0001, PMI-0002…) y la descripción va como dirección.
 */
export function desdeGeojson(fc: FeatureCollection): PmiEntrada[] {
  const pmis: PmiEntrada[] = [];
  for (const f of fc.features) {
    const g = f.geometry;
    const coords = g?.type === "Point" ? [g.coordinates] : g?.type === "MultiPoint" ? g.coordinates : [];
    for (const [lon, lat] of coords) {
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const nombre = typeof f.properties?.nombre === "string" ? f.properties.nombre.trim() : "";
      pmis.push({
        clave: nombre || `PMI-${String(pmis.length + 1).padStart(4, "0")}`,
        nombre: nombre || null,
        direccion: typeof f.properties?.descripcion === "string" ? f.properties.descripcion : null,
        latitud: lat,
        longitud: lon,
        municipio_origen: null,
        localidad: null,
      });
    }
  }
  if (!pmis.length) throw new ApiError(400, "El archivo no trae puntos (los PMI deben venir como puntos, no líneas)");
  return pmis;
}

/**
 * Reemplaza TODOS los PMI por los del archivo: no se compara con lo que había,
 * queda solo la última carga (sea del JSON de monitoreoc5 o de un KMZ). Nada
 * depende de las filas de pmi_base (la distancia de una propuesta a su PMI más
 * cercano se calcula al leer), así que borrarlas no rompe nada.
 */
export async function importar(
  pmis: PmiEntrada[],
  meta: { origen: ResumenImportacionPmi["origen"]; recibidos: number; sinCoordenadas: number; exportadoEn: string | null },
  usuario: string,
  nombreArchivo: string | null
): Promise<ResumenImportacionPmi> {
  if (!pmis.length) throw new ApiError(400, "El archivo no trae ningún PMI con coordenadas");
  const resumen: ResumenImportacionPmi = {
    origen: meta.origen,
    recibidos: meta.recibidos,
    cargados: 0,
    reemplazados: 0,
    sin_coordenadas: meta.sinCoordenadas,
    fuera_de_oaxaca: 0,
    claves_repetidas: 0,
    exportado_en: meta.exportadoEn,
  };

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const imp = await client.query(
      `INSERT INTO importacion (tipo, archivo, usuario) VALUES ('pmi', $1, $2)
       RETURNING id_importacion`,
      [nombreArchivo?.slice(0, 200) ?? null, usuario]
    );
    const idImportacion = imp.rows[0].id_importacion as number;

    const borrados = await client.query("DELETE FROM pmi_base");
    resumen.reemplazados = borrados.rowCount ?? 0;

    const usadas = new Set<string>();
    for (const p of pmis) {
      // La clave es única: si el archivo la repite, se distingue con -2, -3…
      let clave = p.clave.slice(0, MAX_CLAVE);
      if (usadas.has(clave)) {
        resumen.claves_repetidas++;
        let n = 2;
        while (usadas.has(`${clave.slice(0, MAX_CLAVE - 4)}-${n}`)) n++;
        clave = `${clave.slice(0, MAX_CLAVE - 4)}-${n}`;
      }
      usadas.add(clave);

      const municipio = await localizarMunicipio(p.latitud, p.longitud);
      if (!municipio) resumen.fuera_de_oaxaca++;
      await client.query(
        `INSERT INTO pmi_base (clave, nombre, direccion, latitud, longitud, municipio_origen,
                               municipio_clave, municipio_nombre, localidad, vigente, id_importacion)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE, $10)`,
        [clave, p.nombre?.slice(0, 100) ?? null, p.direccion?.slice(0, 250) ?? null, p.latitud, p.longitud,
         p.municipio_origen?.slice(0, 120) ?? null, municipio?.clave_inegi ?? null, municipio?.nombre ?? null,
         p.localidad?.slice(0, 120) ?? null, idImportacion]
      );
      resumen.cargados++;
    }

    await client.query("UPDATE importacion SET resumen = $1 WHERE id_importacion = $2", [
      JSON.stringify(resumen),
      idImportacion,
    ]);
    await client.query("COMMIT");
    return resumen;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

/** Compara los números por su valor: C14, C15 … C141 (y no C14, C141, C15). */
const ordenNatural = new Intl.Collator("es", { numeric: true, sensitivity: "base" });

export async function listar(soloVigentes = true) {
  const { rows } = await pool.query(
    `SELECT id_pmi_base, clave, nombre, direccion, latitud::float8 AS latitud,
            longitud::float8 AS longitud, municipio_origen, municipio_clave, municipio_nombre,
            localidad, vigente, to_char(importado_en, 'YYYY-MM-DD"T"HH24:MI:SS') AS importado_en
       FROM pmi_base ${soloVigentes ? "WHERE vigente" : ""}`
  );
  return rows.sort((a, b) => ordenNatural.compare(a.clave, b.clave));
}

export async function resumen() {
  const { rows } = await pool.query(
    `SELECT COUNT(*) FILTER (WHERE vigente)::int AS vigentes,
            COUNT(*) FILTER (WHERE NOT vigente)::int AS no_vigentes,
            COUNT(DISTINCT municipio_clave)::int AS municipios,
            to_char(MAX(importado_en), 'YYYY-MM-DD"T"HH24:MI:SS') AS ultima_importacion
       FROM pmi_base`
  );
  return rows[0];
}
