import { useEffect, useState } from "react";
import { Menu, PanelLeftOpen, X } from "lucide-react";
import { Outlet, useLocation } from "react-router-dom";
import Sidebar from "./Sidebar";

const CLAVE_MENU_OCULTO = "rutaspmi:menuOculto";

function leerMenuOculto() {
  try {
    return localStorage.getItem(CLAVE_MENU_OCULTO) === "1";
  } catch {
    return false;
  }
}

/**
 * Menú lateral flotante (vidrio) + contenido. En el mapa el contenido corre
 * por debajo del menú para que se vea el efecto; en las demás páginas se deja
 * su espacio. En escritorio el menú se puede ocultar; en móvil se abre con un
 * botón.
 *
 * `--margen-menu` dice cuánto espacio deja el menú a la izquierda; lo usan las
 * páginas (y los paneles del mapa) para no quedar debajo de él.
 */
export default function AppLayout() {
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [menuOculto, setMenuOculto] = useState(leerMenuOculto);
  const enMapa = useLocation().pathname.startsWith("/mapa");

  useEffect(() => {
    try {
      localStorage.setItem(CLAVE_MENU_OCULTO, menuOculto ? "1" : "0");
    } catch {
      /* solo se pierde la preferencia */
    }
  }, [menuOculto]);

  return (
    <div
      className="fondo-app relative h-screen overflow-hidden text-text"
      style={{ "--margen-menu": menuOculto ? "64px" : "248px" } as React.CSSProperties}
    >
      {/* Escritorio: menú flotante que se desliza fuera al ocultarlo. */}
      <aside
        className={`fixed top-3 bottom-3 left-3 z-[800] hidden transition-[transform,opacity] duration-300 ease-out lg:block ${
          menuOculto ? "pointer-events-none -translate-x-[calc(100%+1rem)] opacity-0" : "translate-x-0 opacity-100"
        }`}
        aria-hidden={menuOculto}
      >
        <Sidebar onOcultar={() => setMenuOculto(true)} />
      </aside>
      <button
        type="button"
        onClick={() => setMenuOculto(false)}
        aria-label="Mostrar menú"
        title="Mostrar menú"
        className={`vidrio fixed top-3 left-3 z-[800] hidden rounded-2xl p-2.5 text-guinda-strong transition-opacity duration-300 hover:text-guinda lg:block ${
          menuOculto ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      >
        <PanelLeftOpen className="h-5 w-5" />
      </button>

      {/* Móvil */}
      {menuAbierto && (
        <div className="fixed inset-0 z-[1000] lg:hidden">
          <div className="absolute inset-0 bg-black/20 backdrop-blur-[2px]" onClick={() => setMenuAbierto(false)} aria-hidden />
          <aside className="absolute top-3 bottom-3 left-3">
            <Sidebar onNavegar={() => setMenuAbierto(false)} />
          </aside>
        </div>
      )}
      <button
        type="button"
        onClick={() => setMenuAbierto((v) => !v)}
        aria-label={menuAbierto ? "Cerrar menú" : "Abrir menú"}
        className="vidrio fixed top-3 left-3 z-[1001] rounded-full p-2.5 text-guinda-strong lg:hidden"
      >
        {menuAbierto ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
      </button>

      {/* El mapa necesita toda la altura; las demás páginas hacen scroll aquí. */}
      <div className={`h-full min-w-0 overflow-auto transition-[padding] duration-300 ${enMapa ? "" : "lg:pl-[var(--margen-menu)]"}`}>
        <Outlet />
      </div>
    </div>
  );
}
