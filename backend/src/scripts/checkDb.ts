import bcrypt from "bcryptjs";
import { pool } from "../config/db";
import { repararAcentos } from "./repararAcentos";

/** Confirma que el esquema está completo y cuánto hay cargado. */
const TABLAS = ["municipio", "importacion", "pmi_base", "capa", "propuesta", "propuesta_historial", "trazo_fibra"];

// Tablas añadidas después de la primera instalación: se crean solas aquí
// (deploy/actualizar.sh corre db:check), sin tocar los datos existentes.
const MIGRACIONES = [
  `CREATE TABLE IF NOT EXISTS limite_municipio (
     municipio_clave VARCHAR(5) NOT NULL REFERENCES municipio(clave_inegi) ON DELETE CASCADE,
     anio            INT NOT NULL,
     limite          INT NOT NULL CHECK (limite >= 0),
     actualizado_por VARCHAR(50) NOT NULL,
     actualizado_en  TIMESTAMP NOT NULL DEFAULT now(),
     PRIMARY KEY (municipio_clave, anio)
   )`,
  `CREATE TABLE IF NOT EXISTS mapa_incidentes (
     id_mapa      SERIAL PRIMARY KEY,
     titulo       VARCHAR(200) NOT NULL,
     periodo      VARCHAR(200),
     archivo      VARCHAR(200),
     total        INT NOT NULL,
     datos        JSONB NOT NULL,
     cargado_por  VARCHAR(50) NOT NULL,
     cargado_en   TIMESTAMP NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE IF NOT EXISTS usuario_sistema (
     id_usuario  SERIAL PRIMARY KEY,
     usuario     VARCHAR(50) NOT NULL UNIQUE,
     nombre      VARCHAR(120) NOT NULL,
     password    VARCHAR(100) NOT NULL,
     activo      BOOLEAN NOT NULL DEFAULT true,
     creado_en   TIMESTAMP NOT NULL DEFAULT now()
   )`,
  // De dónde salió cada usuario: 'local' (alta aquí) o 'monitoreoc5' (importado).
  `ALTER TABLE usuario_sistema ADD COLUMN IF NOT EXISTS origen VARCHAR(20) NOT NULL DEFAULT 'local'`,
  // Foto de perfil como data URL (ya recortada y reducida en el navegador, ~20 KB).
  `ALTER TABLE usuario_sistema ADD COLUMN IF NOT EXISTS foto TEXT`,
  // Ícono de los puntos de una capa (catálogo en frontend/src/lib/iconosCapa.tsx); null = circulito.
  `ALTER TABLE capa ADD COLUMN IF NOT EXISTS icono VARCHAR(30)`,
  // Cómo se conectaría la propuesta: por fibra o por enlace a un sitio (de una capa).
  `ALTER TABLE propuesta ADD COLUMN IF NOT EXISTS conexion VARCHAR(10)`,
  `ALTER TABLE propuesta ADD COLUMN IF NOT EXISTS enlace_sitio JSONB`,
  `DO $$ BEGIN
     ALTER TABLE propuesta ADD CONSTRAINT chk_propuesta_conexion CHECK (conexion IN ('fibra', 'enlace'));
   EXCEPTION WHEN duplicate_object THEN NULL; END $$`,
  // PMI desde KMZ: la clave es el nombre del punto, que puede ser más largo.
  `ALTER TABLE pmi_base ALTER COLUMN clave TYPE VARCHAR(100)`,
  // Ya no hay estado "descartada": lo que se descarta se elimina. Las que
  // quedaban se eliminan (baja lógica, su historial queda) con su registro.
  `WITH quitadas AS (
     UPDATE propuesta SET eliminada = TRUE, actualizado_en = now()
      WHERE estado = 'descartada' AND NOT eliminada
     RETURNING id_propuesta
   )
   INSERT INTO propuesta_historial (id_propuesta, tipo, nota, usuario)
   SELECT id_propuesta, 'eliminacion', 'Estaba descartada: se eliminó al quitar el estado "Descartada" del sistema', 'sistema'
     FROM quitadas`,
];

/** Usuario inicial: solo se crea si la tabla está vacía (no pisa una contraseña ya cambiada). */
async function sembrarAdmin() {
  const { rows } = await pool.query("SELECT COUNT(*)::int AS n FROM usuario_sistema");
  if (rows[0].n > 0) return;
  const hash = await bcrypt.hash("12345678", 10);
  await pool.query(
    `INSERT INTO usuario_sistema (usuario, nombre, password) VALUES ('admin', 'Administrador', $1)
     ON CONFLICT (usuario) DO NOTHING`,
    [hash]
  );
  console.log("Usuario inicial creado: admin / 12345678");
}

async function main() {
  const { rows } = await pool.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`
  );
  const existentes = new Set(rows.map((r) => r.table_name));
  const faltan = TABLAS.filter((t) => !existentes.has(t));
  if (faltan.length) {
    console.error(`Faltan tablas: ${faltan.join(", ")}. Corre context/esquema.sql sobre una base vacía.`);
    process.exit(1);
  }
  for (const sql of MIGRACIONES) await pool.query(sql);
  await sembrarAdmin();
  console.log("Esquema completo.");

  // Acentos rotos de archivos cargados antes de detectar la codificación.
  const { corregidos, perdidos } = await repararAcentos(pool);
  if (corregidos) console.log(`Acentos reparados en ${corregidos} registro(s).`);
  for (const p of perdidos) {
    console.log(`Aviso: ${p.n} registro(s) en ${p.donde} tienen "�" (el acento se perdió al cargarlos): vuelve a cargar ese archivo.`);
  }

  for (const t of ["municipio", "pmi_base", "capa", "propuesta", "trazo_fibra"]) {
    const { rows: c } = await pool.query(`SELECT COUNT(*)::int AS n FROM ${t}`);
    console.log(`  ${t.padEnd(12)} ${c[0].n}`);
  }
  const m = await pool.query("SELECT COUNT(*)::int AS n FROM municipio");
  if (m.rows[0].n === 0) console.log("Aviso: sin municipios. Corre `pnpm seed:municipios`.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => pool.end());
