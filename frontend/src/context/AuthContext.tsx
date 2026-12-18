import { ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import api, { CLAVE_TOKEN, EVENTO_SESION_EXPIRADA, leerToken } from "../api/axios";

export interface UsuarioSesion {
  id_usuario: number;
  usuario: string;
  nombre: string;
  foto?: string | null;
}

interface AuthContextValue {
  usuario: UsuarioSesion | null;
  cargando: boolean;
  login: (usuario: string, password: string) => Promise<void>;
  logout: () => void;
  /** Refleja cambios del propio usuario (foto, nombre) sin volver a iniciar sesión. */
  actualizarSesion: (cambios: Partial<UsuarioSesion>) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/** Lo deja la sesión vencida para que el login explique por qué se salió. */
const AVISO_LOGIN = "rutaspmi:aviso-login";
const TEXTO_SESION_EXPIRADA = "Tu sesión expiró. Vuelve a iniciar sesión.";

/** El aviso pendiente para el login, y lo borra para que salga una sola vez. */
export function consumirAvisoLogin(): string | null {
  try {
    const aviso = sessionStorage.getItem(AVISO_LOGIN);
    sessionStorage.removeItem(AVISO_LOGIN);
    return aviso;
  } catch {
    return null;
  }
}

function guardarToken(token: string | null) {
  try {
    if (token) localStorage.setItem(CLAVE_TOKEN, token);
    else localStorage.removeItem(CLAVE_TOKEN);
  } catch {
    /* sin localStorage la sesión dura lo que la pestaña */
  }
}

/** Milisegundos de vida que le quedan al JWT según su `exp`, o null si no se puede leer. */
function vidaRestanteToken(token: string): number | null {
  try {
    const carga = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const { exp } = JSON.parse(atob(carga));
    return typeof exp === "number" ? exp * 1000 - Date.now() : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<UsuarioSesion | null>(null);
  const [cargando, setCargando] = useState(true);

  // Al abrir la app, si hay un token guardado se valida para restaurar la sesión.
  useEffect(() => {
    if (!leerToken()) {
      setCargando(false);
      return;
    }
    api
      .get("/auth/perfil")
      .then((res) => setUsuario(res.data.data))
      .catch(() => guardarToken(null))
      .finally(() => setCargando(false));
  }, []);

  const login = useCallback(async (usuarioLogin: string, password: string) => {
    const { data } = await api.post<{ ok: boolean; data: { token: string; usuario: UsuarioSesion } }>("/auth/login", {
      usuario: usuarioLogin,
      password,
    });
    guardarToken(data.data.token);
    setUsuario(data.data.usuario);
  }, []);

  const logout = useCallback(() => {
    guardarToken(null);
    setUsuario(null);
  }, []);

  // La sesión vencida saca al usuario aunque no esté haciendo nada: un
  // temporizador al `exp` del token, y el 401 de cualquier petición.
  useEffect(() => {
    if (!usuario) return;

    function expirar() {
      try {
        sessionStorage.setItem(AVISO_LOGIN, TEXTO_SESION_EXPIRADA);
      } catch {
        /* solo se pierde el aviso */
      }
      guardarToken(null);
      setUsuario(null);
    }

    window.addEventListener(EVENTO_SESION_EXPIRADA, expirar);
    let temporizador: number | undefined;
    const token = leerToken();
    const restante = token ? vidaRestanteToken(token) : null;
    if (restante !== null) {
      if (restante <= 0) expirar();
      else if (restante < 2 ** 31 - 1) temporizador = window.setTimeout(expirar, restante);
    }
    return () => {
      window.removeEventListener(EVENTO_SESION_EXPIRADA, expirar);
      window.clearTimeout(temporizador);
    };
  }, [usuario]);

  const actualizarSesion = useCallback((cambios: Partial<UsuarioSesion>) => {
    setUsuario((u) => (u ? { ...u, ...cambios } : u));
  }, []);

  const value = useMemo(
    () => ({ usuario, cargando, login, logout, actualizarSesion }),
    [usuario, cargando, login, logout, actualizarSesion]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth debe usarse dentro de <AuthProvider>");
  return context;
}
