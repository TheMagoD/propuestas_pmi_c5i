-- =====================================================================
--  Propuestas de PMI — C5i Oaxaca
--  Esquema completo. Se corre UNA sola vez sobre una base vacía:
--
--      createdb -U postgres rutas_pmi
--      psql -U postgres -d rutas_pmi -f context/esquema.sql
--      pnpm seed:municipios     # polígonos INEGI de los 570 municipios
--
--  Principios (los mismos de monitoreoc5):
--   - La lógica vive en el backend; la base guarda y protege integridad.
--   - El historial guarda una FOTO (coordenadas, municipio, usuario como
--     texto), no apuntadores: aunque cambie la
--     propuesta, el registro de "de dónde a dónde se movió" no se altera.
--   - Sin PostGIS: los cálculos geográficos (municipio de un punto, metros
--     de un trazo) los hace el backend con Turf. Las geometrías se guardan
--     como GeoJSON en JSONB.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Municipios de Oaxaca con su polígono (INEGI, Marco Geoestadístico 2023).
-- `clave_inegi` es el CVEGEO de 5 dígitos, el mismo que usa monitoreoc5.
-- Los llena `pnpm seed:municipios` desde backend/src/data/oaxaca-municipios.json.
-- ---------------------------------------------------------------------
CREATE TABLE municipio (
    clave_inegi  VARCHAR(5) PRIMARY KEY,
    nombre       VARCHAR(120) NOT NULL,
    geometria    JSONB NOT NULL,          -- Polygon / MultiPolygon (GeoJSON)
    -- Caja envolvente para descartar rápido sin abrir el polígono.
    bbox_oeste   DOUBLE PRECISION NOT NULL,
    bbox_sur     DOUBLE PRECISION NOT NULL,
    bbox_este    DOUBLE PRECISION NOT NULL,
    bbox_norte   DOUBLE PRECISION NOT NULL
);

-- ---------------------------------------------------------------------
-- Importaciones: cada archivo que entró al sistema (PMI de monitoreoc5,
-- KMZ de fibra, KMZ/CSV de incidentes). Auditoría de qué, quién y cuándo.
-- ---------------------------------------------------------------------
CREATE TABLE importacion (
    id_importacion  SERIAL PRIMARY KEY,
    tipo            VARCHAR(20) NOT NULL,          -- 'pmi' | 'capa'
    archivo         VARCHAR(200),
    resumen         JSONB NOT NULL DEFAULT '{}',   -- { nuevos, actualizados, ... }
    usuario         VARCHAR(50) NOT NULL,          -- foto del usuario (texto)
    fecha           TIMESTAMP NOT NULL DEFAULT now(),
    CONSTRAINT chk_importacion_tipo CHECK (tipo IN ('pmi', 'capa'))
);

-- ---------------------------------------------------------------------
-- PMI existentes: de la exportación de monitoreoc5 (.json) o de un KMZ/KML
-- (el nombre del punto es la clave). Cada carga REEMPLAZA todos los PMI:
-- no se compara con lo anterior, queda solo la última carga.
-- ---------------------------------------------------------------------
CREATE TABLE pmi_base (
    id_pmi_base        SERIAL PRIMARY KEY,
    clave              VARCHAR(100) UNIQUE NOT NULL,
    nombre             VARCHAR(100),
    direccion          VARCHAR(250),
    latitud            DECIMAL(10,7) NOT NULL,
    longitud           DECIMAL(10,7) NOT NULL,
    -- Municipio que trae monitoreoc5 (por localidad) y el que calcula este
    -- sistema por polígono. Normalmente coinciden; si no, se ve en pantalla.
    municipio_origen   VARCHAR(120),
    municipio_clave    VARCHAR(5) REFERENCES municipio(clave_inegi) ON DELETE SET NULL,
    municipio_nombre   VARCHAR(120),
    localidad          VARCHAR(120),
    vigente            BOOLEAN NOT NULL DEFAULT TRUE,
    id_importacion     INT REFERENCES importacion(id_importacion) ON DELETE SET NULL,
    importado_en       TIMESTAMP NOT NULL DEFAULT now()
);

CREATE INDEX idx_pmi_base_vigente ON pmi_base(vigente) WHERE vigente;

-- ---------------------------------------------------------------------
-- Capas importadas (KMZ/KML/CSV): la fibra óptica trazada, los incidentes
-- del mapa de calor, o cualquier otra que llegue después. Se guardan como
-- GeoJSON FeatureCollection ya convertido, para que el mapa las pinte sin
-- volver a leer el archivo. `visible` es la visibilidad por omisión; cada
-- quien la prende o apaga en el mapa.
-- ---------------------------------------------------------------------
CREATE TABLE capa (
    id_capa         SERIAL PRIMARY KEY,
    nombre          VARCHAR(100) NOT NULL,
    tipo            VARCHAR(20) NOT NULL,           -- 'fibra' | 'incidentes' | 'otra'
    color           VARCHAR(7) NOT NULL DEFAULT '#2563eb',
    icono           VARCHAR(30),                    -- ícono de sus puntos; NULL = circulito
    visible         BOOLEAN NOT NULL DEFAULT TRUE,
    geojson         JSONB NOT NULL,
    total_elementos INT NOT NULL DEFAULT 0,
    -- Metros totales de líneas (fibra). NULL en capas de puntos.
    longitud_m      DOUBLE PRECISION,
    id_importacion  INT REFERENCES importacion(id_importacion) ON DELETE SET NULL,
    creado_por      VARCHAR(50) NOT NULL,
    creado_en       TIMESTAMP NOT NULL DEFAULT now(),
    CONSTRAINT chk_capa_tipo CHECK (tipo IN ('fibra', 'incidentes', 'otra'))
);

-- ---------------------------------------------------------------------
-- Propuestas de nuevos PMI (cámaras). Lo vivo de cada propuesta está aquí;
-- TODO lo que le pasa queda en `propuesta_historial`.
-- ---------------------------------------------------------------------
CREATE TABLE propuesta (
    id_propuesta       SERIAL PRIMARY KEY,
    clave              VARCHAR(20) UNIQUE NOT NULL,   -- 'PROP-0001', la pone el backend
    nombre             VARCHAR(100) NOT NULL,
    descripcion        VARCHAR(500),
    latitud            DECIMAL(10,7) NOT NULL,
    longitud           DECIMAL(10,7) NOT NULL,
    municipio_clave    VARCHAR(5) REFERENCES municipio(clave_inegi) ON DELETE SET NULL,
    municipio_nombre   VARCHAR(120),
    -- Dónde nació: para saber de un vistazo si hoy está en otro municipio.
    municipio_original VARCHAR(120),
    estado             VARCHAR(20) NOT NULL DEFAULT 'en_analisis',
    -- Cómo se conectaría: 'fibra' o 'enlace'. Si es enlace, `enlace_sitio` guarda
    -- una FOTO del sitio elegido (de una capa): { id_capa, capa, nombre,
    -- latitud, longitud, municipio }. Es foto para no perderla si la capa cambia.
    conexion           VARCHAR(10),
    enlace_sitio       JSONB,
    veces_reubicada    INT NOT NULL DEFAULT 0,
    eliminada          BOOLEAN NOT NULL DEFAULT FALSE,
    creado_por         VARCHAR(50) NOT NULL,
    creado_en          TIMESTAMP NOT NULL DEFAULT now(),
    actualizado_en     TIMESTAMP NOT NULL DEFAULT now(),
    CONSTRAINT chk_propuesta_estado CHECK (
        -- 'descartada' ya no se usa (lo descartado se elimina); se deja para el historial viejo.
        estado IN ('en_analisis', 'viable', 'no_viable', 'aprobada', 'descartada')
    ),
    CONSTRAINT chk_propuesta_conexion CHECK (conexion IN ('fibra', 'enlace'))
);

CREATE INDEX idx_propuesta_viva ON propuesta(eliminada) WHERE NOT eliminada;

-- Todo lo que le pasa a una propuesta, en orden. Es solo-inserción: nunca
-- se edita ni se borra una fila. Las columnas de ubicación solo se llenan en
-- 'creacion' y 'reubicacion'; `cambio_municipio` es la alerta automática.
CREATE TABLE propuesta_historial (
    id_historial        SERIAL PRIMARY KEY,
    id_propuesta        INT NOT NULL REFERENCES propuesta(id_propuesta) ON DELETE CASCADE,
    tipo                VARCHAR(20) NOT NULL,
    -- 'creacion' | 'reubicacion' | 'nota' | 'cambio_estado' | 'edicion' | 'eliminacion'
    nota                VARCHAR(1000),
    latitud_anterior    DECIMAL(10,7),
    longitud_anterior   DECIMAL(10,7),
    latitud_nueva       DECIMAL(10,7),
    longitud_nueva      DECIMAL(10,7),
    municipio_anterior  VARCHAR(120),
    municipio_nuevo     VARCHAR(120),
    cambio_municipio    BOOLEAN NOT NULL DEFAULT FALSE,
    distancia_m         DOUBLE PRECISION,            -- cuánto se movió
    estado_anterior     VARCHAR(20),
    estado_nuevo        VARCHAR(20),
    usuario             VARCHAR(50) NOT NULL,        -- foto (texto), no FK
    fecha               TIMESTAMP NOT NULL DEFAULT now(),
    CONSTRAINT chk_historial_tipo CHECK (
        tipo IN ('creacion', 'reubicacion', 'nota', 'cambio_estado', 'edicion', 'eliminacion')
    )
);

CREATE INDEX idx_historial_propuesta ON propuesta_historial(id_propuesta, fecha);

-- ---------------------------------------------------------------------
-- Trazos libres de fibra que dibuja el usuario en el mapa. La longitud en
-- metros la calcula el backend al guardar (geodésica, con Turf) y queda
-- fija con el trazo.
-- ---------------------------------------------------------------------
CREATE TABLE trazo_fibra (
    id_trazo       SERIAL PRIMARY KEY,
    nombre         VARCHAR(100) NOT NULL,
    notas          VARCHAR(500),
    color          VARCHAR(7) NOT NULL DEFAULT '#9f2241',
    geometria      JSONB NOT NULL,          -- LineString (GeoJSON)
    puntos         INT NOT NULL,
    longitud_m     DOUBLE PRECISION NOT NULL,
    creado_por     VARCHAR(50) NOT NULL,
    creado_en      TIMESTAMP NOT NULL DEFAULT now(),
    actualizado_en TIMESTAMP NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Límite de PMI por municipio y por año. Lo escribe a mano el usuario en
-- Propuestas › Por municipio. Sin fila = sin límite definido.
-- (`pnpm db:check` la crea si falta en una base ya existente.)
-- ---------------------------------------------------------------------
CREATE TABLE limite_municipio (
    municipio_clave VARCHAR(5) NOT NULL REFERENCES municipio(clave_inegi) ON DELETE CASCADE,
    anio            INT NOT NULL,
    limite          INT NOT NULL CHECK (limite >= 0),
    actualizado_por VARCHAR(50) NOT NULL,
    actualizado_en  TIMESTAMP NOT NULL DEFAULT now(),
    PRIMARY KEY (municipio_clave, anio)
);

-- ---------------------------------------------------------------------
-- Mapa de incidentes (066 y denuncias 089) que se entrega como .html
-- (folium). Se guarda ya leído: `datos` trae secciones, categorías,
-- colores y cada punto con su detalle. Solo hay uno vigente: importar
-- otro reemplaza al anterior.
-- (`pnpm db:check` la crea si falta en una base ya existente.)
-- ---------------------------------------------------------------------
CREATE TABLE mapa_incidentes (
    id_mapa      SERIAL PRIMARY KEY,
    titulo       VARCHAR(200) NOT NULL,
    periodo      VARCHAR(200),
    archivo      VARCHAR(200),
    total        INT NOT NULL,
    datos        JSONB NOT NULL,
    cargado_por  VARCHAR(50) NOT NULL,
    cargado_en   TIMESTAMP NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- Usuarios que pueden entrar al sistema (login). La contraseña se guarda
-- con bcrypt. `pnpm db:check` crea la tabla y, si está vacía, el usuario
-- inicial admin / 12345678.
-- ---------------------------------------------------------------------
CREATE TABLE usuario_sistema (
    id_usuario  SERIAL PRIMARY KEY,
    usuario     VARCHAR(50) NOT NULL UNIQUE,
    nombre      VARCHAR(120) NOT NULL,
    password    VARCHAR(100) NOT NULL,
    activo      BOOLEAN NOT NULL DEFAULT true,
    creado_en   TIMESTAMP NOT NULL DEFAULT now(),
    origen      VARCHAR(20) NOT NULL DEFAULT 'local',  -- 'local' | 'monitoreoc5' (importado)
    foto        TEXT                                   -- foto de perfil (data URL, ~20 KB)
);
