import distance from "@turf/distance";
import { PoolClient } from "pg";
import { pool } from "../../config/db";
import { ApiError } from "../../utils/ApiError";
import { buscarSitio } from "../capas/sitios";
import { localizarMunicipio } from "../municipios/municipio.service";

// "descartada" ya no existe: lo que se descarta se elimina (checkDb elimina las que quedaban).
export const ESTADOS = ["en_analisis", "viable", "no_viable", "aprobada"] as const;
export type EstadoPropuesta = (typeof ESTADOS)[number];

const COLUMNAS = `
  p.id_propuesta, p.clave, p.nombre, p.descripcion,
  p.latitud::float8 AS latitud, p.longitud::float8 AS longitud,
  p.municipio_clave, p.municipio_nombre, p.municipio_original,
  (p.municipio_original IS DISTINCT FROM p.municipio_nombre) AS cambio_municipio,
  p.estado, p.conexion, p.enlace_sitio, p.veces_reubicada, p.creado_por,
  to_char(p.creado_en, 'YYYY-MM-DD"T"HH24:MI:SS') AS creado_en,
  to_char(p.actualizado_en, 'YYYY-MM-DD"T"HH24:MI:SS') AS actualizado_en,
  (SELECT COUNT(*)::int FROM propuesta_historial h WHERE h.id_propuesta = p.id_propuesta AND h.tipo = 'nota') AS total_notas,
  (SELECT h.nota FROM propuesta_historial h WHERE h.id_propuesta = p.id_propuesta AND h.nota IS NOT NULL
     ORDER BY h.fecha DESC, h.id_historial DESC LIMIT 1) AS ultima_nota
`;

/** PMI existente más cercano a una propuesta, con su distancia. Se calcula
 *  al leer, con los PMI vigentes en memoria: son ~1,200 puntos, nada. */
async function pmisVigentes() {
  const { rows } = await pool.query(
    "SELECT clave, nombre, latitud::float8 AS latitud, longitud::float8 AS longitud FROM pmi_base WHERE vigente"
  );
  return rows as { clave: string; nombre: string | null; latitud: number; longitud: number }[];
}

function masCercano(
  lat: number,
  lon: number,
  pmis: { clave: string; nombre: string | null; latitud: number; longitud: number }[]
) {
  let mejor: { clave: string; nombre: string | null; distancia_m: number } | null = null;
  for (const p of pmis) {
    const d = distance([lon, lat], [p.longitud, p.latitud], { units: "meters" });
    if (!mejor || d < mejor.distancia_m) mejor = { clave: p.clave, nombre: p.nombre, distancia_m: Math.round(d) };
  }
  return mejor;
}

async function conCercanos(filas: any[]) {
  if (!filas.length) return filas;
  const pmis = await pmisVigentes();
  return filas.map((f) => ({ ...f, pmi_cercano: masCercano(f.latitud, f.longitud, pmis) }));
}

export async function listar(filtros: { estado?: string; municipio?: string; incluirEliminadas?: boolean }) {
  const condiciones: string[] = [];
  const valores: unknown[] = [];
  if (!filtros.incluirEliminadas) condiciones.push("NOT p.eliminada");
  if (filtros.estado) {
    valores.push(filtros.estado);
    condiciones.push(`p.estado = $${valores.length}`);
  }
  if (filtros.municipio) {
    valores.push(filtros.municipio);
    condiciones.push(`p.municipio_clave = $${valores.length}`);
  }
  const where = condiciones.length ? `WHERE ${condiciones.join(" AND ")}` : "";
  const { rows } = await pool.query(
    `SELECT ${COLUMNAS}, p.eliminada FROM propuesta p ${where} ORDER BY p.id_propuesta DESC`,
    valores
  );
  return conCercanos(rows);
}

export async function obtener(id: number) {
  const { rows } = await pool.query(
    `SELECT ${COLUMNAS}, p.eliminada FROM propuesta p WHERE p.id_propuesta = $1`,
    [id]
  );
  if (!rows[0]) throw new ApiError(404, "Propuesta no encontrada");
  const [fila] = await conCercanos(rows);
  return fila;
}

export async function historial(id: number) {
  const { rows } = await pool.query(
    `SELECT id_historial, tipo, nota,
            latitud_anterior::float8 AS latitud_anterior, longitud_anterior::float8 AS longitud_anterior,
            latitud_nueva::float8 AS latitud_nueva, longitud_nueva::float8 AS longitud_nueva,
            municipio_anterior, municipio_nuevo, cambio_municipio, distancia_m,
            estado_anterior, estado_nuevo, usuario,
            to_char(fecha, 'YYYY-MM-DD"T"HH24:MI:SS') AS fecha
       FROM propuesta_historial WHERE id_propuesta = $1
      ORDER BY fecha DESC, id_historial DESC`,
    [id]
  );
  return rows;
}

/** Historial de todas las propuestas (incluidas las eliminadas) en orden
 *  cronológico, para el Excel. Una sola consulta en vez de una por propuesta. */
export async function historialCompleto() {
  const { rows } = await pool.query(
    `SELECT h.id_historial, h.id_propuesta, p.clave, p.nombre AS propuesta, p.eliminada,
            h.tipo, h.nota,
            h.latitud_anterior::float8 AS latitud_anterior, h.longitud_anterior::float8 AS longitud_anterior,
            h.latitud_nueva::float8 AS latitud_nueva, h.longitud_nueva::float8 AS longitud_nueva,
            h.municipio_anterior, h.municipio_nuevo, h.cambio_municipio, h.distancia_m,
            h.estado_anterior, h.estado_nuevo, h.usuario,
            to_char(h.fecha, 'YYYY-MM-DD"T"HH24:MI:SS') AS fecha
       FROM propuesta_historial h
       JOIN propuesta p ON p.id_propuesta = h.id_propuesta
      ORDER BY p.id_propuesta, h.fecha, h.id_historial`
  );
  return rows;
}

/** 'PROP-0001', 'PROP-0002'… a partir del id (único y creciente). */
async function siguienteClave(client: PoolClient) {
  const { rows } = await client.query("SELECT nextval(pg_get_serial_sequence('propuesta', 'id_propuesta')) AS id");
  const id = Number(rows[0].id);
  return { id, clave: `PROP-${String(id).padStart(4, "0")}` };
}

/* ---------------- Conexión: fibra o enlace a un sitio ---------------- */
export const CONEXIONES = ["fibra", "enlace"] as const;
export type Conexion = (typeof CONEXIONES)[number];

export interface SitioElegido {
  id_capa: number;
  indice: number;
}

/**
 * Valida la conexión y, si es por enlace, arma la "foto" del sitio con los
 * datos de la capa en este momento (no se confía en lo que mande el navegador).
 */
async function resolverConexion(conexion: Conexion | null | undefined, sitio: SitioElegido | null | undefined) {
  if (!conexion) return { conexion: null, enlace_sitio: null };
  if (conexion === "fibra") return { conexion, enlace_sitio: null };
  if (!sitio) throw new ApiError(400, "Escoge el sitio al que se conectará por enlace");
  const encontrado = await buscarSitio(sitio.id_capa, sitio.indice);
  if (!encontrado) throw new ApiError(400, "Ese sitio ya no existe en la capa; vuelve a escogerlo");
  const s = encontrado.sitio;
  return {
    conexion,
    enlace_sitio: {
      id_capa: sitio.id_capa,
      indice: sitio.indice,
      capa: encontrado.capa,
      nombre: s.nombre,
      latitud: s.latitud,
      longitud: s.longitud,
      municipio: s.municipio,
    },
  };
}

function textoConexion(conexion: string | null, sitio: { nombre: string; municipio: string | null } | null) {
  if (conexion === "fibra") return "Fibra";
  if (conexion === "enlace") return `Enlace a ${sitio?.nombre ?? "?"}${sitio?.municipio ? ` (${sitio.municipio})` : ""}`;
  return "Por definir";
}

export interface CrearPropuestaDTO {
  nombre: string;
  descripcion?: string | null;
  latitud: number;
  longitud: number;
  nota?: string | null;
  /** Por omisión nace "en análisis"; la carga masiva puede traer otro. */
  estado?: EstadoPropuesta;
  conexion?: Conexion | null;
  sitio?: SitioElegido | null;
}

export async function crear(data: CrearPropuestaDTO, usuario: string) {
  const municipio = await localizarMunicipio(data.latitud, data.longitud);
  const cx = await resolverConexion(data.conexion, data.sitio);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { id, clave } = await siguienteClave(client);
    await client.query(
      `INSERT INTO propuesta (id_propuesta, clave, nombre, descripcion, latitud, longitud,
                              municipio_clave, municipio_nombre, municipio_original, creado_por, estado,
                              conexion, enlace_sitio)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, $9, $10, $11, $12)`,
      [id, clave, data.nombre, data.descripcion || null, data.latitud, data.longitud,
       municipio?.clave_inegi ?? null, municipio?.nombre ?? null, usuario, data.estado ?? "en_analisis",
       cx.conexion, cx.enlace_sitio ? JSON.stringify(cx.enlace_sitio) : null]
    );
    await client.query(
      `INSERT INTO propuesta_historial
         (id_propuesta, tipo, nota, latitud_nueva, longitud_nueva, municipio_nuevo, estado_nuevo, usuario)
       VALUES ($1, 'creacion', $2, $3, $4, $5, $6, $7)`,
      [id, data.nota || null, data.latitud, data.longitud, municipio?.nombre ?? null, data.estado ?? "en_analisis", usuario]
    );
    await client.query("COMMIT");
    return obtener(id);
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

async function viva(client: PoolClient, id: number) {
  const { rows } = await client.query(
    `SELECT id_propuesta, nombre, descripcion, latitud::float8 AS latitud, longitud::float8 AS longitud,
            municipio_nombre, municipio_clave, estado, eliminada
       FROM propuesta WHERE id_propuesta = $1 FOR UPDATE`,
    [id]
  );
  if (!rows[0]) throw new ApiError(404, "Propuesta no encontrada");
  if (rows[0].eliminada) throw new ApiError(409, "La propuesta ya fue eliminada");
  return rows[0];
}

/**
 * Reubicación: la razón de ser del historial. Guarda de dónde a dónde, cuántos
 * metros, y si con eso cambió de municipio (alerta automática). El motivo es
 * obligatorio: una propuesta no se mueve sin decir por qué.
 */
export async function reubicar(id: number, latitud: number, longitud: number, motivo: string, usuario: string) {
  const municipio = await localizarMunicipio(latitud, longitud);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const p = await viva(client, id);
    const metros = Math.round(distance([p.longitud, p.latitud], [longitud, latitud], { units: "meters" }));
    if (metros < 1) throw new ApiError(400, "La nueva ubicación es la misma que la actual");

    const cambio = (p.municipio_nombre ?? null) !== (municipio?.nombre ?? null);
    await client.query(
      `UPDATE propuesta
          SET latitud = $2, longitud = $3, municipio_clave = $4, municipio_nombre = $5,
              veces_reubicada = veces_reubicada + 1, actualizado_en = now()
        WHERE id_propuesta = $1`,
      [id, latitud, longitud, municipio?.clave_inegi ?? null, municipio?.nombre ?? null]
    );
    await client.query(
      `INSERT INTO propuesta_historial
         (id_propuesta, tipo, nota, latitud_anterior, longitud_anterior, latitud_nueva, longitud_nueva,
          municipio_anterior, municipio_nuevo, cambio_municipio, distancia_m, usuario)
       VALUES ($1, 'reubicacion', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [id, motivo, p.latitud, p.longitud, latitud, longitud, p.municipio_nombre, municipio?.nombre ?? null,
       cambio, metros, usuario]
    );
    await client.query("COMMIT");
    const actual = await obtener(id);
    return { propuesta: actual, movimiento: { distancia_m: metros, cambio_municipio: cambio,
      municipio_anterior: p.municipio_nombre, municipio_nuevo: municipio?.nombre ?? null } };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

export async function agregarNota(id: number, nota: string, usuario: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await viva(client, id);
    await client.query(
      `INSERT INTO propuesta_historial (id_propuesta, tipo, nota, usuario) VALUES ($1, 'nota', $2, $3)`,
      [id, nota, usuario]
    );
    await client.query("UPDATE propuesta SET actualizado_en = now() WHERE id_propuesta = $1", [id]);
    await client.query("COMMIT");
    return obtener(id);
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

export async function cambiarEstado(id: number, estado: EstadoPropuesta, nota: string | null, usuario: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const p = await viva(client, id);
    if (p.estado === estado) throw new ApiError(400, "La propuesta ya está en ese estado");
    await client.query("UPDATE propuesta SET estado = $2, actualizado_en = now() WHERE id_propuesta = $1", [id, estado]);
    await client.query(
      `INSERT INTO propuesta_historial (id_propuesta, tipo, nota, estado_anterior, estado_nuevo, usuario)
       VALUES ($1, 'cambio_estado', $2, $3, $4, $5)`,
      [id, nota, p.estado, estado, usuario]
    );
    await client.query("COMMIT");
    return obtener(id);
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

export async function editar(id: number, nombre: string, descripcion: string | null, usuario: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const p = await viva(client, id);
    const cambios: string[] = [];
    if (p.nombre !== nombre) cambios.push(`nombre: "${p.nombre}" → "${nombre}"`);
    if ((p.descripcion ?? "") !== (descripcion ?? "")) cambios.push("descripción actualizada");
    if (!cambios.length) throw new ApiError(400, "No hay cambios que guardar");
    await client.query(
      "UPDATE propuesta SET nombre = $2, descripcion = $3, actualizado_en = now() WHERE id_propuesta = $1",
      [id, nombre, descripcion]
    );
    await client.query(
      `INSERT INTO propuesta_historial (id_propuesta, tipo, nota, usuario) VALUES ($1, 'edicion', $2, $3)`,
      [id, cambios.join("; "), usuario]
    );
    await client.query("COMMIT");
    return obtener(id);
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

/** Cambia cómo se conectaría (fibra / enlace a un sitio). Queda en el historial. */
export async function cambiarConexion(id: number, conexion: Conexion | null, sitio: SitioElegido | null, usuario: string) {
  const cx = await resolverConexion(conexion, sitio);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await viva(client, id);
    const { rows } = await client.query("SELECT conexion, enlace_sitio FROM propuesta WHERE id_propuesta = $1", [id]);
    const antes = textoConexion(rows[0].conexion, rows[0].enlace_sitio);
    const despues = textoConexion(cx.conexion, cx.enlace_sitio);
    if (antes === despues) throw new ApiError(400, "No hay cambios que guardar");
    await client.query(
      "UPDATE propuesta SET conexion = $2, enlace_sitio = $3, actualizado_en = now() WHERE id_propuesta = $1",
      [id, cx.conexion, cx.enlace_sitio ? JSON.stringify(cx.enlace_sitio) : null]
    );
    await client.query(
      `INSERT INTO propuesta_historial (id_propuesta, tipo, nota, usuario) VALUES ($1, 'edicion', $2, $3)`,
      [id, `conexión: ${antes} → ${despues}`, usuario]
    );
    await client.query("COMMIT");
    return obtener(id);
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Borra un registro del historial (p. ej. una nota capturada por error).
 * Solo quita la anotación: no deshace el cambio (el estado o la ubicación
 * actuales se quedan como están). "Creada" no se borra: es el origen.
 */
export async function eliminarEvento(id: number, idHistorial: number) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      "SELECT tipo FROM propuesta_historial WHERE id_historial = $1 AND id_propuesta = $2",
      [idHistorial, id]
    );
    if (!rows[0]) throw new ApiError(404, "Ese registro del historial no existe");
    if (rows[0].tipo === "creacion") throw new ApiError(400, "El registro de creación no se puede eliminar");
    await client.query("DELETE FROM propuesta_historial WHERE id_historial = $1", [idHistorial]);
    // El contador de reubicaciones sale del historial que queda.
    await client.query(
      `UPDATE propuesta SET actualizado_en = now(),
              veces_reubicada = (SELECT COUNT(*) FROM propuesta_historial WHERE id_propuesta = $1 AND tipo = 'reubicacion')
        WHERE id_propuesta = $1`,
      [id]
    );
    await client.query("COMMIT");
    return obtener(id);
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

/**
 * Elimina TODAS las propuestas vigentes de una vez (misma baja lógica que una
 * por una: desaparecen del mapa y la lista, su historial queda).
 */
export async function eliminarTodas(motivo: string | null, usuario: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `WITH quitadas AS (
         UPDATE propuesta SET eliminada = TRUE, actualizado_en = now()
          WHERE NOT eliminada
         RETURNING id_propuesta
       )
       INSERT INTO propuesta_historial (id_propuesta, tipo, nota, usuario)
       SELECT id_propuesta, 'eliminacion', $1, $2 FROM quitadas
       RETURNING id_propuesta`,
      [motivo || "Eliminada con «Eliminar todas»", usuario]
    );
    await client.query("COMMIT");
    return { eliminadas: rows.length };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

/** Baja lógica: la propuesta desaparece del mapa pero su historial queda. */
export async function eliminar(id: number, motivo: string | null, usuario: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await viva(client, id);
    await client.query("UPDATE propuesta SET eliminada = TRUE, actualizado_en = now() WHERE id_propuesta = $1", [id]);
    await client.query(
      `INSERT INTO propuesta_historial (id_propuesta, tipo, nota, usuario) VALUES ($1, 'eliminacion', $2, $3)`,
      [id, motivo, usuario]
    );
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
}

export async function resumen() {
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE estado = 'en_analisis')::int AS en_analisis,
            COUNT(*) FILTER (WHERE estado = 'viable')::int AS viables,
            COUNT(*) FILTER (WHERE estado = 'no_viable')::int AS no_viables,
            COUNT(*) FILTER (WHERE estado = 'aprobada')::int AS aprobadas,
            COUNT(*) FILTER (WHERE veces_reubicada > 0)::int AS reubicadas,
            COUNT(*) FILTER (WHERE municipio_original IS DISTINCT FROM municipio_nombre)::int AS cambiaron_municipio
       FROM propuesta WHERE NOT eliminada`
  );
  return rows[0];
}
