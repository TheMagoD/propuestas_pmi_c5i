import { Router } from "express";
import { pool } from "../../config/db";
import { asyncHandler } from "../../utils/asyncHandler";

/** Historial de todo lo que ha entrado al sistema. */
const router = Router();

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(
      `SELECT id_importacion, tipo, archivo, resumen, usuario,
              to_char(fecha, 'YYYY-MM-DD"T"HH24:MI:SS') AS fecha
         FROM importacion ORDER BY fecha DESC LIMIT 200`
    );
    res.json({ ok: true, data: rows });
  })
);

export default router;
