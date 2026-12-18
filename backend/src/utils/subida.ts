import multer from "multer";
import { env } from "../config/env";

/**
 * Archivos importados (JSON de PMI, KMZ/KML/CSV de capas). Se reciben en
 * memoria y se procesan al momento: no hay almacén de archivos, lo que se
 * guarda es el resultado ya convertido (GeoJSON / filas).
 *
 * defParamCharset "utf8": sin esto los nombres de archivo con acentos llegan
 * como "repeticiÃ³n.kmz" (multer los lee como latin1 por omisión).
 */
export const subidaArchivo = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.importacionMaxBytes, files: 1 },
  defParamCharset: "utf8",
});

/** Máximo de archivos que se pueden juntar en una sola capa. */
export const MAX_ARCHIVOS_CAPA = 20;

/** Varios archivos a la vez (capas que juntan varios KMZ). */
export const subidaArchivos = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.importacionMaxBytes, files: MAX_ARCHIVOS_CAPA },
  defParamCharset: "utf8",
});
