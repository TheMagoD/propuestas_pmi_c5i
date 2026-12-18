import bcrypt from "bcryptjs";
import { NextFunction, Request, Response, Router } from "express";
import rateLimit from "express-rate-limit";
import { body } from "express-validator";
import jwt, { SignOptions } from "jsonwebtoken";
import { pool } from "../../config/db";
import { env } from "../../config/env";
import { validate } from "../../middlewares/validate.middleware";
import { ApiError } from "../../utils/ApiError";
import { asyncHandler } from "../../utils/asyncHandler";

/** Lo que va dentro del token y queda en `req.usuario` en las rutas protegidas. */
export interface SesionUsuario {
  id_usuario: number;
  usuario: string;
  nombre: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      usuario?: SesionUsuario;
    }
  }
}

function firmar(sesion: SesionUsuario): string {
  return jwt.sign(sesion, env.jwt.secret, { expiresIn: env.jwt.expiresIn as SignOptions["expiresIn"] });
}

/**
 * Exige `Authorization: Bearer <token>` válido y que el usuario siga existiendo
 * y activo (así, desactivarlo o eliminarlo le quita el acceso al momento).
 */
export async function authGuard(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return next(new ApiError(401, "Inicia sesión para continuar"));
  let id: number;
  try {
    id = (jwt.verify(header.slice(7), env.jwt.secret) as SesionUsuario).id_usuario;
  } catch {
    return next(new ApiError(401, "Tu sesión expiró. Vuelve a iniciar sesión."));
  }
  try {
    const { rows } = await pool.query(
      "SELECT id_usuario, usuario, nombre FROM usuario_sistema WHERE id_usuario = $1 AND activo",
      [id]
    );
    if (!rows[0]) return next(new ApiError(401, "Tu usuario ya no tiene acceso"));
    req.usuario = rows[0];
    next();
  } catch (e) {
    next(e);
  }
}

const router = Router();

/**
 * Freno a la prueba de contraseñas por fuerza bruta: cuenta por computadora y
 * solo los intentos FALLIDOS (igual que monitoreoc5).
 */
const loginLimiter = rateLimit({
  windowMs: env.loginRateLimit.windowMs,
  max: env.loginRateLimit.max,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: "Demasiados intentos de inicio de sesión. Intenta más tarde." },
});

router.post(
  "/login",
  loginLimiter,
  body("usuario").trim().notEmpty().withMessage("El usuario es requerido"),
  body("password").notEmpty().withMessage("La contraseña es requerida"),
  validate,
  asyncHandler(async (req, res) => {
    const { usuario, password } = req.body as { usuario: string; password: string };
    const { rows } = await pool.query(
      "SELECT id_usuario, usuario, nombre, password, activo, foto FROM usuario_sistema WHERE usuario = $1",
      [usuario]
    );
    const row = rows[0];
    // Mensaje genérico a propósito: no revelar si el usuario existe o no.
    if (!row || !(await bcrypt.compare(password, row.password))) {
      throw new ApiError(401, "Usuario o contraseña incorrectos");
    }
    if (!row.activo) throw new ApiError(403, "El usuario está deshabilitado. Contacta a un administrador");

    const sesion: SesionUsuario = { id_usuario: row.id_usuario, usuario: row.usuario, nombre: row.nombre };
    // La foto va en la respuesta, no dentro del token (lo haría enorme).
    res.json({ ok: true, data: { token: firmar(sesion), usuario: { ...sesion, foto: row.foto ?? null } } });
  })
);

router.get(
  "/perfil",
  authGuard,
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query("SELECT foto FROM usuario_sistema WHERE id_usuario = $1", [req.usuario!.id_usuario]);
    res.json({ ok: true, data: { ...req.usuario, foto: rows[0]?.foto ?? null } });
  })
);

export default router;
