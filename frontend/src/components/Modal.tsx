import { ReactNode, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useElegirSitio } from "./ElegirSitioContexto";

interface ModalProps {
  abierto: boolean;
  titulo: string;
  descripcion?: string;
  onCerrar: () => void;
  tamano?: "normal" | "ancho";
  bloqueado?: boolean;
  children: ReactNode;
}

const ANCHOS = { normal: "max-w-md", ancho: "max-w-3xl" };
const pilaModales: symbol[] = [];
let modalesConBloqueo = 0;
let overflowOriginal = "";

const SELECTOR_FOCOABLES =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Modal base (portal a body, fondo oscurecido, Esc, foco atrapado). Es el
 * mismo de monitoreoc5: TODA edición va en una ventana flotante.
 */
export default function Modal({ abierto, titulo, descripcion, onCerrar, tamano = "normal", bloqueado = false, children }: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const idModal = useRef(Symbol("modal"));
  // Escogiendo un sitio en el mapa: la ventana se oculta pero sigue abierta (no pierde lo escrito).
  const oculto = useElegirSitio().activo;

  useEffect(() => {
    if (!abierto) return;
    const id = idModal.current;
    pilaModales.push(id);
    return () => {
      const i = pilaModales.lastIndexOf(id);
      if (i !== -1) pilaModales.splice(i, 1);
    };
  }, [abierto]);

  useEffect(() => {
    if (!abierto) return;
    const previo = document.activeElement as HTMLElement | null;
    if (modalesConBloqueo === 0) {
      overflowOriginal = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    modalesConBloqueo++;
    panelRef.current?.focus();
    return () => {
      modalesConBloqueo = Math.max(0, modalesConBloqueo - 1);
      if (modalesConBloqueo === 0) document.body.style.overflow = overflowOriginal;
      previo?.focus();
    };
  }, [abierto]);

  useEffect(() => {
    if (!abierto || oculto) return;
    function onKey(e: KeyboardEvent) {
      if (pilaModales[pilaModales.length - 1] !== idModal.current) return;
      if (bloqueado) {
        if (e.key === "Tab") e.preventDefault();
        return;
      }
      if (e.key === "Escape") return onCerrar();
      if (e.key === "Tab" && panelRef.current) {
        const f = panelRef.current.querySelectorAll<HTMLElement>(SELECTOR_FOCOABLES);
        if (!f.length) return;
        const primero = f[0], ultimo = f[f.length - 1];
        if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
        else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [abierto, bloqueado, onCerrar, oculto]);

  if (!abierto) return null;

  return createPortal(
    <div className={`fixed inset-0 z-[2000] flex items-start justify-center p-4 py-6 sm:items-center ${oculto ? "hidden" : ""}`}>
      <div className="fixed inset-0 bg-black/45 backdrop-blur-[1px]" onClick={bloqueado ? undefined : onCerrar} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        className={`relative z-10 flex max-h-[90vh] w-full flex-col rounded-xl border border-border bg-bg-panel shadow-xl outline-none ${ANCHOS[tamano]}`}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-border px-6 py-5">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-text">{titulo}</h2>
            {descripcion && <p className="mt-0.5 font-mono text-xs break-words text-text-dim">{descripcion}</p>}
          </div>
          <button
            type="button"
            onClick={onCerrar}
            disabled={bloqueado}
            aria-label="Cerrar"
            className="shrink-0 rounded-lg p-1.5 text-text-dim transition-colors hover:bg-bg-panel-alt hover:text-text disabled:cursor-not-allowed disabled:opacity-40"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>,
    document.body
  );
}
