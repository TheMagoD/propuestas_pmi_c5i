import { app } from "./app";
import { pool } from "./config/db";
import { env } from "./config/env";
import { cargarMunicipios } from "./modules/municipios/municipio.service";

async function main() {
  try {
    await pool.query("SELECT 1");
    console.log("Conexión a PostgreSQL establecida");
  } catch (error) {
    console.error("No se pudo conectar a PostgreSQL. Revisa tu .env", error);
    process.exit(1);
  }

  // Los polígonos municipales se cargan a memoria al arrancar: la primera
  // propuesta no debe esperar a leerlos.
  const municipios = await cargarMunicipios();
  if (municipios.length === 0) {
    console.warn("La tabla municipio está vacía: corre `pnpm seed:municipios` para que las propuestas detecten su municipio.");
  } else {
    console.log(`${municipios.length} municipios cargados en memoria`);
  }

  app.listen(env.port, () => {
    console.log(`Backend escuchando en http://localhost:${env.port}`);
  });
}

main();
