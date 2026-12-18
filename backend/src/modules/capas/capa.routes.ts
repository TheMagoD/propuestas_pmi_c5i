import { Router } from "express";
import { body, param } from "express-validator";
import { pool } from "../../config/db";
import { USUARIO } from "../../utils/usuario";
import { validate } from "../../middlewares/validate.middleware";
import { ApiError } from "../../utils/ApiError";
import { asyncHandler } from "../../utils/asyncHandler";
import type { Feature, FeatureCollection } from "geojson";
import { MAX_ARCHIVOS_CAPA, subidaArchivos } from "../../utils/subida";
import type { PoolClient } from "pg";
import { convertirArchivo, metrosDeLineas } from "./conversion";
import { capasConSitios } from "./sitios";

/**
 * Capas importadas (fibra óptica, incidentes…): listar, importar, editar y
 * borrar. El mapa las pinta.
 */
const router = Router();

const COLUMNAS = `
  id_capa, nombre, tipo, color, icono, visible, total_elementos, longitud_m, creado_por,
  to_char(creado_en, 'YYYY-MM-DD"T"HH24:MI:SS') AS creado_en
`;

const TIPOS = ["fibra", "incidentes", "otra"];
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
// El catálogo de íconos vive en el frontend (lib/iconosCapa.tsx); aquí solo el formato.
const ICONO_RE = /^[a-z0-9-]{1,30}$/;

/** Listado sin geometría (ligero): para el panel de capas y la pantalla de administración. */
router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(`SELECT ${COLUMNAS} FROM capa ORDER BY tipo, nombre`);
    res.json({ ok: true, data: rows });
  })
);

/** Sitios (puntos de las capas) a los que una propuesta se puede conectar por enlace. */
router.get(
  "/sitios",
  asyncHandler(async (_req, res) => {
    res.json({ ok: true, data: await capasConSitios() });
  })
);

/** La geometría de una capa, que el mapa pide al prenderla. */
router.get(
  "/:id/geojson",
  [param("id").isInt({ min: 1 })],
  validate,
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query("SELECT geojson FROM capa WHERE id_capa = $1", [req.params.id]);
    if (!rows[0]) throw new ApiError(404, "Capa no encontrada");
    // no-cache + ETag (Express lo pone solo): si se editaron sus archivos, el
    // mapa recibe la versión nueva; si no, un 304 sin volver a bajarla.
    res.set("Cache-Control", "private, no-cache");
    res.json({ ok: true, data: rows[0].geojson });
  })
);

/* ---------------- Archivos que forman una capa ---------------- */

/** Nombre del archivo sin extensión: es la etiqueta `archivo` de cada elemento. */
const sinExtension = (n: string) => n.replace(/\.[^.]+$/, "");

/**
 * Convierte uno o varios archivos y marca cada elemento con `archivo` (de
 * cuál salió). Si uno falla, no se importa nada y se dice cuál fue.
 */
async function convertirVarios(archivos: Express.Multer.File[]): Promise<Feature[]> {
  if (!archivos.length) throw new ApiError(400, "Falta el archivo (.kmz, .kml, .csv o .geojson)");
  const nombres = archivos.map((a) => sinExtension(a.originalname));
  if (new Set(nombres).size !== nombres.length) throw new ApiError(400, "Hay dos archivos con el mismo nombre");
  const features: Feature[] = [];
  for (const a of archivos) {
    let c;
    try {
      c = await convertirArchivo(a.originalname, a.buffer);
    } catch (e) {
      if (archivos.length > 1 && e instanceof ApiError) throw new ApiError(e.statusCode, `${a.originalname}: ${e.message}`);
      throw e;
    }
    const origen = sinExtension(a.originalname);
    for (const f of c.geojson.features) {
      f.properties = { ...(f.properties ?? {}), archivo: origen };
      features.push(f);
    }
  }
  return features;
}

/**
 * Lee la capa (bloqueada para editar) y le pone etiqueta `archivo` a los
 * elementos que no la traen (capas importadas antes de esto, de un solo
 * archivo): toman el nombre del archivo con que se importó.
 */
async function leerParaEditar(client: PoolClient, id: string) {
  const { rows } = await client.query(
    `SELECT c.tipo, c.nombre, c.geojson, i.archivo
     FROM capa c LEFT JOIN importacion i ON i.id_importacion = c.id_importacion
     WHERE c.id_capa = $1 FOR UPDATE OF c`,
    [id]
  );
  if (!rows[0]) throw new ApiError(404, "Capa no encontrada");
  const fc = rows[0].geojson as FeatureCollection;
  const original = rows[0].archivo && !String(rows[0].archivo).includes(", ") ? sinExtension(rows[0].archivo) : rows[0].nombre;
  for (const f of fc.features) if (!f.properties?.archivo) f.properties = { ...(f.properties ?? {}), archivo: original };
  return fc;
}

/** Resumen por archivo: cuántos elementos y metros de línea aporta cada uno. */
function resumenArchivos(fc: FeatureCollection, original?: string) {
  const grupos = new Map<string, Feature[]>();
  for (const f of fc.features) {
    const a = String(f.properties?.archivo ?? original ?? "Archivo original");
    if (!grupos.has(a)) grupos.set(a, []);
    grupos.get(a)!.push(f);
  }
  return [...grupos].map(([archivo, fs]) => ({ archivo, elementos: fs.length, longitud_m: metrosDeLineas(fs) }));
}

async function guardarGeojson(client: PoolClient, id: string, fc: FeatureCollection) {
  const { rows } = await client.query(
    `UPDATE capa SET geojson = $2, total_elementos = $3, longitud_m = $4 WHERE id_capa = $1 RETURNING ${COLUMNAS}`,
    [id, JSON.stringify(fc), fc.features.length, metrosDeLineas(fc.features)]
  );
  return rows[0];
}

/** Ejecuta `fn` en una transacción y responde la capa + sus archivos. */
async function editarArchivos(id: string, fn: (fc: FeatureCollection) => void | Promise<void>) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const fc = await leerParaEditar(client, id);
    await fn(fc);
    if (!fc.features.length) throw new ApiError(400, "La capa se quedaría sin elementos. Si ya no la necesitas, elimina la capa.");
    const capa = await guardarGeojson(client, id, fc);
    await client.query("COMMIT");
    return { capa, archivos: resumenArchivos(fc) };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

router.get(
  "/:id/archivos",
  [param("id").isInt({ min: 1 })],
  validate,
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT c.nombre, c.geojson, i.archivo FROM capa c
       LEFT JOIN importacion i ON i.id_importacion = c.id_importacion WHERE c.id_capa = $1`,
      [req.params.id]
    );
    if (!rows[0]) throw new ApiError(404, "Capa no encontrada");
    const original = rows[0].archivo && !String(rows[0].archivo).includes(", ") ? sinExtension(rows[0].archivo) : rows[0].nombre;
    res.json({ ok: true, data: resumenArchivos(rows[0].geojson, original) });
  })
);

/** Agrega archivos a la capa. Uno con el mismo nombre que otro ya cargado lo reemplaza. */
router.post(
  "/:id/archivos",
  subidaArchivos.array("archivos", MAX_ARCHIVOS_CAPA),
  [param("id").isInt({ min: 1 })],
  validate,
  asyncHandler(async (req, res) => {
    const nuevos = await convertirVarios((req.files as Express.Multer.File[] | undefined) ?? []);
    const nombres = new Set(nuevos.map((f) => f.properties!.archivo as string));
    let reemplazados = 0;
    const r = await editarArchivos(String(req.params.id), (fc) => {
      const antes = new Set(fc.features.map((f) => f.properties!.archivo));
      reemplazados = [...nombres].filter((n) => antes.has(n)).length;
      fc.features = fc.features.filter((f) => !nombres.has(f.properties!.archivo)).concat(nuevos);
      if (new Set(fc.features.map((f) => f.properties!.archivo)).size > MAX_ARCHIVOS_CAPA * 5) {
        throw new ApiError(400, "La capa tendría demasiados archivos");
      }
    });
    res.json({ ok: true, data: { ...r, agregados: nombres.size - reemplazados, reemplazados } });
  })
);

/** Quita de la capa todos los elementos que salieron de ese archivo. */
router.delete(
  "/:id/archivos",
  [param("id").isInt({ min: 1 }), body("archivo").isString().isLength({ min: 1, max: 200 })],
  validate,
  asyncHandler(async (req, res) => {
    const archivo = req.body.archivo as string;
    const r = await editarArchivos(String(req.params.id), (fc) => {
      const quedan = fc.features.filter((f) => f.properties!.archivo !== archivo);
      if (quedan.length === fc.features.length) throw new ApiError(404, `La capa no tiene el archivo "${archivo}"`);
      fc.features = quedan;
    });
    res.json({ ok: true, data: r });
  })
);

/**
 * Importa uno o varios archivos (campo `archivos`). Si son varios, se juntan
 * en UNA sola capa: se prende, apaga, filtra y edita como una. Cada elemento
 * guarda en `archivo` de qué archivo salió.
 */
router.post(
  "/importar",
  subidaArchivos.array("archivos", MAX_ARCHIVOS_CAPA),
  [
    body("nombre").isString().trim().isLength({ min: 1, max: 100 }).withMessage("El nombre es obligatorio"),
    body("tipo").isIn(TIPOS).withMessage("Tipo inválido"),
    body("color").optional({ values: "falsy" }).matches(COLOR_RE).withMessage("Color inválido"),
    body("icono").optional({ values: "falsy" }).matches(ICONO_RE).withMessage("Ícono inválido"),
  ],
  validate,
  asyncHandler(async (req, res) => {
    const archivos = (req.files as Express.Multer.File[] | undefined) ?? [];
    const features = await convertirVarios(archivos);
    const conv = {
      geojson: { type: "FeatureCollection", features } as FeatureCollection,
      total_elementos: features.length,
      longitud_m: metrosDeLineas(features),
    };
    const nombresArchivos = archivos.map((a) => a.originalname).join(", ");
    const tipo = req.body.tipo as string;
    const color = req.body.color || (tipo === "fibra" ? "#2563eb" : tipo === "incidentes" ? "#dc2626" : "#16a34a");

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const resumen = {
        elementos: conv.total_elementos,
        longitud_m: conv.longitud_m,
        tipo,
        nombre: req.body.nombre,
        archivos: archivos.map((a) => a.originalname),
      };
      const imp = await client.query(
        `INSERT INTO importacion (tipo, archivo, resumen, usuario)
         VALUES ('capa', $1, $2, $3) RETURNING id_importacion`,
        [nombresArchivos.length > 200 ? `${nombresArchivos.slice(0, 197)}...` : nombresArchivos, JSON.stringify(resumen), USUARIO]
      );
      const { rows } = await client.query(
        `INSERT INTO capa (nombre, tipo, color, icono, geojson, total_elementos, longitud_m, id_importacion, creado_por)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING ${COLUMNAS}`,
        [req.body.nombre, tipo, color, req.body.icono || null, JSON.stringify(conv.geojson), conv.total_elementos,
         conv.longitud_m, imp.rows[0].id_importacion, USUARIO]
      );
      await client.query("COMMIT");
      res.status(201).json({ ok: true, data: rows[0] });
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  })
);

router.put(
  "/:id",
  [
    param("id").isInt({ min: 1 }),
    body("nombre").isString().trim().isLength({ min: 1, max: 100 }).withMessage("El nombre es obligatorio"),
    body("tipo").isIn(TIPOS).withMessage("Tipo inválido"),
    body("color").matches(COLOR_RE).withMessage("Color inválido"),
    body("visible").isBoolean(),
    body("icono").optional().matches(ICONO_RE).withMessage("Ícono inválido"),
  ],
  validate,
  asyncHandler(async (req, res) => {
    // Sin `icono` en el cuerpo se conserva el que ya tenía (p. ej. el interruptor de visible).
    const { rows } = await pool.query(
      `UPDATE capa SET nombre = $2, tipo = $3, color = $4, visible = $5, icono = COALESCE($6, icono)
       WHERE id_capa = $1
       RETURNING ${COLUMNAS}`,
      [req.params.id, req.body.nombre, req.body.tipo, req.body.color, req.body.visible, req.body.icono ?? null]
    );
    if (!rows[0]) throw new ApiError(404, "Capa no encontrada");
    res.json({ ok: true, data: rows[0] });
  })
);

router.delete(
  "/:id",
  [param("id").isInt({ min: 1 })],
  validate,
  asyncHandler(async (req, res) => {
    const { rowCount } = await pool.query("DELETE FROM capa WHERE id_capa = $1", [req.params.id]);
    if (!rowCount) throw new ApiError(404, "Capa no encontrada");
    res.json({ ok: true, data: null });
  })
);

export default router;
