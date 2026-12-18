import { ApiError } from "../../utils/ApiError";

/**
 * Lee el "mapa de incidentes" que se entrega como un .html hecho con folium
 * (Python + Leaflet). El archivo trae todo dentro del JavaScript:
 *
 *   - `var CFG = {...}`: las secciones del panel (Incidentes 066, Denuncias
 *     089…), con sus categorías, color, total y si inician prendidas. Cada
 *     categoría apunta a un `feature_group_…`.
 *   - `L.circleMarker([lat, lon], {estilo}).addTo(feature_group_…)`: un punto.
 *   - `html_… = $(\`<div>…</div>\`)`, `popup_….setContent(html_…)` y
 *     `circle_marker_….bindPopup(popup_…)`: el detalle de cada punto.
 *   - `L.heatLayer([...], {radius, blur…}).addTo(feature_group_…)`: el calor
 *     de una sección.
 *
 * No se ejecuta nada del archivo: solo se lee con expresiones regulares.
 *
 * Para que pese poco, cada punto se guarda como arreglo:
 *   [lat, lon, índice del título, color propio o null, campo 0, campo 1, …]
 * con los nombres de campo (Fecha, Hora, Municipio…) una sola vez en `campos`.
 */

export type Punto = [number, number, number, string | null, ...(string | null)[]];

export interface CategoriaIncidentes {
  texto: string;
  tipo: string; // "punto" (066) | "denuncia" (089)
  color: string; // relleno (y muestra en el panel)
  borde: string;
  radio: number;
  opacidad: number;
  grosor: number;
  on: boolean;
  /** Si sus puntos entran al mapa de calor (las "sin ubicación precisa", no). */
  enCalor: boolean;
  puntos: Punto[];
}

export interface SeccionIncidentes {
  titulo: string;
  total: number;
  calor: { on: boolean; radio: number; desenfoque: number; opacidadMin: number; maxZoom: number } | null;
  categorias: CategoriaIncidentes[];
}

export interface DatosIncidentes {
  titulo: string;
  periodo: string;
  nota: string;
  campos: string[];
  titulos: string[];
  secciones: SeccionIncidentes[];
}

interface ItemCfg {
  capa: string;
  texto: string;
  tipo: string;
  color?: string;
  n?: number;
  on?: boolean;
}

const MENSAJE_FORMATO =
  "El archivo no tiene el formato esperado: debe ser el mapa de incidentes en .html (hecho con folium), con su panel de capas.";

export function leerMapaIncidentes(html: string): DatosIncidentes {
  const cfgTexto = /var CFG = (\{.*?\});\s*$/m.exec(html)?.[1];
  if (!cfgTexto) throw new ApiError(400, MENSAJE_FORMATO);
  let cfg: { secciones: { titulo: string; total: number | null; items: ItemCfg[] }[] };
  try {
    cfg = JSON.parse(cfgTexto);
  } catch {
    throw new ApiError(400, MENSAJE_FORMATO);
  }
  if (!Array.isArray(cfg.secciones)) throw new ApiError(400, MENSAJE_FORMATO);

  const titulo = textoPlano(/<h1>(.*?)<\/h1>/.exec(html)?.[1] ?? "Mapa de incidentes");
  const periodo = textoPlano(/<\/h1>\s*<p>(.*?)<\/p>/.exec(html)?.[1] ?? "");
  const nota = textoPlano(/<div id="panel">[\s\S]*?<footer>([\s\S]*?)<\/footer>/.exec(html)?.[1] ?? "");

  // ---- Detalle de cada punto: html → popup → marcador ----
  const htmlPorNombre = new Map<string, string>();
  for (const m of html.matchAll(/var (html_\w+) = \$\(`([\s\S]*?)`\)\[0\];/g)) htmlPorNombre.set(m[1], m[2]);
  const htmlDePopup = new Map<string, string>();
  for (const m of html.matchAll(/(popup_\w+)\.setContent\((html_\w+)\);/g)) {
    const h = htmlPorNombre.get(m[2]);
    if (h !== undefined) htmlDePopup.set(m[1], h);
  }
  const popupDeMarcador = new Map<string, string>();
  for (const m of html.matchAll(/(circle_marker_\w+)\.bindPopup\((popup_\w+)\)/g)) {
    const h = htmlDePopup.get(m[2]);
    if (h !== undefined) popupDeMarcador.set(m[1], h);
  }

  const campos: string[] = [];
  const titulos: string[] = [];
  const indiceTitulo = new Map<string, number>();

  // ---- Marcadores, agrupados por feature_group ----
  interface Marcador { lat: number; lon: number; estilo: Record<string, unknown>; titulo: string; valores: Map<string, string> }
  const porGrupo = new Map<string, Marcador[]>();
  const reMarcador =
    /var (circle_marker_\w+) = L\.circleMarker\(\s*\[(-?[\d.]+),\s*(-?[\d.]+)\],\s*(\{[^}]*\})\s*\)\.addTo\((feature_group_\w+)\);/g;
  for (const m of html.matchAll(reMarcador)) {
    const lat = Number(m[2]);
    const lon = Number(m[3]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    let estilo: Record<string, unknown> = {};
    try {
      estilo = JSON.parse(m[4]);
    } catch {
      /* estilo por omisión */
    }
    const detalle = leerPopup(popupDeMarcador.get(m[1]) ?? "");
    for (const k of detalle.valores.keys()) if (!campos.includes(k)) campos.push(k);
    const lista = porGrupo.get(m[5]) ?? [];
    lista.push({ lat, lon, estilo, titulo: detalle.titulo, valores: detalle.valores });
    porGrupo.set(m[5], lista);
  }

  // ---- Calor: feature_group → puntos y opciones ----
  const calorPorGrupo = new Map<string, { puntos: Set<string>; opciones: Record<string, number> }>();
  const reCalor = /var (heat_map_\w+) = L\.heatLayer\(\s*(\[\[[\s\S]*?\]\]|\[\]),\s*(\{[^}]*\})\s*\);/g;
  const calores = new Map<string, { puntos: Set<string>; opciones: Record<string, number> }>();
  for (const m of html.matchAll(reCalor)) {
    let coords: number[][] = [];
    let opciones: Record<string, number> = {};
    try {
      coords = JSON.parse(m[2]);
      opciones = JSON.parse(m[3].replace(/,\s*\}$/, "}"));
    } catch {
      continue;
    }
    calores.set(m[1], { puntos: new Set(coords.map((c) => clavePunto(c[0], c[1]))), opciones });
  }
  for (const m of html.matchAll(/(heat_map_\w+)\.addTo\((feature_group_\w+)\);/g)) {
    const c = calores.get(m[1]);
    if (c) calorPorGrupo.set(m[2], c);
  }

  // ---- Armar las secciones según el panel del archivo ----
  const secciones: SeccionIncidentes[] = [];
  for (const sec of cfg.secciones) {
    const items = Array.isArray(sec.items) ? sec.items : [];
    const itemCalor = items.find((it) => it.tipo === "calor");
    const calor = itemCalor ? calorPorGrupo.get(itemCalor.capa) : undefined;

    const categorias: CategoriaIncidentes[] = [];
    for (const it of items) {
      if (it.tipo === "calor") continue;
      const marcadores = porGrupo.get(it.capa) ?? [];
      const e = marcadores[0]?.estilo ?? {};
      // El color del panel manda; si un punto trae otro relleno (p. ej. las
      // denuncias sin ubicación precisa, coloreadas por tipo), se guarda en el punto.
      const colorCategoria = color(it.color, color(e.fillColor, "#dc2626"));
      const puntos: Punto[] = marcadores.map((mk) => {
        let t = indiceTitulo.get(mk.titulo);
        if (t === undefined) {
          t = titulos.length;
          titulos.push(mk.titulo);
          indiceTitulo.set(mk.titulo, t);
        }
        const relleno = color(mk.estilo.fillColor, colorCategoria);
        return [
          redondear(mk.lat), redondear(mk.lon), t,
          relleno.toLowerCase() === colorCategoria.toLowerCase() ? null : relleno,
          ...campos.map((k) => mk.valores.get(k) ?? null),
        ];
      });
      // Entra al calor si la mayoría de sus puntos están en el calor de la sección.
      const enCalor =
        !!calor && puntos.length > 0 &&
        marcadores.filter((mk) => calor.puntos.has(clavePunto(mk.lat, mk.lon))).length / marcadores.length > 0.5;
      categorias.push({
        texto: String(it.texto ?? "Sin nombre"),
        tipo: String(it.tipo ?? "punto"),
        color: colorCategoria,
        borde: color(e.color, colorCategoria),
        radio: numero(e.radius, 4),
        opacidad: numero(e.fillOpacity, 0.8),
        grosor: numero(e.weight, 1),
        on: it.on !== false,
        enCalor,
        puntos,
      });
    }

    secciones.push({
      titulo: String(sec.titulo ?? "Incidentes"),
      total: typeof sec.total === "number" ? sec.total : categorias.reduce((s, c) => s + c.puntos.length, 0),
      calor: calor
        ? {
            on: itemCalor?.on !== false,
            radio: numero(calor.opciones.radius, 15),
            desenfoque: numero(calor.opciones.blur, 12),
            opacidadMin: numero(calor.opciones.minOpacity, 0.3),
            maxZoom: numero(calor.opciones.maxZoom, 18),
          }
        : null,
      categorias,
    });
  }

  const total = secciones.reduce((s, x) => s + x.categorias.reduce((t, c) => t + c.puntos.length, 0), 0);
  if (!total) throw new ApiError(400, "El archivo no trae puntos de incidentes.");

  return { titulo, periodo, nota, campos, titulos, secciones };
}

/** `<b>Título</b><br><span …>Campo:</span> valor<br>…` */
function leerPopup(h: string): { titulo: string; valores: Map<string, string> } {
  const titulo = textoPlano(/<b>([\s\S]*?)<\/b>/.exec(h)?.[1] ?? "");
  const valores = new Map<string, string>();
  for (const m of h.matchAll(/<span[^>]*>([^<]*?):\s*<\/span>\s*([\s\S]*?)(?=<br\s*\/?>|<\/div>|$)/g)) {
    const k = textoPlano(m[1]);
    const v = textoPlano(m[2]);
    if (k) valores.set(k, v);
  }
  return { titulo, valores };
}

function textoPlano(s: string): string {
  return s
    .replace(/<[^>]*>/g, "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, " ")
    .replace(/&ndash;/g, "–")
    .replace(/&mdash;/g, "—")
    .replace(/&minus;/g, "−")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

const clavePunto = (lat: number, lon: number) => `${lat.toFixed(6)},${lon.toFixed(6)}`;
const redondear = (x: number) => Math.round(x * 1e6) / 1e6; // ~10 cm
const numero = (v: unknown, porDefecto: number) => (typeof v === "number" && Number.isFinite(v) ? v : porDefecto);
const color = (v: unknown, porDefecto: string) => (typeof v === "string" && /^#[0-9a-fA-F]{3,8}$/.test(v) ? v : porDefecto);
