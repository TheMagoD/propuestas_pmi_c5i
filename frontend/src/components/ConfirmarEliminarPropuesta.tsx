import { useEffect, useState } from "react";
import api, { mensajeDeError } from "../api/axios";
import type { Propuesta } from "../types";
import { etiquetaCampo, inputClase } from "../lib/estilos";
import DialogoConfirmar from "./DialogoConfirmar";

/**
 * Confirmación para eliminar una propuesta (baja lógica: desaparece del mapa
 * y de la lista, su historial se conserva). Lo usan el panel del mapa y la
 * lista de propuestas.
 */
export default function ConfirmarEliminarPropuesta({
  propuesta, onCancelar, onEliminada,
}: { propuesta: Propuesta | null; onCancelar: () => void; onEliminada: (id: number) => void }) {
  const [motivo, setMotivo] = useState("");
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMotivo("");
    setError(null);
  }, [propuesta?.id_propuesta]);

  async function eliminar() {
    if (!propuesta) return;
    setProcesando(true);
    setError(null);
    try {
      await api.delete(`/propuestas/${propuesta.id_propuesta}`, { data: { nota: motivo.trim() || null } });
      onEliminada(propuesta.id_propuesta);
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setProcesando(false);
    }
  }

  return (
    <DialogoConfirmar
      abierto={propuesta !== null}
      nombre={propuesta ? `${propuesta.clave} · ${propuesta.nombre}` : ""}
      advertencia="La propuesta desaparece del mapa y de la lista; su historial se conserva."
      procesando={procesando}
      error={error}
      onConfirmar={eliminar}
      onCancelar={onCancelar}
    >
      <label className={etiquetaCampo}>Motivo (opcional)</label>
      <input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={1000} className={`${inputClase} w-full`} />
    </DialogoConfirmar>
  );
}
