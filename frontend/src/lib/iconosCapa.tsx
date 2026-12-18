import { ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import L from "leaflet";
import {
  Antenna, Building2, Camera, Cctv, Circle, Cross, Flag, Hospital, House, Landmark, LucideProps, MapPin,
  RadioTower, School, Server, Shield, Siren, Star, TrafficCone, TriangleAlert, UtilityPole, Wifi, Zap,
} from "lucide-react";

/**
 * Íconos para los puntos de una capa. El `id` es lo que se guarda en la base
 * (capa.icono); "punto" es el circulito de siempre.
 */
export const ICONOS_CAPA: { id: string; etiqueta: string; Icono: ComponentType<LucideProps> }[] = [
  { id: "punto", etiqueta: "Punto", Icono: Circle },
  { id: "pin", etiqueta: "Pin", Icono: MapPin },
  { id: "camara", etiqueta: "Cámara", Icono: Cctv },
  { id: "foto", etiqueta: "Fotocámara", Icono: Camera },
  { id: "poste", etiqueta: "Poste", Icono: UtilityPole },
  { id: "torre", etiqueta: "Torre / radio", Icono: RadioTower },
  { id: "antena", etiqueta: "Antena", Icono: Antenna },
  { id: "wifi", etiqueta: "Wi-Fi", Icono: Wifi },
  { id: "servidor", etiqueta: "Site / servidor", Icono: Server },
  { id: "energia", etiqueta: "Energía", Icono: Zap },
  { id: "edificio", etiqueta: "Edificio", Icono: Building2 },
  { id: "gobierno", etiqueta: "Gobierno", Icono: Landmark },
  { id: "casa", etiqueta: "Casa", Icono: House },
  { id: "escuela", etiqueta: "Escuela", Icono: School },
  { id: "hospital", etiqueta: "Hospital", Icono: Hospital },
  { id: "salud", etiqueta: "Salud / cruz", Icono: Cross },
  { id: "policia", etiqueta: "Policía", Icono: Shield },
  { id: "sirena", etiqueta: "Emergencia", Icono: Siren },
  { id: "alerta", etiqueta: "Alerta", Icono: TriangleAlert },
  { id: "cono", etiqueta: "Vialidad", Icono: TrafficCone },
  { id: "bandera", etiqueta: "Bandera", Icono: Flag },
  { id: "estrella", etiqueta: "Estrella", Icono: Star },
];

export function infoIcono(id: string | null | undefined) {
  return ICONOS_CAPA.find((i) => i.id === id) ?? ICONOS_CAPA[0];
}

/** ¿Se pinta como circulito (rápido, en canvas) o como ícono? */
export const esPunto = (id: string | null | undefined) => !id || infoIcono(id).id === "punto";

// Un divIcon por combinación ícono+color: miles de puntos comparten el mismo.
const cache = new Map<string, L.DivIcon>();

/** Marcador redondo del color de la capa con el ícono en blanco. */
export function iconoLeaflet(id: string, color: string): L.DivIcon {
  const clave = `${id}|${color}`;
  let icono = cache.get(clave);
  if (!icono) {
    const { Icono } = infoIcono(id);
    const svg = renderToStaticMarkup(<Icono size={15} color="#fff" strokeWidth={2.3} />);
    icono = L.divIcon({
      className: "",
      html: `<span style="display:flex;width:26px;height:26px;align-items:center;justify-content:center;border-radius:9999px;background:${color};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35)">${svg}</span>`,
      iconSize: [26, 26],
      iconAnchor: [13, 13],
      popupAnchor: [0, -13],
    });
    cache.set(clave, icono);
  }
  return icono;
}
