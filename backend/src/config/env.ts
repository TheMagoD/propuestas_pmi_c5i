import "dotenv/config";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Llave con la que se firman las sesiones. Si no está en el .env (JWT_SECRET),
 * se genera una al azar la primera vez y se guarda en backend/.jwt-secret para
 * que las sesiones sigan valiendo después de reiniciar el servicio.
 */
function llaveJwt(): string {
  const delEnv = process.env.JWT_SECRET?.trim();
  if (delEnv) return delEnv;
  const archivo = resolve(process.cwd(), ".jwt-secret");
  if (existsSync(archivo)) {
    const guardada = readFileSync(archivo, "utf8").trim();
    if (guardada) return guardada;
  }
  const nueva = randomBytes(48).toString("hex");
  writeFileSync(archivo, nueva, { mode: 0o600 });
  return nueva;
}

// Misma regla que monitoreoc5: la zona horaria la fija el backend, no el SO.
const zonaHoraria = process.env.ZONA_HORARIA?.trim() || "America/Mexico_City";
process.env.TZ = zonaHoraria;

function required(name: string): string {
  const value = process.env[name];
  if (!value || value.trim() === "") {
    throw new Error(`Falta la variable de entorno requerida: ${name}`);
  }
  return value;
}

function optionalNumber(name: string, fallback: number): number {
  const value = process.env[name];
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

// Se lee al primer uso (no al importar) para que scripts como db:check no creen el archivo.
let secretoJwt: string | undefined;

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  isProd: process.env.NODE_ENV === "production",
  port: optionalNumber("PORT", 4100),
  zonaHoraria,

  db: {
    host: required("DB_HOST"),
    port: optionalNumber("DB_PORT", 5432),
    name: required("DB_NAME"),
    user: required("DB_USER"),
    password: required("DB_PASSWORD"),
    max: optionalNumber("DB_POOL_MAX", 10),
  },

  trustProxy: optionalNumber("TRUST_PROXY", 0),

  cors: {
    origenes: (process.env.CORS_ORIGIN ?? "http://localhost:5174")
      .split(",")
      .map((o) => o.trim())
      .filter(Boolean),
  },

  apiRateLimit: {
    windowMs: optionalNumber("API_RATE_LIMIT_WINDOW_MS", 15 * 60 * 1000),
    max: optionalNumber("API_RATE_LIMIT_MAX", 1200),
  },

  importacionMaxBytes: optionalNumber("IMPORTACION_MAX_MB", 30) * 1024 * 1024,

  jwt: {
    get secret() {
      return (secretoJwt ??= llaveJwt());
    },
    expiresIn: process.env.JWT_EXPIRES_IN?.trim() || "12h",
  },

  // Intentos FALLIDOS de login por computadora antes de bloquear un rato.
  loginRateLimit: {
    windowMs: optionalNumber("LOGIN_RATE_LIMIT_WINDOW_MS", 15 * 60 * 1000),
    max: optionalNumber("LOGIN_RATE_LIMIT_MAX", 10),
  },

};
