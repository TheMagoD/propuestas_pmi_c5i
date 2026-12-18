import { pool } from "../../config/db";
import { ApiError } from "../../utils/ApiError";
import { USUARIO } from "../../utils/usuario";

/** Límites de PMI de un año: { clave_municipio: límite }. */
export async function limitesDelAnio(anio: number): Promise<Record<string, number>> {
  const { rows } = await pool.query(
    "SELECT municipio_clave, limite FROM limite_municipio WHERE anio = $1",
    [anio]
  );
  return Object.fromEntries(rows.map((r) => [r.municipio_clave, r.limite]));
}

/** Guarda el límite; `null` lo borra (queda sin límite). */
export async function guardarLimite(clave: string, anio: number, limite: number | null) {
  if (limite === null) {
    await pool.query("DELETE FROM limite_municipio WHERE municipio_clave = $1 AND anio = $2", [clave, anio]);
    return null;
  }
  const existe = await pool.query("SELECT 1 FROM municipio WHERE clave_inegi = $1", [clave]);
  if (!existe.rowCount) throw new ApiError(404, "Municipio no encontrado");
  await pool.query(
    `INSERT INTO limite_municipio (municipio_clave, anio, limite, actualizado_por)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (municipio_clave, anio)
     DO UPDATE SET limite = EXCLUDED.limite, actualizado_por = EXCLUDED.actualizado_por, actualizado_en = now()`,
    [clave, anio, limite, USUARIO]
  );
  return limite;
}
