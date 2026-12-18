# Propuestas de PMI — C5i Oaxaca (`rutaspmi`)

Sistema **aparte** de monitoreoc5 para planear **nuevas cámaras (PMI)** sobre un
mapa: los PMI existentes como referencia, propuestas con historial completo
de reubicaciones y notas, capas KMZ de fibra óptica e incidentes (mapa de
calor), y trazos libres de fibra con su longitud en metros.

Comparte stack con monitoreoc5 (Express + TypeScript +
PostgreSQL, React + Vite + Tailwind + Leaflet), pero tiene su **propia base de
datos** y no toca la del monitoreo. Lo único que cruza entre los dos es un
archivo `.json` exportado desde monitoreoc5.

## Qué hace

| Pantalla | Qué |
| --- | --- |
| **Mapa** | Capas prendibles/apagables: PMI existentes, propuestas (con filtro por estado), trazos propios, límites municipales, cada KMZ de fibra, cada capa de incidentes como mapa de calor. Buscador por clave/nombre. |
| ↳ Nueva propuesta | Clic en el mapa → nombre, descripción, primera nota. Detecta el **municipio** (polígonos INEGI) y el **PMI más cercano** con su distancia. |
| ↳ Reubicar | Arrastrar el marcador o clic en el destino → **motivo obligatorio**. Guarda de dónde a dónde, cuántos metros y **si cambió de municipio** (alerta automática). |
| ↳ Notas y estado | Notas libres (viable / no viable / observaciones) y estados: En análisis, Viable, No viable, Aprobada, Descartada. |
| ↳ Historial | Línea de tiempo de la propuesta: creación, cada reubicación (con coordenadas anteriores y nuevas), notas, cambios de estado, edición, eliminación. Solo-inserción: nunca se edita ni se borra. |
| ↳ Trazar fibra | Clic por clic sobre el mapa; metros en vivo; se guarda con nombre, notas y color. Los metros definitivos los calcula el servidor. |
| **Propuestas** | Tabla con filtros (estado, municipio, "solo las que cambiaron de municipio"), KPIs y **Excel** con dos hojas: propuestas e historial completo. |
| **Capas (KMZ / CSV)** | Importar `.kmz`, `.kml`, `.csv` o `.geojson` como *fibra*, *incidentes* u *otra*; renombrar, color, visibilidad por omisión; eliminar. |
| **Importar PMI** | Subir el `.json` que exporta monitoreoc5. Upsert por clave; lo que ya no viene queda "no vigente" (no se borra). Historial de importaciones. |

## Instalación

Requisitos: Node 22+, pnpm, PostgreSQL 14+ (sin PostGIS: los cálculos
geográficos los hace el backend con Turf).

```bash
# 1. Base de datos
createdb -U postgres rutas_pmi
psql -U postgres -d rutas_pmi -f context/esquema.sql

# 2. Backend
cd backend
pnpm install
copy .env.example .env        # y ajustar DB_PASSWORD
pnpm seed:municipios          # 570 municipios de Oaxaca con sus polígonos (INEGI, MG dic. 2025)
pnpm municipios:recalcular    # tras cambiar los límites: recalcula el municipio de PMI y propuestas (--aplicar para guardar)
pnpm db:check
pnpm dev                      # http://localhost:4100

# 3. Frontend
cd ../frontend
pnpm install
copy .env.example .env        # VITE_API_URL=http://localhost:4100/api
pnpm dev                      # http://localhost:5174
```

**Servidor (Ubuntu + nginx + systemd):** ver [`deploy/README.md`](deploy/README.md). Primera vez `deploy/instalar.sh`; después, cada actualización `deploy/actualizar.sh`.

**Sin login:** el sistema abre directo en el mapa y cualquiera que llegue a la
dirección puede usarlo todo (crear, reubicar, importar, borrar). El historial
registra las acciones como usuario `sistema`. Si se publica en una red
compartida, conviene limitarlo por red (firewall / VPN) o volver a añadir
autenticación.

Puertos 4100 / 5174 a propósito, para que pueda correr al mismo tiempo que
monitoreoc5 (4000 / 5173) en la misma máquina.

## Traer los PMI de monitoreoc5

1. En **monitoreoc5**, con cuenta de administrador: **PMI → Exportar para
   Propuestas de PMI**. Se descarga `pmi-monitoreoc5-AAAA-MM-DD.json`.
2. Aquí: **Importar PMI → subir el archivo**.
3. Repetir cuando el inventario cambie: se actualiza por clave, sin duplicar.

El archivo trae solo clave, nombre, dirección, coordenadas, municipio y
localidad. A cada PMI se le vuelve a calcular el municipio con los polígonos
del INEGI (columna `municipio_nombre`), y se conserva el que traía
monitoreoc5 (`municipio_origen`) por si no coinciden.

## Capas: formatos que entiende

- **KMZ / KML** (Google Earth): líneas (fibra), puntos (incidentes) o polígonos.
  Se toma `name` y `description` de cada *Placemark*.
- **CSV** de puntos: columnas `latitud`/`longitud` (también `lat`/`lon`, `lng`,
  `x`/`y`); opcionales `peso`/`total`/`intensidad` (intensifica el calor),
  `tipo`/`nombre`, `descripcion`. Separador `,` o `;`.
- **GeoJSON**: un `FeatureCollection`.

Una capa de tipo *incidentes* se pinta como **mapa de calor**; de tipo
*fibra* como líneas y se reporta su longitud total; *otra* se pinta tal cual.

## Estructura

```
backend/
  src/config         env, pool de Postgres
  src/middlewares    validación, errores
  src/modules/
    municipios       polígonos INEGI en memoria; localizarMunicipio(lat, lon)
    pmi              importación del .json de monitoreoc5 (upsert por clave)
    capas            KMZ/KML/CSV/GeoJSON → GeoJSON (conversion.ts)
    propuestas       CRUD + historial solo-inserción + PMI más cercano
    trazos           líneas libres, metros calculados en el servidor
    importaciones    auditoría de archivos
  src/scripts        seedMunicipios, checkDb
  src/data           oaxaca-municipios.json (ver FUENTE.md)
frontend/
  src/pages/mapa     MapaPage + PanelCapas + PanelPropuesta + modales + capas
  src/pages/...      propuestas, capas, importar
  src/lib            estilos (tokens de monitoreoc5), mapa, formato, navegación
context/esquema.sql  ÚNICA versión del esquema
```

## Reglas de diseño (heredadas de monitoreoc5)

- Toda la lógica vive en el backend; la base guarda y protege integridad.
- El historial guarda **fotos** (coordenadas, municipio, usuario como texto),
  no apuntadores. Nunca se edita ni se borra una fila del historial.
- Eliminar una propuesta es baja lógica (`eliminada = TRUE`): sale del mapa,
  el historial queda.
- Patrón de CRUD: alta en línea, edición en ventana flotante, baja con
  diálogo de confirmación.
- Sin colores literales en componentes: tokens en `styles/index.css` (paleta neutra).
