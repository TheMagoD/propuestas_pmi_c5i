import * as XLSX from "xlsx";
import type { HistorialPropuesta, Propuesta } from "../types";
import { ETIQUETA_HISTORIAL, infoEstado } from "./estilos";
import { coordenada, enlaceGoogleMaps, fechaHora, metros } from "./formato";
import { distanciaM } from "./mapa";

/** Un evento del historial con los datos de su propuesta (lo que da GET /propuestas/historial). */
export interface EventoHistorial extends HistorialPropuesta {
  id_propuesta: number;
  clave: string;
  propuesta: string;
  eliminada?: boolean;
}

/** Une el historial de una sola propuesta (GET /propuestas/:id/historial) con sus datos. */
export function eventosDe(p: Propuesta, historial: HistorialPropuesta[]): EventoHistorial[] {
  return historial.map((h) => ({ ...h, id_propuesta: p.id_propuesta, clave: p.clave, propuesta: p.nombre }));
}

const punto = (lat: number | null, lon: number | null) =>
  lat === null || lon === null ? "" : `(${coordenada(lat, 6)}, ${coordenada(lon, 6)})`;

/** Texto legible de lo que pasó en cada evento. */
function detalle(h: EventoHistorial): string {
  switch (h.tipo) {
    case "creacion":
      return [`Creada en ${punto(h.latitud_nueva, h.longitud_nueva)}`.trim(), h.municipio_nuevo && `municipio ${h.municipio_nuevo}`]
        .filter(Boolean)
        .join(" · ");
    case "reubicacion": {
      const partes = [
        `Movida ${h.distancia_m !== null ? metros(h.distancia_m) : ""} de ${punto(h.latitud_anterior, h.longitud_anterior)} a ${punto(h.latitud_nueva, h.longitud_nueva)}`,
      ];
      if (h.cambio_municipio) partes.push(`cambió de municipio: ${h.municipio_anterior ?? "—"} → ${h.municipio_nuevo ?? "—"}`);
      return partes.join(" · ");
    }
    case "cambio_estado":
      return `Estado: ${infoEstado(h.estado_anterior ?? "").etiqueta} → ${infoEstado(h.estado_nuevo ?? "").etiqueta}`;
    case "eliminacion":
      return "Propuesta eliminada";
    default:
      return h.nota ?? "";
  }
}

/** Hoja con encabezado fijo, filtro y ancho de columnas razonable. */
function hoja(filas: Record<string, unknown>[], anchos: Record<string, number> = {}) {
  const ws = XLSX.utils.json_to_sheet(filas);
  const columnas = filas.length ? Object.keys(filas[0]) : [];
  ws["!cols"] = columnas.map((c) => ({
    wch: anchos[c] ?? Math.min(45, Math.max(c.length + 2, ...filas.slice(0, 200).map((f) => String(f[c] ?? "").length + 1))),
  }));
  if (filas.length) ws["!autofilter"] = { ref: ws["!ref"]! };
  return ws;
}

/**
 * Excel de propuestas con su historial completo:
 *  - Propuestas: estado actual de cada una.
 *  - Historial: TODOS los cambios (creación, movimientos, estados, notas,
 *    ediciones, eliminación) en orden cronológico, con un texto legible.
 *  - Movimientos: solo las reubicaciones, de dónde a dónde.
 */
export function descargarExcelPropuestas(propuestas: Propuesta[], eventos: EventoHistorial[], nombreArchivo: string) {
  const ids = new Set(propuestas.map((p) => p.id_propuesta));
  const delas = eventos
    .filter((h) => ids.has(h.id_propuesta))
    .sort((a, b) => a.id_propuesta - b.id_propuesta || a.fecha.localeCompare(b.fecha) || a.id_historial - b.id_historial);

  const porPropuesta = new Map<number, EventoHistorial[]>();
  for (const h of delas) porPropuesta.set(h.id_propuesta, [...(porPropuesta.get(h.id_propuesta) ?? []), h]);

  const hojaPropuestas = propuestas.map((p) => {
    const hs = porPropuesta.get(p.id_propuesta) ?? [];
    return {
      Clave: p.clave,
      Nombre: p.nombre,
      Estado: infoEstado(p.estado).etiqueta,
      Municipio: p.municipio_nombre ?? "Fuera de Oaxaca",
      "Municipio original": p.municipio_original ?? "",
      "Cambió de municipio": p.cambio_municipio ? "SÍ" : "NO",
      Latitud: p.latitud,
      Longitud: p.longitud,
      "Veces reubicada": p.veces_reubicada,
      "Total de cambios": hs.length,
      "Último cambio": hs.length ? fechaHora(hs[hs.length - 1].fecha) : "",
      "PMI más cercano": p.pmi_cercano?.clave ?? "",
      "Distancia al PMI (m)": p.pmi_cercano?.distancia_m ?? "",
      Conexión: p.conexion === "fibra" ? "Fibra" : p.conexion === "enlace" ? "Enlace" : "",
      "Sitio de enlace": p.enlace_sitio?.nombre ?? "",
      "Municipio del sitio": p.enlace_sitio?.municipio ?? "",
      "Tramo al sitio (m)": p.enlace_sitio
        ? Math.round(distanciaM(p.latitud, p.longitud, p.enlace_sitio.latitud, p.enlace_sitio.longitud))
        : "",
      Descripción: p.descripcion ?? "",
      "Última nota": p.ultima_nota ?? "",
      "Creada por": p.creado_por,
      "Creada el": fechaHora(p.creado_en),
      "Google Maps": enlaceGoogleMaps(p.latitud, p.longitud),
    };
  });

  const hojaHistorial = delas.map((h) => {
    const n = (porPropuesta.get(h.id_propuesta) ?? []).indexOf(h) + 1;
    return {
      Clave: h.clave,
      Propuesta: h.propuesta,
      "#": n,
      Fecha: fechaHora(h.fecha),
      Usuario: h.usuario,
      "Tipo de cambio": ETIQUETA_HISTORIAL[h.tipo] ?? h.tipo,
      Detalle: detalle(h),
      Nota: h.tipo === "nota" || h.tipo === "edicion" ? "" : h.nota ?? "",
      "Estado anterior": h.estado_anterior ? infoEstado(h.estado_anterior).etiqueta : "",
      "Estado nuevo": h.estado_nuevo ? infoEstado(h.estado_nuevo).etiqueta : "",
      "Lat. anterior": h.latitud_anterior ?? "",
      "Lon. anterior": h.longitud_anterior ?? "",
      "Lat. nueva": h.latitud_nueva ?? "",
      "Lon. nueva": h.longitud_nueva ?? "",
      "Distancia movida (m)": h.distancia_m ?? "",
      "Municipio anterior": h.municipio_anterior ?? "",
      "Municipio nuevo": h.municipio_nuevo ?? "",
      "Cambió de municipio": h.cambio_municipio ? "SÍ" : "",
    };
  });

  const hojaMovimientos = delas
    .filter((h) => h.tipo === "reubicacion")
    .map((h) => ({
      Clave: h.clave,
      Propuesta: h.propuesta,
      Fecha: fechaHora(h.fecha),
      Usuario: h.usuario,
      "Distancia (m)": h.distancia_m ?? "",
      Desde: punto(h.latitud_anterior, h.longitud_anterior),
      Hasta: punto(h.latitud_nueva, h.longitud_nueva),
      "Municipio anterior": h.municipio_anterior ?? "",
      "Municipio nuevo": h.municipio_nuevo ?? "",
      "Cambió de municipio": h.cambio_municipio ? "SÍ" : "NO",
      Motivo: h.nota ?? "",
      "Ver antes": h.latitud_anterior !== null && h.longitud_anterior !== null ? enlaceGoogleMaps(h.latitud_anterior, h.longitud_anterior) : "",
      "Ver después": h.latitud_nueva !== null && h.longitud_nueva !== null ? enlaceGoogleMaps(h.latitud_nueva, h.longitud_nueva) : "",
    }));

  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja(hojaPropuestas, { "Google Maps": 30 }), "Propuestas");
  XLSX.utils.book_append_sheet(libro, hoja(hojaHistorial, { Detalle: 70 }), "Historial");
  XLSX.utils.book_append_sheet(libro, hoja(hojaMovimientos, { "Ver antes": 30, "Ver después": 30, Motivo: 40 }), "Movimientos");
  XLSX.writeFile(libro, nombreArchivo);
}
