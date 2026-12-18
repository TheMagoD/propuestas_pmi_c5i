import { Pool } from "pg";
import { env } from "./env";

/** Pool único. SQL parametrizado, sin ORM, igual que monitoreoc5. */
export const pool = new Pool({
  host: env.db.host,
  port: env.db.port,
  database: env.db.name,
  user: env.db.user,
  password: env.db.password,
  max: env.db.max,
  idleTimeoutMillis: 30_000,
  options: `-c TimeZone=${env.zonaHoraria}`,
});

pool.on("error", (err) => {
  console.error("Error inesperado en el pool de PostgreSQL:", err);
});
