import { FormEvent, useEffect, useState } from "react";
import api, { mensajeDeError } from "../api/axios";
import { ESTADOS_PROPUESTA, botonPrimario, chipBoton, etiquetaCampo, inputClase, mensajeError, pieModal } from "../lib/estilos";
import type { Propuesta } from "../types";
import Modal from "./Modal";
import SelectorConexion, { conexionCompleta, cuerpoConexion, mismaConexion, type ValorConexion } from "./SelectorConexion";

/**
 * Editar una propuesta desde la lista: nombre, descripción y estado en una
 * sola ventana. Por dentro son dos operaciones del backend (edición y cambio
 * de estado), y cada una deja su propio registro en el historial. La
 * ubicación se cambia desde el mapa (Reubicar).
 */
export default function ModalEditarPropuesta({
  propuesta, onCerrar, onGuardada,
}: { propuesta: Propuesta | null; onCerrar: () => void; onGuardada: (p: Propuesta) => void }) {
  const [nombre, setNombre] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [estado, setEstado] = useState("");
  const [motivo, setMotivo] = useState("");
  const [conexion, setConexion] = useState<ValorConexion>({ conexion: null, sitio: null });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!propuesta) return;
    setNombre(propuesta.nombre);
    setDescripcion(propuesta.descripcion ?? "");
    setEstado(propuesta.estado);
    setMotivo("");
    setConexion({ conexion: propuesta.conexion, sitio: propuesta.enlace_sitio });
    setError(null);
  }, [propuesta]);

  if (!propuesta) return null;

  const cambiaDatos = nombre.trim() !== propuesta.nombre || (descripcion.trim() || null) !== (propuesta.descripcion ?? null);
  const cambiaEstado = estado !== propuesta.estado;
  const cambiaConexion = !mismaConexion(conexion, { conexion: propuesta.conexion, sitio: propuesta.enlace_sitio });

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!propuesta) return;
    setGuardando(true);
    setError(null);
    try {
      let actual = propuesta;
      if (cambiaDatos) {
        const { data } = await api.put(`/propuestas/${propuesta.id_propuesta}`, { nombre: nombre.trim(), descripcion: descripcion.trim() || null });
        actual = data.data;
      }
      if (cambiaEstado) {
        const { data } = await api.patch(`/propuestas/${propuesta.id_propuesta}/estado`, { estado, nota: motivo.trim() || null });
        actual = data.data;
      }
      if (cambiaConexion) {
        const { data } = await api.patch(`/propuestas/${propuesta.id_propuesta}/conexion`, cuerpoConexion(conexion));
        actual = data.data;
      }
      onGuardada(actual);
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal abierto titulo="Editar propuesta" descripcion={`${propuesta.clave} · ${propuesta.municipio_nombre ?? "Fuera de Oaxaca"}`} onCerrar={onCerrar} bloqueado={guardando}>
      <form onSubmit={guardar}>
        <label className={etiquetaCampo}>Nombre</label>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={100} required className={`${inputClase} w-full`} />

        <label className={`${etiquetaCampo} mt-3`}>Descripción</label>
        <textarea value={descripcion} onChange={(e) => setDescripcion(e.target.value)} rows={3} maxLength={500} className={`${inputClase} w-full resize-y`} />

        <label className={`${etiquetaCampo} mt-3`}>Estado</label>
        <div className="flex flex-wrap gap-2">
          {ESTADOS_PROPUESTA.map((x) => (
            <button
              key={x.valor}
              type="button"
              onClick={() => setEstado(x.valor)}
              className={`rounded-lg border px-3 py-1.5 text-sm transition-colors ${estado === x.valor ? "border-transparent font-semibold text-white" : "border-border text-text-dim hover:border-accent"}`}
              style={estado === x.valor ? { background: x.color } : undefined}
            >
              {x.etiqueta}
            </button>
          ))}
        </div>
        {cambiaEstado && (
          <>
            <label className={`${etiquetaCampo} mt-3`}>Motivo del cambio de estado (opcional)</label>
            <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={2} maxLength={1000} className={`${inputClase} w-full resize-y`} placeholder="Por qué cambia el estado…" />
          </>
        )}

        <div className="mt-3">
          <SelectorConexion valor={conexion} onCambio={setConexion} origen={{ lat: propuesta.latitud, lon: propuesta.longitud }} />
        </div>

        <p className="mt-3 text-[0.78rem] text-text-dim">Para cambiar la ubicación, usa “Reubicar” desde el mapa.</p>
        {error && <p className={`mt-3 ${mensajeError}`}>{error}</p>}
        <div className={pieModal}>
          <button type="button" onClick={onCerrar} disabled={guardando} className={chipBoton}>Cancelar</button>
          <button type="submit" disabled={guardando || !nombre.trim() || !conexionCompleta(conexion) || (!cambiaDatos && !cambiaEstado && !cambiaConexion)} className={botonPrimario}>
            {guardando ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
