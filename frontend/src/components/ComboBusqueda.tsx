import { KeyboardEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, X } from "lucide-react";

export interface OpcionCombo {
  valor: string;
  etiqueta: string;
  /** Texto a la derecha (por ejemplo, cuántas cámaras tiene). */
  detalle?: string;
}

interface Props {
  opciones: OpcionCombo[];
  valor: string | null;
  onCambio: (valor: string | null) => void;
  /** Lo que se ve cuando no hay nada elegido ("Todos los municipios"). */
  textoTodos: string;
  placeholder?: string;
  /** Clases del campo de texto, para que combine con donde se use. */
  claseCampo: string;
  id?: string;
}

/** Sin acentos ni mayúsculas: "oaxaca" encuentra "Oaxaca de Juárez" y "juarez" también. */
const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Selector con búsqueda: se escribe y la lista se va filtrando. Flechas para
 * moverse, Enter para elegir, Esc para cerrar. La lista se dibuja en un
 * portal para que no la recorte el scroll del panel donde esté.
 */
export default function ComboBusqueda({ opciones, valor, onCambio, textoTodos, placeholder = "Escribe para buscar…", claseCampo, id }: Props) {
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState("");
  const [resaltado, setResaltado] = useState(0);
  const [posicion, setPosicion] = useState<{ top: number; left: number; width: number; arriba: boolean } | null>(null);
  const campoRef = useRef<HTMLInputElement>(null);
  const listaRef = useRef<HTMLUListElement>(null);

  const elegida = opciones.find((o) => o.valor === valor) ?? null;

  const filtradas = useMemo(() => {
    const q = normalizar(texto.trim());
    const lista = q ? opciones.filter((o) => normalizar(o.etiqueta).includes(q)) : opciones;
    // Primero los que empiezan con lo escrito.
    return q ? [...lista].sort((a, b) => Number(!normalizar(a.etiqueta).startsWith(q)) - Number(!normalizar(b.etiqueta).startsWith(q))) : lista;
  }, [opciones, texto]);

  // "Todos" va siempre primero mientras no se haya escrito nada.
  const conTodos = texto.trim() ? filtradas : [{ valor: "", etiqueta: textoTodos } as OpcionCombo, ...filtradas];

  useEffect(() => setResaltado(0), [texto, abierto]);

  // La lista sigue al campo aunque el panel haga scroll o cambie el tamaño de la ventana.
  useLayoutEffect(() => {
    if (!abierto) return;
    function medir() {
      const r = campoRef.current?.getBoundingClientRect();
      if (!r) return;
      const arriba = window.innerHeight - r.bottom < 260 && r.top > 260;
      setPosicion({ top: arriba ? r.top - 4 : r.bottom + 4, left: r.left, width: r.width, arriba });
    }
    medir();
    window.addEventListener("resize", medir);
    window.addEventListener("scroll", medir, true);
    return () => {
      window.removeEventListener("resize", medir);
      window.removeEventListener("scroll", medir, true);
    };
  }, [abierto]);

  // Mantener visible la opción resaltada al moverse con flechas.
  useEffect(() => {
    listaRef.current?.querySelector<HTMLElement>(`[data-i="${resaltado}"]`)?.scrollIntoView({ block: "nearest" });
  }, [resaltado]);

  function elegir(o: OpcionCombo) {
    onCambio(o.valor || null);
    setAbierto(false);
    setTexto("");
    campoRef.current?.blur();
  }

  function alTeclear(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!abierto) setAbierto(true);
      else setResaltado((i) => Math.min(i + 1, conTodos.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setResaltado((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      if (abierto && conTodos[resaltado]) {
        e.preventDefault();
        elegir(conTodos[resaltado]);
      }
    } else if (e.key === "Escape") {
      setAbierto(false);
      setTexto("");
    }
  }

  return (
    <div className="relative">
      <input
        ref={campoRef}
        id={id}
        role="combobox"
        aria-expanded={abierto}
        aria-autocomplete="list"
        autoComplete="off"
        // Cerrado muestra lo elegido; al enfocarlo se limpia para escribir.
        value={abierto ? texto : elegida?.etiqueta ?? ""}
        placeholder={abierto ? placeholder : textoTodos}
        onFocus={() => setAbierto(true)}
        onClick={() => setAbierto(true)}
        onChange={(e) => { setTexto(e.target.value); setAbierto(true); }}
        onBlur={() => setTimeout(() => { setAbierto(false); setTexto(""); }, 120)}
        onKeyDown={alTeclear}
        className={`${claseCampo} pr-14`}
      />
      <span className="pointer-events-none absolute top-1/2 right-2.5 flex -translate-y-1/2 items-center gap-1 text-text-dim">
        {valor && (
          <button
            type="button"
            // onMouseDown para que gane al blur del campo.
            onMouseDown={(e) => { e.preventDefault(); onCambio(null); setTexto(""); }}
            aria-label="Quitar filtro"
            title="Quitar filtro"
            className="pointer-events-auto rounded-full p-0.5 hover:bg-black/10 hover:text-text"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        <ChevronDown className={`h-4 w-4 transition-transform ${abierto ? "rotate-180" : ""}`} />
      </span>

      {abierto && posicion &&
        createPortal(
          <ul
            ref={listaRef}
            role="listbox"
            style={{
              position: "fixed",
              left: posicion.left,
              width: Math.max(posicion.width, 220),
              ...(posicion.arriba ? { bottom: window.innerHeight - posicion.top } : { top: posicion.top }),
            }}
            className="vidrio scroll-vidrio z-[3000] max-h-64 overflow-y-auto rounded-2xl py-1 text-sm"
          >
            {conTodos.length === 0 && <li className="px-3 py-2 text-text-dim">Sin coincidencias</li>}
            {conTodos.map((o, i) => {
              const activo = (o.valor || null) === valor;
              return (
                <li
                  key={o.valor || "__todos"}
                  data-i={i}
                  role="option"
                  aria-selected={activo}
                  onMouseDown={(e) => { e.preventDefault(); elegir(o); }}
                  onMouseEnter={() => setResaltado(i)}
                  className={`mx-1 flex cursor-pointer items-center justify-between gap-3 rounded-xl px-2.5 py-1.5 ${
                    i === resaltado ? "bg-guinda/10 text-guinda-strong" : ""
                  } ${activo ? "font-semibold" : ""} ${!o.valor ? "text-text-dim" : ""}`}
                >
                  <span className="truncate"><Resaltar texto={o.etiqueta} busqueda={texto} /></span>
                  {o.detalle && <span className="shrink-0 font-mono text-[0.72rem] text-text-dim">{o.detalle}</span>}
                </li>
              );
            })}
          </ul>,
          document.body
        )}
    </div>
  );
}

/** Pone en negritas la parte que coincide con lo escrito. */
function Resaltar({ texto, busqueda }: { texto: string; busqueda: string }) {
  const q = normalizar(busqueda.trim());
  if (!q) return <>{texto}</>;
  const i = normalizar(texto).indexOf(q);
  if (i < 0) return <>{texto}</>;
  return (
    <>
      {texto.slice(0, i)}
      <strong className="text-guinda-strong">{texto.slice(i, i + q.length)}</strong>
      {texto.slice(i + q.length)}
    </>
  );
}
