// Clases compartidas (mismo lenguaje visual que monitoreoc5). Si un módulo
// necesita otra variante, se agrega aquí, no suelta en la página.

export const inputClase =
  "rounded-lg border border-border bg-bg-panel px-3 py-2 text-sm text-text outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent/15 disabled:cursor-not-allowed disabled:bg-bg-panel-alt disabled:text-text-dim";

export const botonPrimario =
  "rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-accent-strong disabled:cursor-not-allowed disabled:opacity-60";
export const botonPrimarioIcono = `inline-flex items-center justify-center gap-1.5 ${botonPrimario}`;

export const botonPeligro =
  "rounded-lg bg-danger px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-danger-strong disabled:cursor-not-allowed disabled:opacity-60";

export const botonSecundario =
  "inline-flex items-center gap-1.5 rounded-lg border border-border bg-bg-panel px-3 py-1.5 text-sm text-text transition-colors hover:bg-bg-panel-alt disabled:cursor-not-allowed disabled:opacity-50";

export const botonExcel =
  "inline-flex items-center gap-1.5 rounded-lg bg-excel px-3 py-1.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-excel-strong disabled:cursor-not-allowed disabled:opacity-50";

export const chipBoton =
  "rounded-lg border border-border bg-bg-panel px-3 py-1.5 text-[0.82rem] text-text-dim transition-colors hover:border-accent hover:text-accent";
export const chipBotonActivo =
  "rounded-lg border border-accent bg-accent px-3 py-1.5 text-[0.82rem] font-semibold text-white";

export const mensajeError =
  "rounded-lg border border-danger/25 bg-danger/8 px-3 py-2 text-sm text-danger-strong";
export const mensajeAviso =
  "rounded-lg border border-warning/30 bg-warning/8 px-3 py-2 text-sm text-warning-strong";
export const mensajeExito =
  "rounded-lg border border-ok/30 bg-ok/8 px-3 py-2 text-sm text-ok";

export const tarjeta =
  "rounded-xl border border-border bg-bg-panel p-5 shadow-[0_1px_3px_rgba(16,24,40,0.06)]";
export const tarjetaPlana =
  "rounded-xl border border-border bg-bg-panel shadow-[0_1px_3px_rgba(16,24,40,0.06)]";

export const tituloPagina = "text-[1.35rem] font-bold tracking-tight text-text";
export const subtitulo = "text-[0.82rem] text-text-dim";
export const etiquetaCampo = "mb-1.5 block text-[0.82rem] text-text-dim";

export const thClase =
  "border-b border-border bg-bg-panel-alt px-3 py-2.5 text-left text-[0.78rem] font-semibold text-text-dim";
export const tdClase = "border-b border-border px-3 py-3 text-sm";

export const rejillaFormulario =
  "grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] items-end gap-3";
export const pieModal = "mt-6 flex justify-end gap-2.5 border-t border-border pt-4";

export const iconoEditar =
  "rounded-md p-1.5 text-text-dim transition-colors hover:bg-bg-panel-alt hover:text-accent";
export const iconoEliminar =
  "rounded-md p-1.5 text-danger/70 transition-colors hover:bg-danger/10 hover:text-danger";

const badgeBase =
  "inline-flex items-center justify-center whitespace-nowrap rounded-full px-2.5 py-1 text-center text-xs font-semibold";
export const badgeOk = `${badgeBase} bg-ok/10 text-ok`;
export const badgeInfo = `${badgeBase} bg-info/10 text-info`;
export const badgeAdvertencia = `${badgeBase} bg-warning/10 text-warning`;
export const badgePeligro = `${badgeBase} bg-danger/10 text-danger`;
export const badgeNeutro = `${badgeBase} bg-text-dim/10 text-text-dim`;
export const badgeAcento = `${badgeBase} bg-accent/10 text-accent`;

export const tarjetaKpi =
  "flex items-center justify-between rounded-xl border border-border border-l-4 bg-bg-panel px-5 py-4 shadow-[0_1px_3px_rgba(16,24,40,0.06)]";

/* ---------- Estados de propuesta ---------- */
export const ESTADOS_PROPUESTA = [
  { valor: "en_analisis", etiqueta: "En análisis", badge: badgeInfo, color: "#2563eb" },
  { valor: "viable", etiqueta: "Viable", badge: badgeOk, color: "#16a34a" },
  { valor: "no_viable", etiqueta: "No viable", badge: badgePeligro, color: "#dc2626" },
  { valor: "aprobada", etiqueta: "Aprobada", badge: badgeAcento, color: "#7c3aed" },
] as const;
export type EstadoPropuesta = (typeof ESTADOS_PROPUESTA)[number]["valor"];

/**
 * "Descartada" ya no existe (lo que se descarta se elimina), pero el historial
 * viejo puede traer "→ Descartada": solo para mostrarlo tal cual pasó.
 */
const ESTADO_DESCARTADA = { valor: "descartada", etiqueta: "Descartada", badge: badgeNeutro, color: "#737373" } as const;

export function infoEstado(estado: string) {
  if (estado === "descartada") return ESTADO_DESCARTADA;
  return ESTADOS_PROPUESTA.find((e) => e.valor === estado) ?? ESTADOS_PROPUESTA[0];
}

export const ETIQUETA_HISTORIAL: Record<string, string> = {
  creacion: "Creada",
  reubicacion: "Reubicada",
  nota: "Nota",
  cambio_estado: "Cambio de estado",
  edicion: "Editada",
  eliminacion: "Eliminada",
};

/** Prende o apaga un estado en un filtro de varios estados (lista vacía = todas). */
export function alternarEstado(lista: string[], valor: string): string[] {
  return lista.includes(valor) ? lista.filter((v) => v !== valor) : [...lista, valor];
}
