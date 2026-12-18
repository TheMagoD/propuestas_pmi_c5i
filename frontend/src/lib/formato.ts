/** "2026-11-12T13:05:59" → "12/11/2026 13:05" */
export function fechaHora(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [f, h] = iso.split("T");
  const [a, m, d] = f.split("-");
  return `${d}/${m}/${a}${h ? " " + h.slice(0, 5) : ""}`;
}

/** 1931.4 → "1.93 km"; 320 → "320 m" */
export function metros(m: number | null | undefined): string {
  if (m === null || m === undefined || !Number.isFinite(m)) return "—";
  if (m >= 1000) return `${(m / 1000).toLocaleString("es-MX", { maximumFractionDigits: 2 })} km`;
  return `${Math.round(m).toLocaleString("es-MX")} m`;
}

export function coordenada(n: number | null | undefined, decimales = 6): string {
  if (n === null || n === undefined) return "—";
  return Number(n).toFixed(decimales);
}

export function enlaceGoogleMaps(lat: number, lon: number) {
  return `https://www.google.com/maps?q=${lat},${lon}`;
}
