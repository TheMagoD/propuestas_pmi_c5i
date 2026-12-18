import { ICONOS_CAPA } from "../lib/iconosCapa";

/** Rejilla para escoger el ícono de los puntos de una capa, ya en el color de la capa. */
export default function SelectorIcono({ valor, onCambio, color }: { valor: string; onCambio: (id: string) => void; color: string }) {
  return (
    <div role="radiogroup" aria-label="Ícono de los puntos" className="grid grid-cols-[repeat(auto-fill,minmax(68px,1fr))] gap-1.5">
      {ICONOS_CAPA.map(({ id, etiqueta, Icono }) => {
        const activo = valor === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={activo}
            onClick={() => onCambio(id)}
            title={etiqueta}
            className={`flex flex-col items-center gap-1 rounded-lg border px-1 py-2 text-[0.68rem] leading-tight transition-colors ${
              activo ? "border-guinda/60 bg-guinda/5 font-semibold text-guinda-strong" : "border-border text-text-dim hover:border-guinda/30 hover:text-text"
            }`}
          >
            {id === "punto" ? (
              <span className="flex h-[26px] w-[26px] items-center justify-center">
                <span className="h-3 w-3 rounded-full border border-white shadow" style={{ background: color }} />
              </span>
            ) : (
              <span className="flex h-[26px] w-[26px] items-center justify-center rounded-full border-2 border-white shadow" style={{ background: color }}>
                <Icono size={14} color="#fff" strokeWidth={2.3} />
              </span>
            )}
            <span className="w-full truncate text-center">{etiqueta}</span>
          </button>
        );
      })}
    </div>
  );
}
