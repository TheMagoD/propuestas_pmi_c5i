import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { consumirAvisoLogin, useAuth } from "../context/AuthContext";


import logoC5i from "../assets/logoc5i.png";              // 600 x 600   PNG (RGBA, paleta)
import fondoC5i from "../assets/backgrnd-c5i.webp";       // 1195 x 896  WebP (4:3)
import logoGobierno from "../assets/descarga.png";  // 1046 x 264  PNG (RGBA, ~3.96:1)

/* Paleta institucional */
const GUINDA = "#9F2241";

export default function LoginPage() {
  const [usuario, setUsuario] = useState("");
  const [password, setPassword] = useState("");
  const [verPassword, setVerPassword] = useState(false);
  const [error, setError] = useState<string | null>(() => consumirAvisoLogin());
  const [enviando, setEnviando] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setEnviando(true);

    try {
      await login(usuario, password);
      navigate("/mapa", { replace: true });
    } catch (err: any) {
      setError(err?.response?.data?.error ?? "No se pudo iniciar sesión");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="min-h-screen w-full bg-[#FAF7F2] lg:grid lg:grid-cols-[63fr_37fr]">
      {/* ---------- Panel de imagen (solo escritorio) ---------- */}
      <div className="relative hidden overflow-hidden lg:block">
        <img
          src={fondoC5i}
          alt="Centro de Control, Comando, Comunicación, Cómputo, Coordinación e Inteligencia — Oaxaca"
          className="absolute inset-0 h-full w-full object-cover object-center brightness-110 saturate-[.55]"
        />
        {/* Tinte guinda institucional */}
        <div className="absolute inset-0 bg-[#9F2241] opacity-[.55] mix-blend-multiply" />
        {/* Difuminado hacia el panel de formulario */}
        <div className="absolute inset-0 bg-gradient-to-r from-transparent via-transparent to-[#FAF7F2]/20" />
      </div>

      {/* ---------- Panel de formulario ---------- */}
      <div className="flex min-h-screen flex-col items-center px-6 py-10 sm:px-10 lg:px-12">
        {/* Logo + formulario, centrados verticalmente */}
        <div className="flex w-full max-w-[420px] flex-1 flex-col justify-center gap-12 lg:max-w-[460px]">
          <div className="flex flex-col items-center gap-5">
            <img
              src={logoC5i}
              alt="C5i"
              width={600}
              height={600}
              className="mx-auto h-auto w-[62%] max-w-[300px] select-none drop-shadow-[0_6px_14px_rgba(0,0,0,0.18)]"
            />
            {/* Lo único que distingue este login del de monitoreoc5. */}
            <h1 className="text-center text-[15px] font-bold tracking-[0.24em] text-[#9F2241] uppercase">
              Sistema de propuestas
            </h1>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-7" noValidate>
            {/* Usuario */}
            <div>
              <label htmlFor="usuario" className="sr-only">
                Usuario
              </label>
              <div className="flex items-center gap-4 border-b border-black/25 pb-2 transition-colors focus-within:border-[#9F2241] lg:gap-3 lg:rounded-2xl lg:border lg:border-black/5 lg:bg-white lg:px-4 lg:py-3.5 lg:shadow-[0_2px_12px_rgba(0,0,0,0.07)] lg:focus-within:border-[#9F2241]">
                <IconUsuario />
                <input
                  id="usuario"
                  name="usuario"
                  autoComplete="username"
                  placeholder="Usuario"
                  value={usuario}
                  onChange={(e) => setUsuario(e.target.value)}
                  required
                  className="w-full bg-transparent text-[17px] text-[#1B1B1B] outline-none placeholder:text-black/40"
                />
              </div>
            </div>

            {/* Contraseña */}
            <div>
              <label htmlFor="password" className="sr-only">
                Contraseña
              </label>
              <div className="flex items-center gap-4 border-b border-black/25 pb-2 transition-colors focus-within:border-[#9F2241] lg:gap-3 lg:rounded-2xl lg:border lg:border-black/5 lg:bg-white lg:px-4 lg:py-3.5 lg:shadow-[0_2px_12px_rgba(0,0,0,0.07)] lg:focus-within:border-[#9F2241]">
                <IconCandado />
                <input
                  id="password"
                  name="password"
                  type={verPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Contraseña"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full bg-transparent text-[17px] tracking-[.08em] text-[#1B1B1B] outline-none placeholder:tracking-normal placeholder:text-black/40"
                />
                <button
                  type="button"
                  onClick={() => setVerPassword((v) => !v)}
                  aria-label={verPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                  aria-pressed={verPassword}
                  className="shrink-0 rounded-md p-1 text-[#1B1B1B] transition-opacity hover:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#9F2241]/50"
                >
                  {verPassword ? <IconOjo /> : <IconOjoTachado />}
                </button>
              </div>
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-[#9F2241]/30 bg-[#9F2241]/10 px-4 py-3 text-sm text-[#7E1B34]"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={enviando}
              style={{ backgroundColor: GUINDA }}
              className="mt-2 w-full rounded-full py-4 text-[17px] font-bold text-white shadow-[0_4px_14px_rgba(159,34,65,0.28)] transition hover:brightness-110 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#9F2241]/30 active:scale-[.99] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {enviando ? "Ingresando…" : "Ingresar"}
            </button>
          </form>
        </div>

        {/* ---------- Pie: identidad institucional ---------- */}
        <footer className="mt-12 w-full shrink-0">
          <img
            src={logoGobierno}
            alt="Gobierno del Estado de Oaxaca — Secretaría de Gobierno"
            width={1046}
            height={264}
            className="mx-auto h-auto w-full max-w-[300px] select-none lg:max-w-[340px]"
          />
        </footer>
      </div>
    </div>
  );
}

/* ---------------- Iconos ---------------- */

function IconUsuario() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="h-9 w-9 shrink-0 lg:h-8 lg:w-8" fill="#1B1B1B">
      <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 4.2a3.1 3.1 0 1 1 0 6.2 3.1 3.1 0 0 1 0-6.2Zm0 14.1a7.4 7.4 0 0 1-5.6-2.6c.6-1.9 3-3 5.6-3s5 1.1 5.6 3a7.4 7.4 0 0 1-5.6 2.6Z" />
    </svg>
  );
}

function IconCandado() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="h-8 w-8 shrink-0 lg:h-7 lg:w-7" fill="#1B1B1B">
      <path d="M17 9h-1V7a4 4 0 1 0-8 0v2H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2Zm-7-2a2 2 0 1 1 4 0v2h-4V7Zm2 11a1.8 1.8 0 1 1 0-3.6 1.8 1.8 0 0 1 0 3.6Z" />
    </svg>
  );
}

function IconOjoTachado() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M2 2l20 20" />
      <path d="M6.7 6.9C4.4 8.3 2.8 10.4 2 12c1.7 3.4 5.4 6 10 6 1.8 0 3.5-.4 4.9-1.1" />
      <path d="M9.9 5.2A10 10 0 0 1 12 5c4.6 0 8.3 2.6 10 7-.8 1.6-2 3-3.5 4.1" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </svg>
  );
}

function IconOjo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M2 12c1.7-4.4 5.4-7 10-7s8.3 2.6 10 7c-1.7 4.4-5.4 7-10 7s-8.3-2.6-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}
