import { ReactNode } from "react";
import { AlertTriangle, Check } from "lucide-react";
import { botonPeligro, botonPrimario, chipBoton, mensajeError } from "../lib/estilos";
import Modal from "./Modal";

interface Props {
  abierto: boolean;
  nombre: string;
  titulo?: string;
  pregunta?: string;
  advertencia?: string;
  textoConfirmar?: string;
  tono?: "peligro" | "neutro";
  procesando?: boolean;
  error?: string | null;
  children?: ReactNode;
  confirmarDeshabilitado?: boolean;
  onConfirmar: () => void;
  onCancelar: () => void;
}

/** Ninguna eliminación se ejecuta sin pasar por aquí. */
export default function DialogoConfirmar({
  abierto, nombre, titulo = "Confirmar eliminación", pregunta = "¿Desea eliminar:",
  advertencia = "Esta acción no se puede deshacer.", textoConfirmar = "Eliminar", tono = "peligro",
  procesando = false, error = null, children, confirmarDeshabilitado = false, onConfirmar, onCancelar,
}: Props) {
  const esPeligro = tono === "peligro";
  return (
    <Modal abierto={abierto} titulo={titulo} onCerrar={procesando ? () => {} : onCancelar}>
      <div className="flex gap-4">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${esPeligro ? "bg-danger/10 text-danger" : "bg-ok/10 text-ok"}`}>
          {esPeligro ? <AlertTriangle className="h-5 w-5" /> : <Check className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-relaxed">
            {pregunta} <span className="font-semibold break-words">{nombre}</span>
          </p>
          {advertencia && <p className="mt-1 text-[0.82rem] text-text-dim">{advertencia}</p>}
        </div>
      </div>
      {children && <div className="mt-4">{children}</div>}
      {error && <p role="alert" className={`mt-4 ${mensajeError}`}>{error}</p>}
      <div className="mt-6 flex justify-end gap-2.5">
        <button type="button" onClick={onCancelar} disabled={procesando} className={chipBoton}>Cancelar</button>
        <button type="button" onClick={onConfirmar} disabled={procesando || confirmarDeshabilitado} className={esPeligro ? botonPeligro : botonPrimario}>
          {procesando ? "Procesando…" : textoConfirmar}
        </button>
      </div>
    </Modal>
  );
}
