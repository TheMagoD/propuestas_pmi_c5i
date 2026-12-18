import { useState } from "react";
import { Trash2, X } from "lucide-react";
import api, { mensajeDeError } from "../../api/axios";
import DialogoConfirmar from "../../components/DialogoConfirmar";
import { iconoEliminar } from "../../lib/estilos";
import { fechaHora, metros } from "../../lib/formato";
import type { Trazo } from "../../types";

interface Props {
  trazo: Trazo;
  onCerrar: () => void;
  onEliminado: (id: number) => void;
}

/** Tarjeta flotante con los datos de un trazo guardado. */
export default function PanelTrazo({ trazo, onCerrar, onEliminado }: Props) {
  const [confirmar, setConfirmar] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function eliminar() {
    setProcesando(true);
    setError(null);
    try {
      await api.delete(`/trazos/${trazo.id_trazo}`);
      onEliminado(trazo.id_trazo);
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setProcesando(false);
    }
  }

  return (
    <div className="pointer-events-auto w-[320px] max-w-[calc(100vw-2rem)] rounded-[22px] vidrio p-4">
      <div className="flex items-start gap-3">
        <span className="mt-1.5 h-1 w-6 shrink-0 rounded" style={{ background: trazo.color }} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-bold">{trazo.nombre}</h3>
          <p className="text-[1.1rem] font-bold text-accent">{metros(trazo.longitud_m)}</p>
          <p className="text-[0.78rem] text-text-dim">{trazo.puntos} puntos · {fechaHora(trazo.creado_en)} · {trazo.creado_por}</p>
          {trazo.notas && <p className="mt-1.5 text-sm whitespace-pre-wrap">{trazo.notas}</p>}
        </div>
        <div className="flex shrink-0 flex-col gap-1">
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="rounded-lg p-1.5 text-text-dim hover:bg-bg-panel-alt hover:text-text"><X className="h-4 w-4" /></button>
          <button type="button" onClick={() => setConfirmar(true)} className={iconoEliminar} title="Eliminar trazo"><Trash2 className="h-4 w-4" /></button>
        </div>
      </div>
      <DialogoConfirmar abierto={confirmar} nombre={trazo.nombre} procesando={procesando} error={error} onConfirmar={eliminar} onCancelar={() => setConfirmar(false)} />
    </div>
  );
}
