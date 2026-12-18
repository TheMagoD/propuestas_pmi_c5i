import { createContext, useContext } from "react";
import type { SitioEnlace } from "../types";

/**
 * "Escoger el sitio del enlace en el mapa". Solo lo ofrece la página del mapa:
 * fuera de ella `elegir` no existe y el selector muestra solo la lista.
 * Mientras `activo`, las ventanas (Modal) se ocultan sin cerrarse para que se
 * vea el mapa, y vuelven con lo que ya se había escrito.
 */
export interface ElegirSitio {
  elegir?: (idCapa: number | null, origen: { lat: number; lon: number }, actual: SitioEnlace | null) => Promise<SitioEnlace | null>;
  activo: boolean;
}

export const ElegirSitioContexto = createContext<ElegirSitio>({ activo: false });

export const useElegirSitio = () => useContext(ElegirSitioContexto);
