import { NextFunction, Request, Response } from "express";
import { env } from "../config/env";
import { ApiError } from "../utils/ApiError";

/** 404 para rutas que no existen. */
export function notFound(req: Request, _res: Response, next: NextFunction) {
  next(new ApiError(404, `Ruta no encontrada: ${req.method} ${req.originalUrl}`));
}

/**
 * Manejador central. El stack nunca sale al cliente; los ApiError exponen su
 * mensaje; lo demás se responde genérico en producción.
 */
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  let statusCode = 500;
  let message = "Error interno del servidor";
  let detalles: unknown;

  if (err instanceof ApiError) {
    statusCode = err.statusCode;
    message = err.message;
    detalles = err.detalles;
  } else if (err && typeof err === "object" && "type" in err && (err as any).type === "entity.too.large") {
    statusCode = 413;
    message = "El archivo o la petición es demasiado grande";
  } else if (err && typeof err === "object" && (err as any).code === "LIMIT_FILE_SIZE") {
    statusCode = 413;
    message = `El archivo supera el tamaño máximo permitido (${Math.round(env.importacionMaxBytes / 1024 / 1024)} MB)`;
  } else if (err && typeof err === "object" && (err as any).code === "LIMIT_FILE_COUNT") {
    statusCode = 400;
    message = "Son demasiados archivos a la vez";
  } else if (err instanceof Error && !env.isProd) {
    message = err.message;
  }

  console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} ->`, err);

  res.status(statusCode).json({
    ok: false,
    error: message,
    ...(detalles !== undefined ? { detalles } : {}),
  });
}
