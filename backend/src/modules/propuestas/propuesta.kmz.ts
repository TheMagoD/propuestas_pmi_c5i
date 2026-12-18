import JSZip from "jszip";
import { pool } from "../../config/db";
import { listar } from "./propuesta.service";

/**
 * Exporta todas las propuestas vigentes a un KMZ para archivarlas (y abrirlas
 * en Google Earth) antes de empezar otro proyecto. Cada propuesta lleva su
 * estado, conexión, municipio, PMI más cercano e historial completo; además
 * en <ExtendedData> van los campos sueltos para quien los quiera procesar.
 */

const ESTADOS: Record<string, { etiqueta: string; color: string }> = {
  en_analisis: { etiqueta: "En análisis", color: "#2563eb" },
  viable: { etiqueta: "Viable", color: "#16a34a" },
  no_viable: { etiqueta: "No viable", color: "#dc2626" },
  aprobada: { etiqueta: "Aprobada", color: "#7c3aed" },
};
const COLOR_ENLACE = "#7c3aed";

const TIPOS_HISTORIAL: Record<string, string> = {
  creacion: "Creada",
  reubicacion: "Reubicada",
  nota: "Nota",
  cambio_estado: "Cambio de estado",
  edicion: "Edición",
  conexion: "Conexión",
  eliminacion: "Eliminada",
};

const esc = (s: unknown) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** #rrggbb → aabbggrr (así pide KML los colores). */
const colorKml = (hex: string, alfa = "ff") => `${alfa}${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}`;

const fecha = (iso: string | null) => (iso ? iso.replace("T", " ").slice(0, 16) : "");
const estadoTxt = (e: string | null) => (e ? ESTADOS[e]?.etiqueta ?? e : "");

function conexionTxt(p: any): string {
  if (p.conexion === "fibra") return "Fibra";
  if (p.conexion === "enlace") {
    const s = p.enlace_sitio;
    return s ? `Enlace a ${s.nombre ?? "sitio"}${s.municipio ? ` (${s.municipio})` : ""}` : "Enlace";
  }
  return "Por definir";
}

function describirEvento(h: any): string {
  const partes: string[] = [];
  if (h.tipo === "cambio_estado") partes.push(`${estadoTxt(h.estado_anterior)} → ${estadoTxt(h.estado_nuevo)}`);
  if (h.tipo === "reubicacion" && h.distancia_m != null) {
    partes.push(`${Math.round(h.distancia_m)} m${h.cambio_municipio ? ` (${h.municipio_anterior ?? "?"} → ${h.municipio_nuevo ?? "?"})` : ""}`);
  }
  if (h.nota) partes.push(h.nota);
  return partes.join(" · ");
}

function descripcionHtml(p: any, historial: any[]): string {
  const filas: [string, string][] = [
    ["Clave", p.clave],
    ["Estado", estadoTxt(p.estado)],
    ["Conexión", conexionTxt(p)],
    ["Municipio", p.municipio_nombre ?? "Sin municipio"],
    ["Descripción", p.descripcion ?? ""],
    ["PMI más cercano", p.pmi_cercano ? `${p.pmi_cercano.clave} a ${p.pmi_cercano.distancia_m} m` : ""],
    ["Coordenadas", `${Number(p.latitud).toFixed(6)}, ${Number(p.longitud).toFixed(6)}`],
    ["Veces reubicada", String(p.veces_reubicada ?? 0)],
    ["Creada", `${fecha(p.creado_en)}${p.creado_por ? ` por ${p.creado_por}` : ""}`],
    ["Última actualización", fecha(p.actualizado_en)],
  ];
  const tabla = filas
    .filter(([, v]) => v)
    .map(([k, v]) => `<tr><td><b>${esc(k)}</b></td><td>${esc(v)}</td></tr>`)
    .join("");
  const eventos = historial
    .map((h) => `<tr><td>${esc(fecha(h.fecha))}</td><td>${esc(TIPOS_HISTORIAL[h.tipo] ?? h.tipo)}</td><td>${esc(describirEvento(h))}</td><td>${esc(h.usuario ?? "")}</td></tr>`)
    .join("");
  return (
    `<table border="1" cellpadding="3" style="border-collapse:collapse;font-size:12px">${tabla}</table>` +
    (eventos
      ? `<p><b>Historial</b></p><table border="1" cellpadding="3" style="border-collapse:collapse;font-size:11px"><tr><th>Fecha</th><th>Movimiento</th><th>Detalle</th><th>Usuario</th></tr>${eventos}</table>`
      : "")
  );
}

function datosExtendidos(p: any): string {
  const s = p.conexion === "enlace" ? p.enlace_sitio : null;
  const campos: Record<string, unknown> = {
    clave: p.clave,
    estado: p.estado,
    estado_texto: estadoTxt(p.estado),
    conexion: p.conexion ?? "por_definir",
    enlace_sitio: s?.nombre ?? "",
    enlace_capa: s?.capa ?? "",
    enlace_municipio: s?.municipio ?? "",
    enlace_latitud: s?.latitud ?? "",
    enlace_longitud: s?.longitud ?? "",
    municipio: p.municipio_nombre ?? "",
    municipio_clave: p.municipio_clave ?? "",
    descripcion: p.descripcion ?? "",
    pmi_cercano: p.pmi_cercano?.clave ?? "",
    pmi_cercano_m: p.pmi_cercano?.distancia_m ?? "",
    veces_reubicada: p.veces_reubicada ?? 0,
    creado_por: p.creado_por ?? "",
    creado_en: p.creado_en ?? "",
    actualizado_en: p.actualizado_en ?? "",
  };
  return `<ExtendedData>${Object.entries(campos)
    .map(([k, v]) => `<Data name="${k}"><value>${esc(v)}</value></Data>`)
    .join("")}</ExtendedData>`;
}

export async function exportarKmz(): Promise<{ nombre: string; contenido: Buffer; total: number }> {
  const propuestas = await listar({});
  const { rows: eventos } = await pool.query(
    `SELECT h.id_propuesta, h.tipo, h.nota, h.distancia_m, h.cambio_municipio,
            h.municipio_anterior, h.municipio_nuevo, h.estado_anterior, h.estado_nuevo, h.usuario,
            to_char(h.fecha, 'YYYY-MM-DD"T"HH24:MI:SS') AS fecha
       FROM propuesta_historial h
       JOIN propuesta p ON p.id_propuesta = h.id_propuesta
      WHERE NOT p.eliminada
      ORDER BY h.fecha, h.id_historial`
  );
  const porPropuesta = new Map<number, any[]>();
  for (const e of eventos) {
    if (!porPropuesta.has(e.id_propuesta)) porPropuesta.set(e.id_propuesta, []);
    porPropuesta.get(e.id_propuesta)!.push(e);
  }

  const estilos = Object.entries(ESTADOS)
    .map(
      ([valor, { color }]) =>
        `<Style id="estado-${valor}"><IconStyle><color>${colorKml(color)}</color><scale>1.1</scale>` +
        `<Icon><href>http://maps.google.com/mapfiles/kml/paddle/wht-blank.png</href></Icon>` +
        `<hotSpot x="32" y="1" xunits="pixels" yunits="pixels"/></IconStyle></Style>`
    )
    .join("") +
    `<Style id="enlace"><LineStyle><color>${colorKml(COLOR_ENLACE)}</color><width>2.5</width></LineStyle></Style>`;

  const placemark = (p: any) =>
    `<Placemark><name>${esc(`${p.clave} · ${p.nombre}`)}</name>` +
    `<description><![CDATA[${descripcionHtml(p, porPropuesta.get(p.id_propuesta) ?? []).replace(/]]>/g, "]]&gt;")}]]></description>` +
    `<styleUrl>#estado-${ESTADOS[p.estado] ? p.estado : "en_analisis"}</styleUrl>` +
    datosExtendidos(p) +
    `<Point><coordinates>${p.longitud},${p.latitud},0</coordinates></Point></Placemark>`;

  // Una carpeta por estado (para prender/apagar en Google Earth) y otra con los enlaces.
  const ordenadas = [...propuestas].sort((a, b) => String(a.clave).localeCompare(String(b.clave), "es", { numeric: true }));
  const carpetas = Object.entries(ESTADOS)
    .map(([valor, { etiqueta }]) => {
      const lista = ordenadas.filter((p) => p.estado === valor);
      return lista.length ? `<Folder><name>${esc(`${etiqueta} (${lista.length})`)}</name>${lista.map(placemark).join("")}</Folder>` : "";
    })
    .join("");
  const otras = ordenadas.filter((p) => !ESTADOS[p.estado]);
  const carpetaOtras = otras.length ? `<Folder><name>Otros (${otras.length})</name>${otras.map(placemark).join("")}</Folder>` : "";

  const enlaces = ordenadas.filter((p) => p.conexion === "enlace" && p.enlace_sitio?.latitud != null);
  const carpetaEnlaces = enlaces.length
    ? `<Folder><name>Enlaces (${enlaces.length})</name>${enlaces
        .map(
          (p) =>
            `<Placemark><name>${esc(`${p.clave} → ${p.enlace_sitio.nombre ?? "sitio"}`)}</name><styleUrl>#enlace</styleUrl>` +
            `<LineString><tessellate>1</tessellate><coordinates>${p.longitud},${p.latitud},0 ${p.enlace_sitio.longitud},${p.enlace_sitio.latitud},0</coordinates></LineString></Placemark>`
        )
        .join("")}</Folder>`
    : "";

  const hoy = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Mexico_City" });
  const kml =
    `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document>` +
    `<name>${esc(`Propuestas de PMI ${hoy}`)}</name>` +
    `<description>${esc(`${propuestas.length} propuestas exportadas el ${hoy}`)}</description>` +
    estilos + carpetas + carpetaOtras + carpetaEnlaces +
    `</Document></kml>`;

  const zip = new JSZip();
  zip.file("doc.kml", kml);
  const contenido = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  return { nombre: `propuestas-${hoy}.kmz`, contenido, total: propuestas.length };
}
