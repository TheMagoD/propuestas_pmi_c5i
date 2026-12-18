import type { FeatureCollection, LineString } from "geojson";

export interface Municipio {
  clave_inegi: string;
  nombre: string;
}

export interface PmiBase {
  id_pmi_base: number;
  clave: string;
  nombre: string | null;
  direccion: string | null;
  latitud: number;
  longitud: number;
  municipio_origen: string | null;
  municipio_clave: string | null;
  municipio_nombre: string | null;
  localidad: string | null;
  vigente: boolean;
  importado_en: string;
}

export interface ResumenPmi {
  vigentes: number;
  no_vigentes: number;
  municipios: number;
  ultima_importacion: string | null;
}

/** Resultado de cargar PMI: cada carga reemplaza a todos los anteriores. */
export interface ResumenImportacionPmi {
  origen: "monitoreoc5" | "kmz";
  recibidos: number;
  cargados: number;
  reemplazados: number;
  sin_coordenadas: number;
  fuera_de_oaxaca: number;
  claves_repetidas: number;
  exportado_en: string | null;
}

export type TipoCapa = "fibra" | "incidentes" | "otra";

export interface Capa {
  id_capa: number;
  nombre: string;
  tipo: TipoCapa;
  color: string;
  /** Ícono de sus puntos (ver lib/iconosCapa); "punto" o null = circulito. */
  icono: string | null;
  visible: boolean;
  total_elementos: number;
  longitud_m: number | null;
  creado_por: string;
  creado_en: string;
}

export interface PmiCercano {
  clave: string;
  nombre: string | null;
  distancia_m: number;
}

export interface Propuesta {
  id_propuesta: number;
  clave: string;
  nombre: string;
  descripcion: string | null;
  latitud: number;
  longitud: number;
  municipio_clave: string | null;
  municipio_nombre: string | null;
  municipio_original: string | null;
  cambio_municipio: boolean;
  estado: string;
  veces_reubicada: number;
  creado_por: string;
  creado_en: string;
  actualizado_en: string;
  total_notas: number;
  ultima_nota: string | null;
  eliminada?: boolean;
  pmi_cercano: PmiCercano | null;
  /** Cómo se conectaría; null = sin definir (propuestas de antes). */
  conexion: "fibra" | "enlace" | null;
  /** Foto del sitio elegido cuando la conexión es por enlace. */
  enlace_sitio: SitioEnlace | null;
}

/** Sitio (punto de una capa) al que se conecta una propuesta por enlace. */
export interface SitioEnlace {
  id_capa: number;
  indice: number;
  capa: string;
  nombre: string;
  latitud: number;
  longitud: number;
  municipio: string | null;
}

/** Lo que devuelve /capas/sitios: capas con puntos y sus sitios. */
export interface CapaConSitios {
  id_capa: number;
  nombre: string;
  color: string;
  icono: string | null;
  sitios: { indice: number; nombre: string; latitud: number; longitud: number; municipio: string | null }[];
}

export interface HistorialPropuesta {
  id_historial: number;
  tipo: "creacion" | "reubicacion" | "nota" | "cambio_estado" | "edicion" | "eliminacion";
  nota: string | null;
  latitud_anterior: number | null;
  longitud_anterior: number | null;
  latitud_nueva: number | null;
  longitud_nueva: number | null;
  municipio_anterior: string | null;
  municipio_nuevo: string | null;
  cambio_municipio: boolean;
  distancia_m: number | null;
  estado_anterior: string | null;
  estado_nuevo: string | null;
  usuario: string;
  fecha: string;
}

export interface ResumenPropuestas {
  total: number;
  en_analisis: number;
  viables: number;
  no_viables: number;
  aprobadas: number;
  reubicadas: number;
  cambiaron_municipio: number;
}

export interface Trazo {
  id_trazo: number;
  nombre: string;
  notas: string | null;
  color: string;
  geometria: LineString;
  puntos: number;
  longitud_m: number;
  creado_por: string;
  creado_en: string;
  actualizado_en: string;
}

export interface Importacion {
  id_importacion: number;
  tipo: "pmi" | "capa";
  archivo: string | null;
  resumen: Record<string, unknown>;
  usuario: string;
  fecha: string;
}

export type GeoJsonCapa = FeatureCollection;

/* ---------- Mapa de incidentes (066 / denuncias 089, importado de un .html) ---------- */
/** [lat, lon, índice en `titulos`, color propio o null, valor de cada campo de `campos`…] */
export type PuntoIncidente = [number, number, number, string | null, ...(string | null)[]];

export interface CategoriaIncidentes {
  texto: string;
  tipo: string;
  color: string;
  borde: string;
  radio: number;
  opacidad: number;
  grosor: number;
  on: boolean;
  enCalor: boolean;
  puntos: PuntoIncidente[];
}

export interface SeccionIncidentes {
  titulo: string;
  total: number;
  calor: { on: boolean; radio: number; desenfoque: number; opacidadMin: number; maxZoom: number } | null;
  categorias: CategoriaIncidentes[];
}

export interface MapaIncidentes {
  meta: { id_mapa: number; titulo: string; periodo: string | null; archivo: string | null; total: number; cargado_por: string; cargado_en: string };
  datos: {
    titulo: string;
    periodo: string;
    nota: string;
    campos: string[];
    titulos: string[];
    secciones: SeccionIncidentes[];
  };
}
