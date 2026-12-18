import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? "http://localhost:4100/api",
});

/** Dónde se guarda la sesión (JWT) en el navegador. */
export const CLAVE_TOKEN = "rutaspmi.token";

/** Evento que avisa al AuthContext que el backend rechazó el token. */
export const EVENTO_SESION_EXPIRADA = "rutaspmi:sesion-expirada";

export function leerToken(): string | null {
  try {
    return localStorage.getItem(CLAVE_TOKEN);
  } catch {
    return null;
  }
}

// Adjunta el JWT a cada petición.
api.interceptors.request.use((config) => {
  const token = leerToken();
  if (token && config.headers) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// 401 = sesión vencida o inválida: se avisa al AuthContext, que manda a /login.
// El 401 del login es "contraseña incorrecta", no una sesión vencida.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const esLogin = String(error?.config?.url ?? "").includes("/auth/login");
    if (error?.response?.status === 401 && !esLogin) {
      window.dispatchEvent(new Event(EVENTO_SESION_EXPIRADA));
    }
    return Promise.reject(error);
  }
);

/** Mensaje de error legible de una respuesta de la API. */
export function mensajeDeError(err: unknown, porDefecto = "Ocurrió un error"): string {
  const e = err as any;
  return e?.response?.data?.error ?? e?.message ?? porDefecto;
}

export default api;
