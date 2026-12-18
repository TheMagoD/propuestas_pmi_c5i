import { ComponentType, SVGProps } from "react";
import { Cctv, ClipboardList, FileUp, Layers, Map, Users } from "lucide-react";

type Icono = ComponentType<SVGProps<SVGSVGElement>>;

export interface ItemMenu {
  etiqueta: string;
  icono: Icono;
  ruta: string;
}

export const ITEMS_MENU: ItemMenu[] = [
  { etiqueta: "Mapa", icono: Map, ruta: "/mapa" },
  { etiqueta: "Propuestas", icono: ClipboardList, ruta: "/propuestas" },
  { etiqueta: "PMI", icono: Cctv, ruta: "/pmi" },
  { etiqueta: "Capas", icono: Layers, ruta: "/capas" },
  { etiqueta: "Importar PMI", icono: FileUp, ruta: "/importar-pmi" },
  { etiqueta: "Usuarios", icono: Users, ruta: "/usuarios" },
];
