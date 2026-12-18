import { FormEvent, useEffect, useState } from "react";
import { AlertTriangle, ArrowRightLeft, ExternalLink, FileSpreadsheet, History, MapPin, MessageSquarePlus, Move, Pencil, RadioTower, Trash2, X } from "lucide-react";
import api, { mensajeDeError } from "../../api/axios";
import ConfirmarEliminarEvento from "../../components/ConfirmarEliminarEvento";
import ConfirmarEliminarPropuesta from "../../components/ConfirmarEliminarPropuesta";
import HistorialTimeline from "../../components/HistorialTimeline";
import Modal from "../../components/Modal";
import SelectorConexion, { conexionCompleta, cuerpoConexion, mismaConexion, type ValorConexion } from "../../components/SelectorConexion";
import { distanciaM } from "../../lib/mapa";
import {
  ESTADOS_PROPUESTA, ETIQUETA_HISTORIAL, botonPrimario, botonSecundario, chipBoton, etiquetaCampo,
  iconoEditar, iconoEliminar, infoEstado, inputClase, mensajeError, pieModal,
} from "../../lib/estilos";
import { coordenada, enlaceGoogleMaps, fechaHora, metros } from "../../lib/formato";
import { descargarExcelPropuestas, eventosDe } from "../../lib/excelPropuestas";
import type { FibraCercana } from "../../lib/fibra";
import type { HistorialPropuesta, Propuesta } from "../../types";

interface Props {
  propuesta: Propuesta;
  onCerrar: () => void;
  onReubicar: () => void;
  onActualizada: (p: Propuesta) => void;
  onEliminada: (id: number) => void;
  /** Lleva el mapa a una posición del historial y la marca con un pin fantasma (solo visual). */
  onVerPosicion: (lat: number, lon: number, etiqueta: string, idHistorial: number) => void;
  onOcultarPosicion: () => void;
  /** Evento del historial cuya posición anterior se está mostrando. */
  posicionVista: number | null;
  fibra: FibraCercana | null;
  /** true mientras se descargan las capas de fibra para medir. */
  midiendoFibra: boolean;
}

/** Panel derecho: detalle, estado, notas e historial de una propuesta. */
export default function PanelPropuesta({ propuesta: p, onCerrar, onReubicar, onActualizada, onEliminada, onVerPosicion, onOcultarPosicion, posicionVista, fibra, midiendoFibra }: Props) {
  const [historial, setHistorial] = useState<HistorialPropuesta[] | null>(null);
  const [nota, setNota] = useState("");
  const [guardandoNota, setGuardandoNota] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modalEstado, setModalEstado] = useState(false);
  const [modalEditar, setModalEditar] = useState(false);
  const [confirmarEliminar, setConfirmarEliminar] = useState(false);
  const [modalConexion, setModalConexion] = useState(false);
  const [eventoPorEliminar, setEventoPorEliminar] = useState<HistorialPropuesta | null>(null);

  async function cargarHistorial() {
    try {
      const { data } = await api.get(`/propuestas/${p.id_propuesta}/historial`);
      setHistorial(data.data);
    } catch (e) {
      setError(mensajeDeError(e));
    }
  }

  useEffect(() => {
    setHistorial(null);
    setError(null);
    cargarHistorial();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.id_propuesta, p.actualizado_en]);

  async function agregarNota(e: FormEvent) {
    e.preventDefault();
    if (nota.trim().length < 3) return;
    setGuardandoNota(true);
    setError(null);
    try {
      const { data } = await api.post(`/propuestas/${p.id_propuesta}/notas`, { nota: nota.trim() });
      setNota("");
      onActualizada(data.data);
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardandoNota(false);
    }
  }

  const est = infoEstado(p.estado);

  return (
    <div className="pointer-events-auto flex h-full w-[380px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-[22px] vidrio">
      {/* Encabezado */}
      <div className="flex items-start gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[0.72rem] text-text-dim">{p.clave}</p>
          <h2 className="truncate text-[1.02rem] leading-tight font-bold">{p.nombre}</h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => setModalEstado(true)} className={est.badge} title="Cambiar estado">
              {est.etiqueta}
            </button>
            {p.veces_reubicada > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-text-dim/10 px-2 py-0.5 text-[0.7rem] font-semibold text-text-dim">
                <Move className="h-3 w-3" /> {p.veces_reubicada} reubicaci{p.veces_reubicada === 1 ? "ón" : "ones"}
              </span>
            )}
          </div>
        </div>
        <button type="button" onClick={onCerrar} aria-label="Cerrar" className="rounded-lg p-1.5 text-text-dim hover:bg-bg-panel-alt hover:text-text">
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="scroll-vidrio min-h-0 flex-1 overflow-y-auto rounded-b-[22px] px-4 py-3 text-sm">
        {p.cambio_municipio && (
          <p className="mb-3 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/8 px-3 py-2 text-[0.8rem] text-warning-strong">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Esta propuesta <strong>cambió de municipio</strong>: nació en <strong>{p.municipio_original ?? "—"}</strong> y hoy está en <strong>{p.municipio_nombre ?? "fuera de Oaxaca"}</strong>.
            </span>
          </p>
        )}

        {p.descripcion && <p className="mb-3 text-text-dim">{p.descripcion}</p>}

        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[0.82rem]">
          <dt className="text-text-dim">Municipio</dt>
          <dd className="font-semibold">{p.municipio_nombre ?? <span className="text-danger">Fuera de Oaxaca</span>}</dd>
          <dt className="text-text-dim">Coordenadas</dt>
          <dd className="font-mono text-[0.78rem]">
            {coordenada(p.latitud)}, {coordenada(p.longitud)}{" "}
            <a href={enlaceGoogleMaps(p.latitud, p.longitud)} target="_blank" rel="noreferrer" className="inline-flex align-middle text-accent" title="Abrir en Google Maps">
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </dd>
          <dt className="text-text-dim">Conexión</dt>
          <dd>
            <button type="button" onClick={() => setModalConexion(true)} className="group inline-flex max-w-full items-start gap-1 text-left" title="Cambiar conexión">
              <span className="min-w-0">
                {p.conexion === "fibra" ? (
                  <strong>Por fibra</strong>
                ) : p.conexion === "enlace" && p.enlace_sitio ? (
                  <>
                    <strong>Enlace</strong> a {p.enlace_sitio.nombre}
                    <span className="block text-[0.75rem] text-text-dim">
                      {p.enlace_sitio.municipio ?? "fuera de Oaxaca"} · tramo de{" "}
                      <strong className="text-text">{metros(Math.round(distanciaM(p.latitud, p.longitud, p.enlace_sitio.latitud, p.enlace_sitio.longitud)))}</strong>
                    </span>
                  </>
                ) : (
                  <span className="text-text-dim">Por definir</span>
                )}
              </span>
              <Pencil className="mt-0.5 h-3 w-3 shrink-0 text-text-dim opacity-0 transition-opacity group-hover:opacity-100" />
            </button>
          </dd>
          <dt className="text-text-dim">Distancia a la fibra</dt>
          <dd>
            {fibra ? (
              <strong>{metros(fibra.distancia_m)}</strong>
            ) : midiendoFibra ? (
              <span className="text-text-dim">Calculando…</span>
            ) : (
              <span className="text-text-dim">Sin líneas de fibra cargadas</span>
            )}
          </dd>
          <dt className="text-text-dim">Creada</dt>
          <dd>{fechaHora(p.creado_en)} · {p.creado_por}</dd>
        </dl>

        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={onReubicar} className={`${botonSecundario} border-accent/40 text-accent`}>
            <Move className="h-4 w-4" /> Reubicar
          </button>
          <button type="button" onClick={() => setModalEstado(true)} className={botonSecundario}>
            <ArrowRightLeft className="h-4 w-4" /> Estado
          </button>
          <button type="button" onClick={() => setModalConexion(true)} className={botonSecundario} title="Por definir, por fibra o por enlace">
            <RadioTower className="h-4 w-4" /> Conexión
          </button>
          <button type="button" onClick={() => setModalEditar(true)} className={iconoEditar} title="Editar nombre y descripción">
            <Pencil className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => setConfirmarEliminar(true)} className={iconoEliminar} title="Eliminar propuesta">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>

        {/* Nota nueva */}
        <form onSubmit={agregarNota} className="mt-4">
          <label className={etiquetaCampo}>Agregar nota (viabilidad, observaciones…)</label>
          <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2} maxLength={1000} className={`${inputClase} w-full resize-y`} placeholder="Ej. Hay poste de CFE a 10 m; falta permiso del municipio…" />
          <div className="mt-1.5 flex justify-end">
            <button type="submit" disabled={guardandoNota || nota.trim().length < 3} className={`inline-flex items-center gap-1.5 ${botonPrimario} px-3 py-1.5`}>
              <MessageSquarePlus className="h-4 w-4" /> {guardandoNota ? "Guardando…" : "Guardar nota"}
            </button>
          </div>
        </form>

        {error && <p className={`mt-3 ${mensajeError}`}>{error}</p>}

        {/* Historial */}
        <div className="mt-5 mb-2 flex items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-[0.72rem] font-semibold tracking-[0.12em] text-text-dim uppercase">
            <History className="h-3.5 w-3.5" /> Historial
          </h3>
          <button
            type="button"
            disabled={!historial?.length}
            onClick={() => historial && descargarExcelPropuestas([p], eventosDe(p, historial), `historial-${p.clave}.xlsx`)}
            className="inline-flex items-center gap-1 rounded-full bg-emerald-600/10 px-2.5 py-1 text-[0.72rem] font-semibold text-emerald-700 transition-colors hover:bg-emerald-600/20 disabled:opacity-40"
            title="Descargar el historial completo de esta propuesta en Excel"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
          </button>
        </div>
        {historial === null ? (
          <p className="text-text-dim">Cargando…</p>
        ) : (
          <HistorialTimeline historial={historial} posicionVista={posicionVista} onVerPosicion={onVerPosicion} onOcultarPosicion={onOcultarPosicion} onEliminar={setEventoPorEliminar} />
        )}
      </div>

      <ModalEstado abierto={modalEstado} propuesta={p} onCerrar={() => setModalEstado(false)} onGuardada={(x) => { setModalEstado(false); onActualizada(x); }} />
      <ModalEditar abierto={modalEditar} propuesta={p} onCerrar={() => setModalEditar(false)} onGuardada={(x) => { setModalEditar(false); onActualizada(x); }} />
      <ConfirmarEliminarEvento
        propuesta={p}
        evento={eventoPorEliminar}
        onCancelar={() => setEventoPorEliminar(null)}
        onEliminado={(x) => {
          // Si se estaba viendo en el mapa la posición de ese registro, se quita.
          if (eventoPorEliminar && posicionVista === eventoPorEliminar.id_historial) onOcultarPosicion();
          setEventoPorEliminar(null);
          onActualizada(x); // cambia actualizado_en → se vuelve a pedir el historial
        }}
      />
      <ModalConexion abierto={modalConexion} propuesta={p} onCerrar={() => setModalConexion(false)} onGuardada={(x) => { setModalConexion(false); onActualizada(x); }} />
      <ConfirmarEliminarPropuesta propuesta={confirmarEliminar ? p : null} onCancelar={() => setConfirmarEliminar(false)} onEliminada={(id) => { setConfirmarEliminar(false); onEliminada(id); }} />
    </div>
  );
}


/* ---------------- Modales ---------------- */

function ModalEstado({ abierto, propuesta, onCerrar, onGuardada }: { abierto: boolean; propuesta: Propuesta; onCerrar: () => void; onGuardada: (p: Propuesta) => void }) {
  const [estado, setEstado] = useState(propuesta.estado);
  const [nota, setNota] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (abierto) {
      setEstado(propuesta.estado);
      setNota("");
      setError(null);
    }
  }, [abierto, propuesta]);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      const { data } = await api.patch(`/propuestas/${propuesta.id_propuesta}/estado`, { estado, nota: nota.trim() || null });
      onGuardada(data.data);
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal abierto={abierto} titulo="Cambiar estado" descripcion={`${propuesta.clave} · ${propuesta.nombre}`} onCerrar={onCerrar} bloqueado={guardando}>
      <form onSubmit={guardar}>
        <div className="flex flex-wrap gap-2">
          {ESTADOS_PROPUESTA.map((e) => (
            <button
              key={e.valor}
              type="button"
              onClick={() => setEstado(e.valor)}
              className={`rounded-lg border px-3 py-1.5 text-sm transition-colors ${estado === e.valor ? "border-transparent font-semibold text-white" : "border-border text-text-dim hover:border-accent"}`}
              style={estado === e.valor ? { background: e.color } : undefined}
            >
              {e.etiqueta}
            </button>
          ))}
        </div>
        <label className={`${etiquetaCampo} mt-4`}>Motivo (opcional)</label>
        <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={3} maxLength={1000} className={`${inputClase} w-full resize-y`} placeholder="Por qué cambia el estado…" />
        {error && <p className={`mt-3 ${mensajeError}`}>{error}</p>}
        <div className={pieModal}>
          <button type="button" onClick={onCerrar} disabled={guardando} className={chipBoton}>Cancelar</button>
          <button type="submit" disabled={guardando || estado === propuesta.estado} className={botonPrimario}>{guardando ? "Guardando…" : "Guardar"}</button>
        </div>
      </form>
    </Modal>
  );
}

function ModalConexion({ abierto, propuesta, onCerrar, onGuardada }: { abierto: boolean; propuesta: Propuesta; onCerrar: () => void; onGuardada: (p: Propuesta) => void }) {
  const actual: ValorConexion = { conexion: propuesta.conexion, sitio: propuesta.enlace_sitio };
  const [valor, setValor] = useState<ValorConexion>(actual);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (abierto) {
      setValor({ conexion: propuesta.conexion, sitio: propuesta.enlace_sitio });
      setError(null);
    }
  }, [abierto, propuesta]);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      const { data } = await api.patch(`/propuestas/${propuesta.id_propuesta}/conexion`, cuerpoConexion(valor));
      onGuardada(data.data);
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal abierto={abierto} titulo="Conexión de la propuesta" descripcion={`${propuesta.clave} · ${propuesta.nombre}`} onCerrar={onCerrar} bloqueado={guardando}>
      <form onSubmit={guardar}>
        <SelectorConexion valor={valor} onCambio={setValor} origen={{ lat: propuesta.latitud, lon: propuesta.longitud }} />
        {error && <p className={`mt-3 ${mensajeError}`}>{error}</p>}
        <div className={pieModal}>
          <button type="button" onClick={onCerrar} disabled={guardando} className={chipBoton}>Cancelar</button>
          <button type="submit" disabled={guardando || !conexionCompleta(valor) || mismaConexion(valor, actual)} className={botonPrimario}>
            {guardando ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ModalEditar({ abierto, propuesta, onCerrar, onGuardada }: { abierto: boolean; propuesta: Propuesta; onCerrar: () => void; onGuardada: (p: Propuesta) => void }) {
  const [nombre, setNombre] = useState(propuesta.nombre);
  const [descripcion, setDescripcion] = useState(propuesta.descripcion ?? "");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (abierto) {
      setNombre(propuesta.nombre);
      setDescripcion(propuesta.descripcion ?? "");
      setError(null);
    }
  }, [abierto, propuesta]);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      const { data } = await api.put(`/propuestas/${propuesta.id_propuesta}`, { nombre: nombre.trim(), descripcion: descripcion.trim() || null });
      onGuardada(data.data);
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal abierto={abierto} titulo="Editar propuesta" descripcion={propuesta.clave} onCerrar={onCerrar} bloqueado={guardando}>
      <form onSubmit={guardar}>
        <label className={etiquetaCampo}>Nombre</label>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={100} required className={`${inputClase} w-full`} />
        <label className={`${etiquetaCampo} mt-3`}>Descripción</label>
        <textarea value={descripcion} onChange={(e) => setDescripcion(e.target.value)} rows={3} maxLength={500} className={`${inputClase} w-full resize-y`} />
        {error && <p className={`mt-3 ${mensajeError}`}>{error}</p>}
        <div className={pieModal}>
          <button type="button" onClick={onCerrar} disabled={guardando} className={chipBoton}>Cancelar</button>
          <button type="submit" disabled={guardando || !nombre.trim()} className={botonPrimario}>{guardando ? "Guardando…" : "Guardar"}</button>
        </div>
      </form>
    </Modal>
  );
}


