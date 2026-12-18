import { Loader2 } from "lucide-react";
import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

/** Deja pasar solo con sesión iniciada; si no, manda al login. */
export function ProtectedRoute() {
  const { usuario, cargando } = useAuth();

  if (cargando) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-2 bg-[#FAF7F2] text-sm text-black/50">
        <Loader2 className="h-4 w-4 animate-spin" /> Verificando sesión…
      </div>
    );
  }
  if (!usuario) return <Navigate to="/login" replace />;
  return <Outlet />;
}

/** El login no se muestra si ya hay sesión. */
export function SoloSinSesion() {
  const { usuario, cargando } = useAuth();
  if (cargando) return null;
  if (usuario) return <Navigate to="/mapa" replace />;
  return <Outlet />;
}
