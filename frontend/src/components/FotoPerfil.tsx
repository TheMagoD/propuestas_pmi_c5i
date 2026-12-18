import { useEffect, useRef, useState } from "react";
import { Camera, Loader2, Trash2 } from "lucide-react";
import api, { mensajeDeError } from "../api/axios";
import { useAuth } from "../context/AuthContext";
import { chipBoton, mensajeError, pieModal } from "../lib/estilos";
import Modal from "./Modal";

/** Lado (px) de la foto guardada: cuadrada, suficiente para verse nítida en pantallas HD. */
const LADO = 256;

/**
 * Recorta la imagen al centro en cuadrado, la reduce a 256×256 y la devuelve
 * como JPEG en data URL (~15-30 KB). Así no se sube la foto original de varios MB.
 */
export async function reducirFoto(archivo: File): Promise<string> {
  if (!archivo.type.startsWith("image/")) throw new Error("El archivo debe ser una imagen (JPG, PNG, WebP…)");
  if (archivo.size > 15 * 1024 * 1024) throw new Error("La imagen pesa más de 15 MB");
  const url = URL.createObjectURL(archivo);
  try {
    const img = await new Promise<HTMLImageElement>((ok, mal) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => mal(new Error("No se pudo leer la imagen"));
      i.src = url;
    });
    const lado = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = LADO;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff"; // fondo blanco para PNG con transparencia
    ctx.fillRect(0, 0, LADO, LADO);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, LADO, LADO);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Foto redonda; sin foto, la inicial del nombre. */
export function Avatar({ nombre, foto, className = "h-8 w-8 text-[0.8rem]" }: { nombre: string; foto?: string | null; className?: string }) {
  if (foto) return <img src={foto} alt={nombre} className={`shrink-0 rounded-full object-cover ring-1 ring-black/5 ${className}`} />;
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-full bg-guinda/10 font-semibold text-guinda-strong uppercase ${className}`}>
      {nombre.charAt(0)}
    </span>
  );
}

/**
 * Foto grande con "Cambiar foto" / "Quitar". `onCambio` recibe la nueva data
 * URL (o null para quitarla) y se encarga de guardarla.
 */
export function EditorFoto({ nombre, foto, onCambio }: { nombre: string; foto: string | null; onCambio: (foto: string | null) => Promise<void> }) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function aplicar(nueva: () => Promise<string | null>) {
    setOcupado(true);
    setError(null);
    try {
      await onCambio(await nueva());
    } catch (e) {
      setError(mensajeDeError(e, "No se pudo guardar la foto"));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="flex items-center gap-4">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={ocupado}
        className="group relative shrink-0 rounded-full focus:outline-none focus-visible:ring-4 focus-visible:ring-guinda/25"
        title="Cambiar foto"
      >
        <Avatar nombre={nombre} foto={foto} className="h-20 w-20 text-2xl" />
        <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100">
          <Camera className="h-5 w-5" />
        </span>
        {ocupado && (
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45 text-white">
            <Loader2 className="h-5 w-5 animate-spin" />
          </span>
        )}
      </button>
      <div className="min-w-0">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => inputRef.current?.click()} disabled={ocupado} className={`inline-flex items-center gap-1.5 ${chipBoton}`}>
            <Camera className="h-4 w-4" /> {foto ? "Cambiar foto" : "Poner foto"}
          </button>
          {foto && (
            <button type="button" onClick={() => aplicar(async () => null)} disabled={ocupado} className={`inline-flex items-center gap-1.5 ${chipBoton} hover:!border-danger hover:!text-danger`}>
              <Trash2 className="h-4 w-4" /> Quitar
            </button>
          )}
        </div>
        <p className="mt-1.5 text-[0.75rem] text-text-dim">JPG, PNG o WebP. Se recorta en cuadrado al centro.</p>
        {error && <p className={`mt-2 ${mensajeError}`}>{error}</p>}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) aplicar(() => reducirFoto(f));
        }}
      />
    </div>
  );
}

/** "Mi perfil": la foto del usuario que tiene la sesión abierta. Se guarda al momento. */
export function ModalMiPerfil({ abierto, onCerrar }: { abierto: boolean; onCerrar: () => void }) {
  const { usuario, actualizarSesion } = useAuth();
  const [foto, setFoto] = useState<string | null>(usuario?.foto ?? null);
  useEffect(() => {
    if (abierto) setFoto(usuario?.foto ?? null);
  }, [abierto, usuario?.foto]);
  if (!usuario) return null;

  async function guardar(nueva: string | null) {
    await api.put(`/usuarios/${usuario!.id_usuario}/foto`, { foto: nueva });
    setFoto(nueva);
    actualizarSesion({ foto: nueva });
  }

  return (
    <Modal abierto={abierto} titulo="Mi perfil" descripcion={`${usuario.nombre} · ${usuario.usuario}`} onCerrar={onCerrar}>
      <EditorFoto nombre={usuario.nombre} foto={foto} onCambio={guardar} />
      <div className={pieModal}>
        <button type="button" onClick={onCerrar} className={chipBoton}>Cerrar</button>
      </div>
    </Modal>
  );
}
