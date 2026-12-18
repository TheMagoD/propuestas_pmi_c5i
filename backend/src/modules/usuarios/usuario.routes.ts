import bcrypt from "bcryptjs";
import { Router } from "express";
import { body, param } from "express-validator";
import { pool } from "../../config/db";
import { validate } from "../../middlewares/validate.middleware";
import { ApiError } from "../../utils/ApiError";
import { asyncHandler } from "../../utils/asyncHandler";

/**
 * Usuarios que pueden entrar al sistema. Aquí no hay roles: todos son
 * administradores. Se dan de alta a mano o se importan del archivo que
 * exporta monitoreoc5 (Gestión de usuarios → Exportar administradores).
 */
const router = Router();

const COLUMNAS = "id_usuario, usuario, nombre, activo, origen, creado_en, foto";
// La foto llega ya recortada y reducida por el navegador; esto es solo el tope.
const FOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;
const FOTO_MAX = 300 * 1024;
const HASH_BCRYPT = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;
const RONDAS = 12;

const reglaUsuario = body("usuario")
  .trim()
  .matches(/^[A-Za-z0-9._-]{3,50}$/)
  .withMessage("El usuario debe tener de 3 a 50 caracteres: letras, números, punto, guion o guion bajo");
const reglaNombre = body("nombre").trim().isLength({ min: 1, max: 120 }).withMessage("El nombre es requerido (máx. 120)");
const reglaPassword = body("password").isLength({ min: 8, max: 72 }).withMessage("La contraseña debe tener de 8 a 72 caracteres");
const reglaId = param("id").isInt({ min: 1 }).withMessage("Id inválido").toInt();

/** Que nunca se quede el sistema sin nadie que pueda entrar. */
async function quedariaSinActivos(id: number) {
  const { rows } = await pool.query(
    "SELECT COUNT(*)::int AS n FROM usuario_sistema WHERE activo AND id_usuario <> $1",
    [id]
  );
  return rows[0].n === 0;
}

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(`SELECT ${COLUMNAS} FROM usuario_sistema ORDER BY lower(usuario)`);
    res.json({ ok: true, data: rows });
  })
);

router.post(
  "/",
  reglaUsuario,
  reglaNombre,
  reglaPassword,
  validate,
  asyncHandler(async (req, res) => {
    const { usuario, nombre, password } = req.body;
    const hash = await bcrypt.hash(password, RONDAS);
    const { rows } = await pool.query(
      `INSERT INTO usuario_sistema (usuario, nombre, password) VALUES ($1, $2, $3)
       ON CONFLICT (usuario) DO NOTHING RETURNING ${COLUMNAS}`,
      [usuario, nombre, hash]
    );
    if (!rows[0]) throw new ApiError(409, `Ya existe el usuario "${usuario}"`);
    res.status(201).json({ ok: true, data: rows[0] });
  })
);

router.put(
  "/:id",
  reglaId,
  reglaNombre.optional(),
  body("activo").optional().isBoolean().withMessage("activo debe ser verdadero o falso").toBoolean(),
  validate,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const { nombre, activo } = req.body as { nombre?: string; activo?: boolean };
    if (activo === false) {
      if (id === req.usuario!.id_usuario) throw new ApiError(400, "No puedes desactivar tu propio usuario");
      if (await quedariaSinActivos(id)) throw new ApiError(400, "Debe quedar al menos un usuario activo");
    }
    const { rows } = await pool.query(
      `UPDATE usuario_sistema SET nombre = COALESCE($1, nombre), activo = COALESCE($2, activo)
       WHERE id_usuario = $3 RETURNING ${COLUMNAS}`,
      [nombre ?? null, activo ?? null, id]
    );
    if (!rows[0]) throw new ApiError(404, "Usuario no encontrado");
    res.json({ ok: true, data: rows[0] });
  })
);

router.put(
  "/:id/password",
  reglaId,
  reglaPassword,
  validate,
  asyncHandler(async (req, res) => {
    const hash = await bcrypt.hash(req.body.password, RONDAS);
    const { rowCount } = await pool.query("UPDATE usuario_sistema SET password = $1 WHERE id_usuario = $2", [
      hash,
      req.params.id,
    ]);
    if (!rowCount) throw new ApiError(404, "Usuario no encontrado");
    res.json({ ok: true, data: null });
  })
);

/** Poner (data URL) o quitar (null) la foto de perfil. */
router.put(
  "/:id/foto",
  reglaId,
  validate,
  asyncHandler(async (req, res) => {
    const foto = req.body?.foto ?? null;
    if (foto !== null && (typeof foto !== "string" || foto.length > FOTO_MAX || !FOTO.test(foto))) {
      throw new ApiError(400, "La foto debe ser una imagen JPG, PNG o WebP de máximo 300 KB");
    }
    const { rows } = await pool.query(
      `UPDATE usuario_sistema SET foto = $1 WHERE id_usuario = $2 RETURNING ${COLUMNAS}`,
      [foto, req.params.id]
    );
    if (!rows[0]) throw new ApiError(404, "Usuario no encontrado");
    res.json({ ok: true, data: rows[0] });
  })
);

router.delete(
  "/:id",
  reglaId,
  validate,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (id === req.usuario!.id_usuario) throw new ApiError(400, "No puedes eliminar tu propio usuario");
    if (await quedariaSinActivos(id)) throw new ApiError(400, "Debe quedar al menos un usuario activo");
    const { rowCount } = await pool.query("DELETE FROM usuario_sistema WHERE id_usuario = $1", [id]);
    if (!rowCount) throw new ApiError(404, "Usuario no encontrado");
    res.json({ ok: true, data: null });
  })
);

/**
 * Carga el .json que exporta monitoreoc5. Por cada administrador: si no
 * existe aquí se crea; si ya existe, se le actualiza nombre, contraseña y
 * estado para que quede igual que en monitoreo. La contraseña llega como
 * hash bcrypt, así que entran con la misma que usan allá.
 */
router.post(
  "/importar",
  body("usuarios").isArray({ min: 1, max: 1000 }).withMessage("El archivo no trae usuarios"),
  validate,
  asyncHandler(async (req, res) => {
    if (req.body.formato !== "c5i-usuarios") {
      throw new ApiError(400, "Ese archivo no es una exportación de usuarios de monitoreoc5");
    }
    const yo = req.usuario!.usuario;
    const omitidos: string[] = [];
    let creados = 0;
    let actualizados = 0;

    const cliente = await pool.connect();
    try {
      await cliente.query("BEGIN");
      for (const u of req.body.usuarios as unknown[]) {
        const x = (u ?? {}) as Record<string, unknown>;
        const usuario = typeof x.usuario === "string" ? x.usuario.trim() : "";
        const hash = typeof x.password_hash === "string" ? x.password_hash : "";
        const nombre = [x.nombre, x.apellido].filter((s) => typeof s === "string" && s.trim()).join(" ").trim() || usuario;
        // Tu propio usuario no se desactiva con la importación (te dejaría fuera).
        const activo = x.activo === false && usuario !== yo ? false : true;

        if (!/^[A-Za-z0-9._-]{1,50}$/.test(usuario) || !HASH_BCRYPT.test(hash)) {
          omitidos.push(usuario || "(sin nombre)");
          continue;
        }
        const { rows } = await cliente.query(
          `INSERT INTO usuario_sistema (usuario, nombre, password, activo, origen)
           VALUES ($1, $2, $3, $4, 'monitoreoc5')
           ON CONFLICT (usuario) DO UPDATE
             SET nombre = EXCLUDED.nombre, password = EXCLUDED.password,
                 activo = EXCLUDED.activo, origen = 'monitoreoc5'
           RETURNING (xmax = 0) AS nuevo`,
          [usuario, nombre.slice(0, 120), hash, activo]
        );
        if (rows[0].nuevo) creados++;
        else actualizados++;
      }
      const { rows: activos } = await cliente.query("SELECT COUNT(*)::int AS n FROM usuario_sistema WHERE activo");
      if (activos[0].n === 0) throw new ApiError(400, "La importación dejaría al sistema sin usuarios activos");
      await cliente.query("COMMIT");
    } catch (e) {
      await cliente.query("ROLLBACK");
      throw e;
    } finally {
      cliente.release();
    }

    res.json({ ok: true, data: { creados, actualizados, omitidos } });
  })
);

export default router;
