import { Cctv, LogOut, PanelLeftClose } from "lucide-react";
import { NavLink } from "react-router-dom";
import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { Avatar, ModalMiPerfil } from "./FotoPerfil";
import { ITEMS_MENU } from "../lib/navegacion";

/** Menú lateral flotante con efecto de vidrio líquido. */
export default function Sidebar({ onNavegar, onOcultar }: { onNavegar?: () => void; onOcultar?: () => void }) {
  const { usuario, logout } = useAuth();
  const [perfilAbierto, setPerfilAbierto] = useState(false);
  const claseEnlace = ({ isActive }: { isActive: boolean }) =>
    [
      "group flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-[0.88rem] transition-all duration-200",
      isActive
        ? "vidrio-activo font-semibold text-guinda-strong"
        : "text-text/65 hover:bg-guinda/[0.07] hover:text-guinda-strong active:scale-[0.98]",
    ].join(" ");

  return (
    <div className="vidrio flex h-full w-[224px] shrink-0 flex-col rounded-[28px] p-3">
      {/* Marca */}
      <div className="flex items-center gap-2.5 px-2 pt-2 pb-5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-guinda to-guinda-soft text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_12px_-2px_rgba(105,28,50,0.45)]">
          <Cctv className="h-[18px] w-[18px]" strokeWidth={2.1} />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[0.95rem] font-semibold tracking-tight text-text">Propuestas</p>
          <p className="truncate text-[0.72rem] font-medium text-text/50">de PMI · Oaxaca</p>
        </div>
        {onOcultar && (
          <button
            type="button"
            onClick={onOcultar}
            aria-label="Ocultar menú"
            title="Ocultar menú"
            className="-mr-1 rounded-xl p-1.5 text-text/45 transition-colors hover:bg-guinda/10 hover:text-guinda-strong"
          >
            <PanelLeftClose className="h-[18px] w-[18px]" />
          </button>
        )}
      </div>

      <nav className="flex-1">
        <p className="px-3 pb-1.5 text-[0.65rem] font-semibold tracking-[0.14em] text-text/40 uppercase">Menú</p>
        <ul className="flex flex-col gap-1">
          {ITEMS_MENU.map(({ ruta, etiqueta, icono: Icono }) => (
            <li key={ruta}>
              <NavLink to={ruta} end onClick={onNavegar} className={claseEnlace}>
                {({ isActive }) => (
                  <>
                    <span
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[10px] transition-colors ${
                        isActive
                          ? "bg-gradient-to-br from-guinda to-guinda-soft text-white shadow-[0_2px_6px_-1px_rgba(105,28,50,0.5)]"
                          : "bg-guinda/[0.08] text-guinda/75 group-hover:bg-guinda/15"
                      }`}
                    >
                      <Icono className="h-[15px] w-[15px]" />
                    </span>
                    <span className="truncate">{etiqueta}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>

      {/* Sesión */}
      {usuario && (
        <div className="mt-3 flex items-center gap-1 border-t border-black/[0.06] pt-3">
          <button
            type="button"
            onClick={() => setPerfilAbierto(true)}
            title="Mi perfil: cambiar foto"
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-2xl px-2 py-1.5 text-left transition-colors hover:bg-guinda/[0.07]"
          >
            <Avatar nombre={usuario.nombre} foto={usuario.foto} />
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[0.82rem] font-semibold text-text">{usuario.nombre}</p>
              <p className="truncate text-[0.7rem] text-text/50">{usuario.usuario}</p>
            </div>
          </button>
          <button
            type="button"
            onClick={logout}
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
            className="rounded-xl p-1.5 text-text/45 transition-colors hover:bg-guinda/10 hover:text-guinda-strong"
          >
            <LogOut className="h-[18px] w-[18px]" />
          </button>
        </div>
      )}
      <ModalMiPerfil abierto={perfilAbierto} onCerrar={() => setPerfilAbierto(false)} />
    </div>
  );
}
