import { useEffect, useState } from "react";
import api, { mensajeDeError } from "../api/axios";
import { ETIQUETA_HISTORIAL } from "../lib/estilos";
import { fechaHora } from "../lib/formato";
import type { HistorialPropuesta, Propuesta } from "../types";
import DialogoConfirmar from "./DialogoConfirmar";

/** Confirmación para borrar un registro del historial de una propuesta. */
export default function ConfirmarEliminarEvento({ propuesta, evento, onCancelar, onEliminado }: {
  propuesta: Propuesta;
  evento: HistorialPropuesta | null;
  onCancelar: () => void;
  /** Recibe la propuesta actualizada (p. ej. su contador de reubicaciones). */
  onEliminado: (p: Propuesta) => void;
}) {
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setError(null), [evento]);

  async function eliminar() {
    if (!evento) return;
    setProcesando(true);
    setError(null);
    try {
      const { data } = await api.delete(`/propuestas/${propuesta.id_propuesta}/historial/${evento.id_historial}`);
      onEliminado(data.data);
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setProcesando(false);
    }
  }

  // Qué NO cambia al borrar, según el tipo de registro.
  const aviso =
    evento?.tipo === "cambio_estado"
      ? "Solo se borra el registro: la propuesta se queda en su estado actual."
      : evento?.tipo === "reubicacion"
        ? "Solo se borra el registro: la propuesta se queda donde está (se descuenta de sus reubicaciones)."
        : "Se borra del historial y del Excel.";

  return (
    <DialogoConfirmar
      abierto={evento !== null}
      titulo="Eliminar del historial"
      pregunta="¿Eliminar este registro del historial?"
      nombre={evento ? `${ETIQUETA_HISTORIAL[evento.tipo] ?? evento.tipo} · ${fechaHora(evento.fecha)}` : ""}
      advertencia={`${aviso} No se puede deshacer.`}
      procesando={procesando}
      error={error}
      onConfirmar={eliminar}
      onCancelar={onCancelar}
    >
      {evento?.nota && <p className="rounded-lg bg-bg-panel-alt px-3 py-2 text-[0.8rem] whitespace-pre-wrap text-text-dim">{evento.nota}</p>}
    </DialogoConfirmar>
  );
}
