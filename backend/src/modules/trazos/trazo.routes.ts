import length from "@turf/length";
import { Router } from "express";
import { body, param } from "express-validator";
import type { LineString } from "geojson";
import { pool } from "../../config/db";
import { USUARIO } from "../../utils/usuario";
import { validate } from "../../middlewares/validate.middleware";
import { ApiError } from "../../utils/ApiError";
import { asyncHandler } from "../../utils/asyncHandler";

/**
 * Trazos libres de fibra que el usuario dibuja en el mapa. Los metros los
 * calcula el backend (distancia geodésica entre vértices), nunca el
 * navegador, para que el número guardado sea siempre el mismo.
 */
const router = Router();

const COLUMNAS = `
  id_trazo, nombre, notas, color, geometria, puntos, longitud_m, creado_por,
  to_char(creado_en, 'YYYY-MM-DD"T"HH24:MI:SS') AS creado_en,
  to_char(actualizado_en, 'YYYY-MM-DD"T"HH24:MI:SS') AS actualizado_en
`;

const validadores = [
  body("nombre").isString().trim().isLength({ min: 1, max: 100 }).withMessage("El nombre es obligatorio"),
  body("notas").optional({ nullable: true }).isString().trim().isLength({ max: 500 }),
  body("color").optional({ values: "falsy" }).matches(/^#[0-9a-fA-F]{6}$/).withMessage("Color inválido"),
  body("coordenadas").isArray({ min: 2 }).withMessage("Un trazo necesita al menos dos puntos"),
  body("coordenadas.*").custom((c) => {
    if (!Array.isArray(c) || c.length !== 2) throw new Error("Cada punto es [longitud, latitud]");
    const [lon, lat] = c.map(Number);
    if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) throw new Error("Coordenada fuera de rango");
    return true;
  }),
];

function medir(coordenadas: [number, number][]) {
  const linea: LineString = { type: "LineString", coordinates: coordenadas.map(([lon, lat]) => [Number(lon), Number(lat)]) };
  const metros = length({ type: "Feature", properties: {}, geometry: linea }, { units: "kilometers" }) * 1000;
  return { linea, metros: Math.round(metros * 10) / 10 };
}

/** Medición al vuelo, sin guardar: el mapa la usa mientras se dibuja. */
router.post(
  "/medir",
  [body("coordenadas").isArray({ min: 2 })],
  validate,
  asyncHandler(async (req, res) => {
    res.json({ ok: true, data: { longitud_m: medir(req.body.coordenadas).metros } });
  })
);

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(`SELECT ${COLUMNAS} FROM trazo_fibra ORDER BY creado_en DESC`);
    res.json({ ok: true, data: rows });
  })
);

router.post(
  "/",
  validadores,
  validate,
  asyncHandler(async (req, res) => {
    const { linea, metros } = medir(req.body.coordenadas);
    const { rows } = await pool.query(
      `INSERT INTO trazo_fibra (nombre, notas, color, geometria, puntos, longitud_m, creado_por)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${COLUMNAS}`,
      [req.body.nombre, req.body.notas || null, req.body.color || "#9f2241", JSON.stringify(linea),
       linea.coordinates.length, metros, USUARIO]
    );
    res.status(201).json({ ok: true, data: rows[0] });
  })
);

router.put(
  "/:id",
  [param("id").isInt({ min: 1 }), ...validadores],
  validate,
  asyncHandler(async (req, res) => {
    const { linea, metros } = medir(req.body.coordenadas);
    const { rows } = await pool.query(
      `UPDATE trazo_fibra
          SET nombre = $2, notas = $3, color = $4, geometria = $5, puntos = $6, longitud_m = $7, actualizado_en = now()
        WHERE id_trazo = $1 RETURNING ${COLUMNAS}`,
      [req.params.id, req.body.nombre, req.body.notas || null, req.body.color || "#9f2241",
       JSON.stringify(linea), linea.coordinates.length, metros]
    );
    if (!rows[0]) throw new ApiError(404, "Trazo no encontrado");
    res.json({ ok: true, data: rows[0] });
  })
);

/** Borrar un trazo. */
router.delete(
  "/:id",
  [param("id").isInt({ min: 1 })],
  validate,
  asyncHandler(async (req, res) => {
    const { rowCount } = await pool.query("DELETE FROM trazo_fibra WHERE id_trazo = $1", [req.params.id]);
    if (!rowCount) throw new ApiError(404, "Trazo no encontrado");
    res.json({ ok: true, data: null });
  })
);

export default router;
