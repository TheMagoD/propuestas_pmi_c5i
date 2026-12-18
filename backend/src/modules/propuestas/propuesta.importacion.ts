import distance from "@turf/distance";
import { pool } from "../../config/db";
import { ApiError } from "../../utils/ApiError";
import { convertirArchivo } from "../capas/conversion";
import { localizarMunicipio } from "../municipios/municipio.service";
import { crear, type EstadoPropuesta } from "./propuesta.service";

/**
 * Carga masiva de propuestas desde un archivo (KMZ, KML, CSV o GeoJSON).
 *
 * Va en dos pasos para que nadie cree 200 propuestas por error:
 *   1. `vistaPrevia`: lee el archivo, se queda con los PUNTOS (las líneas y
 *      polígonos no son propuestas) y marca los que ya parecen existir.
 *   2. `importar`: crea solo los puntos que el usuario dejó marcados, cada
 *      uno por `crear`, así nace con su clave, municipio e historial.
 */

/** A menos de esto se considera el mismo lugar (un poste no se propone dos veces). */
const DUPLICADO_M = 15;

export interface PuntoImportado {
  indice: number;
  nombre: string;
  descripcion: string | null;
  latitud: number;
  longitud: number;
  municipio: string | null;
  duplicado: { tipo: "propuesta" | "pmi" | "archivo"; clave: string; distancia_m: number } | null;
}

export async function vistaPrevia(nombreArchivo: string, contenido: Buffer) {
  const { geojson } = await convertirArchivo(nombreArchivo, contenido);
  const base = nombreArchivo.replace(/\.[^.]+$/, "");

  // Solo puntos: un MultiPoint se abre en varios.
  const crudos: { nombre: string | null; descripcion: string | null; lon: number; lat: number }[] = [];
  let ignorados = 0;
  for (const f of geojson.features) {
    const p = (f.properties ?? {}) as { nombre?: string | null; descripcion?: string | null };
    if (f.geometry.type === "Point") {
      const [lon, lat] = f.geometry.coordinates;
      crudos.push({ nombre: p.nombre ?? null, descripcion: p.descripcion ?? null, lon, lat });
    } else if (f.geometry.type === "MultiPoint") {
      for (const [lon, lat] of f.geometry.coordinates) crudos.push({ nombre: p.nombre ?? null, descripcion: p.descripcion ?? null, lon, lat });
    } else {
      ignorados++;
    }
  }
  if (!crudos.length) {
    throw new ApiError(400, "El archivo no trae puntos. Cada propuesta debe ser un punto (marcador) en el KMZ.");
  }

  const [{ rows: propuestas }, { rows: pmis }] = await Promise.all([
    pool.query("SELECT clave, latitud::float8 AS lat, longitud::float8 AS lon FROM propuesta WHERE NOT eliminada"),
    pool.query("SELECT clave, latitud::float8 AS lat, longitud::float8 AS lon FROM pmi_base WHERE vigente"),
  ]);

  const masCercano = (lat: number, lon: number, lista: { clave: string; lat: number; lon: number }[]) => {
    let mejor: { clave: string; distancia_m: number } | null = null;
    for (const x of lista) {
      // Descarte rápido por caja (~0.001° ≈ 110 m) antes de medir de verdad.
      if (Math.abs(x.lat - lat) > 0.001 || Math.abs(x.lon - lon) > 0.001) continue;
      const d = distance([lon, lat], [x.lon, x.lat], { units: "meters" });
      if (d <= DUPLICADO_M && (!mejor || d < mejor.distancia_m)) mejor = { clave: x.clave, distancia_m: Math.round(d) };
    }
    return mejor;
  };

  const puntos: PuntoImportado[] = [];
  const vistos: { clave: string; lat: number; lon: number }[] = [];
  for (let i = 0; i < crudos.length; i++) {
    const c = crudos[i];
    const nombre = (c.nombre?.trim() || `${base} ${i + 1}`).slice(0, 100);
    const municipio = await localizarMunicipio(c.lat, c.lon);

    let duplicado: PuntoImportado["duplicado"] = null;
    const enPropuestas = masCercano(c.lat, c.lon, propuestas);
    const enPmi = masCercano(c.lat, c.lon, pmis);
    const enArchivo = masCercano(c.lat, c.lon, vistos);
    if (enPmi) duplicado = { tipo: "pmi", ...enPmi };
    else if (enPropuestas) duplicado = { tipo: "propuesta", ...enPropuestas };
    else if (enArchivo) duplicado = { tipo: "archivo", ...enArchivo };
    vistos.push({ clave: nombre, lat: c.lat, lon: c.lon });

    puntos.push({
      indice: i,
      nombre,
      descripcion: c.descripcion ? c.descripcion.slice(0, 500) : null,
      latitud: c.lat,
      longitud: c.lon,
      municipio: municipio?.nombre ?? null,
      duplicado,
    });
  }

  return { archivo: nombreArchivo, puntos, ignorados };
}

export async function importar(
  puntos: { nombre: string; descripcion?: string | null; latitud: number; longitud: number; estado?: EstadoPropuesta }[],
  archivo: string,
  usuario: string
) {
  const creadas = [];
  for (const p of puntos) {
    creadas.push(
      await crear(
        { nombre: p.nombre, descripcion: p.descripcion ?? null, latitud: p.latitud, longitud: p.longitud, estado: p.estado, nota: `Importada desde el archivo ${archivo}` },
        usuario
      )
    );
  }
  return creadas;
}
