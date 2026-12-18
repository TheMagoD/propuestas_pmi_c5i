import { Router } from "express";
import { pool } from "../../config/db";
import { ApiError } from "../../utils/ApiError";
import { asyncHandler } from "../../utils/asyncHandler";
import { decodificarTexto } from "../../utils/texto";
import { subidaArchivo } from "../../utils/subida";
import { USUARIO } from "../../utils/usuario";
import { leerMapaIncidentes } from "./lectorFolium";

/**
 * Mapa de incidentes (066 / denuncias 089). Se importa el .html que lo
 * contiene; el mapa del sistema lo pinta en su propio panel.
 */
const router = Router();

const META = `id_mapa, titulo, periodo, archivo, total, cargado_por,
  to_char(cargado_en, 'YYYY-MM-DD"T"HH24:MI:SS') AS cargado_en`;

/**
 * El vigente, con todos sus puntos (~700 KB; comprimido viaja mucho menos).
 * Con ETag: si no cambió, el navegador usa el que ya tiene (304).
 */
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT ${META}, datos::text AS datos FROM mapa_incidentes ORDER BY id_mapa DESC LIMIT 1`
    );
    res.set("Cache-Control", "private, no-cache");
    const m = rows[0];
    if (!m) {
      res.json({ ok: true, data: null });
      return;
    }
    const etag = `"inc-${m.id_mapa}"`;
    res.set("ETag", etag);
    if (req.headers["if-none-match"] === etag) {
      res.status(304).end();
      return;
    }
    const { datos, ...meta } = m;
    // `datos` ya es JSON: se pega tal cual en vez de parsearlo y volverlo a serializar.
    res.type("application/json").send(`{"ok":true,"data":{"meta":${JSON.stringify(meta)},"datos":${datos}}}`);
  })
);

router.post(
  "/importar",
  subidaArchivo.single("archivo"),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new ApiError(400, "Falta el archivo .html del mapa de incidentes");
    if (!/\.html?$/i.test(req.file.originalname)) throw new ApiError(400, "El archivo debe ser .html");
    const datos = leerMapaIncidentes(decodificarTexto(req.file.buffer));
    const total = datos.secciones.reduce((s, x) => s + x.categorias.reduce((t, c) => t + c.puntos.length, 0), 0);

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      // Solo uno vigente: el nuevo reemplaza al anterior.
      await client.query("DELETE FROM mapa_incidentes");
      const { rows } = await client.query(
        `INSERT INTO mapa_incidentes (titulo, periodo, archivo, total, datos, cargado_por)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${META}`,
        [datos.titulo.slice(0, 200), datos.periodo.slice(0, 200) || null, req.file.originalname.slice(0, 200), total, JSON.stringify(datos), USUARIO]
      );
      await client.query("COMMIT");
      res.status(201).json({
        ok: true,
        data: {
          meta: rows[0],
          secciones: datos.secciones.map((s) => ({ titulo: s.titulo, puntos: s.categorias.reduce((t, c) => t + c.puntos.length, 0) })),
        },
      });
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
  })
);

router.delete(
  "/",
  asyncHandler(async (_req, res) => {
    await pool.query("DELETE FROM mapa_incidentes");
    res.json({ ok: true, data: null });
  })
);

export default router;
