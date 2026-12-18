import { MapPin, Trash2 } from "lucide-react";
import { ETIQUETA_HISTORIAL, infoEstado } from "../lib/estilos";
import { coordenada, fechaHora, metros } from "../lib/formato";
import type { HistorialPropuesta } from "../types";

interface Props {
  historial: HistorialPropuesta[];
  /** Si se pasa, las tarjetas de reubicación se pueden pulsar para ver dónde estaba la propuesta. */
  onVerPosicion?: (lat: number, lon: number, etiqueta: string, idHistorial: number) => void;
  onOcultarPosicion?: () => void;
  /** Evento cuya posición anterior se está mostrando en el mapa. */
  posicionVista?: number | null;
  /** Si se pasa, cada registro (menos "Creada") muestra un botón para eliminarlo. */
  onEliminar?: (h: HistorialPropuesta) => void;
}

/** Línea de tiempo del historial de una propuesta: una tarjeta por evento. */
export default function HistorialTimeline({ historial, onVerPosicion, onOcultarPosicion, posicionVista = null, onEliminar }: Props) {
  if (!historial.length) return <p className="text-sm text-text-dim">Sin movimientos registrados.</p>;
  return (
    <ol className="relative ml-2 border-l border-border pl-4">
      {historial.map((h) => {
        const reubicacion = Boolean(onVerPosicion) && h.tipo === "reubicacion" && h.latitud_anterior !== null && h.longitud_anterior !== null;
        const vista = reubicacion && posicionVista === h.id_historial;
        const contenido = (
          <>
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-[0.8rem] font-semibold">
                {ETIQUETA_HISTORIAL[h.tipo] ?? h.tipo}
                {h.tipo === "cambio_estado" && (
                  <span className="font-normal text-text-dim"> · {infoEstado(h.estado_anterior ?? "").etiqueta} → <span style={{ color: infoEstado(h.estado_nuevo ?? "").color }}>{infoEstado(h.estado_nuevo ?? "").etiqueta}</span></span>
                )}
              </p>
              {h.tipo === "reubicacion" && <span className="shrink-0 text-[0.78rem] font-bold">{metros(h.distancia_m)}</span>}
            </div>
            {h.tipo === "reubicacion" && (
              <>
                <p className="mt-0.5 text-[0.76rem]">
                  {h.cambio_municipio ? (
                    <span className="text-warning-strong">Cambió de municipio: <strong>{h.municipio_anterior ?? "—"}</strong> → <strong>{h.municipio_nuevo ?? "—"}</strong></span>
                  ) : (
                    <span className="text-text-dim">Dentro de {h.municipio_nuevo ?? "—"}</span>
                  )}
                </p>
                <p className="mt-0.5 font-mono text-[0.68rem] text-text-dim">
                  Antes: {coordenada(h.latitud_anterior, 5)}, {coordenada(h.longitud_anterior, 5)}
                </p>
              </>
            )}
            {h.tipo === "creacion" && (
              <p className="mt-0.5 text-[0.76rem] text-text-dim">
                En {h.municipio_nuevo ?? "fuera de Oaxaca"} · <span className="font-mono text-[0.68rem]">{coordenada(h.latitud_nueva, 5)}, {coordenada(h.longitud_nueva, 5)}</span>
              </p>
            )}
            {h.nota && <p className="mt-1 text-[0.8rem] whitespace-pre-wrap">{h.nota}</p>}
            <div className="mt-1 flex items-center justify-between gap-2 text-[0.7rem] text-text-dim">
              <span>{fechaHora(h.fecha)} · {h.usuario}</span>
              {reubicacion && (
                <span className={`inline-flex items-center gap-0.5 font-semibold ${vista ? "text-guinda" : "text-guinda/70"}`}>
                  <MapPin className="h-3 w-3" /> {vista ? "Mostrando" : "Ver dónde estaba"}
                </span>
              )}
            </div>
          </>
        );
        const claseTarjeta = `block w-full rounded-xl border px-3 py-2 text-left transition-all duration-200 hover:-translate-y-px hover:shadow-[0_8px_20px_-8px_rgba(105,28,50,0.4)] ${
          vista ? "border-guinda/50 bg-guinda/[0.07] shadow-[0_6px_16px_-8px_rgba(105,28,50,0.45)]" : "border-border bg-bg-panel"
        }`;
        return (
          <li key={h.id_historial} className="group relative mb-2.5">
            <span className={`absolute top-3 -left-[1.3rem] h-2.5 w-2.5 rounded-full border-2 border-white ${puntoHistorial(h)}`} />
            {/* Fuera de la tarjeta (que puede ser un botón): un botón no va dentro de otro. */}
            {onEliminar && h.tipo !== "creacion" && (
              <button
                type="button"
                onClick={() => onEliminar(h)}
                title="Eliminar este registro del historial"
                aria-label="Eliminar este registro del historial"
                className="absolute -top-1.5 -right-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-bg-panel text-text-dim opacity-0 shadow-sm transition-opacity group-hover:opacity-100 hover:border-danger/40 hover:bg-danger/10 hover:text-danger focus-visible:opacity-100"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            )}
            {reubicacion ? (
              <button
                type="button"
                aria-pressed={vista}
                title={vista ? "Ocultar la posición anterior" : "Ver en el mapa dónde estaba antes de moverla"}
                onClick={() =>
                  vista ? onOcultarPosicion?.() : onVerPosicion?.(h.latitud_anterior!, h.longitud_anterior!, `Estaba aquí · ${fechaHora(h.fecha)}`, h.id_historial)
                }
                className={`${claseTarjeta} cursor-pointer`}
              >
                {contenido}
              </button>
            ) : (
              <div className={claseTarjeta}>{contenido}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function puntoHistorial(h: HistorialPropuesta) {
  if (h.tipo === "reubicacion") return h.cambio_municipio ? "bg-warning" : "bg-info";
  if (h.tipo === "cambio_estado") return "bg-accent";
  if (h.tipo === "eliminacion") return "bg-danger";
  if (h.tipo === "creacion") return "bg-ok";
  return "bg-text-dim";
}
