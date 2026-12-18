import { FormEvent, useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import api, { mensajeDeError } from "../../api/axios";
import Modal from "../../components/Modal";
import SelectorConexion, { conexionCompleta, cuerpoConexion, type ValorConexion } from "../../components/SelectorConexion";
import { botonPrimario, chipBoton, etiquetaCampo, inputClase, mensajeError, pieModal } from "../../lib/estilos";
import { coordenada, metros } from "../../lib/formato";
import { distanciaM, pmiMasCercano } from "../../lib/mapa";
import type { Municipio, PmiBase, Propuesta, Trazo } from "../../types";

/** Municipio del punto, consultado al backend (polígonos INEGI). */
function useMunicipioDe(lat: number | null, lon: number | null) {
  const [municipio, setMunicipio] = useState<Municipio | null | undefined>(undefined);
  useEffect(() => {
    if (lat === null || lon === null) return;
    let vivo = true;
    setMunicipio(undefined);
    api
      .get("/municipios/localizar", { params: { lat, lon } })
      .then((r) => vivo && setMunicipio(r.data.data))
      .catch(() => vivo && setMunicipio(null));
    return () => {
      vivo = false;
    };
  }, [lat, lon]);
  return municipio;
}

function TextoMunicipio({ municipio }: { municipio: Municipio | null | undefined }) {
  if (municipio === undefined) return <span className="text-text-dim">Detectando municipio…</span>;
  if (municipio === null) return <span className="font-semibold text-danger">Fuera de Oaxaca</span>;
  return <span className="font-semibold">{municipio.nombre}</span>;
}

/* ---------------- Nueva propuesta ---------------- */
interface NuevaProps {
  punto: { lat: number; lon: number } | null;
  pmis: PmiBase[];
  onCerrar: () => void;
  onCreada: (p: Propuesta) => void;
}

export function ModalNuevaPropuesta({ punto, pmis, onCerrar, onCreada }: NuevaProps) {
  const [nombre, setNombre] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [nota, setNota] = useState("");
  const [conexion, setConexion] = useState<ValorConexion>({ conexion: null, sitio: null });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const municipio = useMunicipioDe(punto?.lat ?? null, punto?.lon ?? null);

  useEffect(() => {
    if (punto) {
      setNombre("");
      setDescripcion("");
      setNota("");
      setConexion({ conexion: null, sitio: null });
      setError(null);
    }
  }, [punto]);

  const cercano = punto ? pmiMasCercano(punto.lat, punto.lon, pmis) : null;

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!punto) return;
    setGuardando(true);
    setError(null);
    try {
      const { data } = await api.post("/propuestas", {
        nombre: nombre.trim(),
        descripcion: descripcion.trim() || null,
        latitud: punto.lat,
        longitud: punto.lon,
        nota: nota.trim() || null,
        ...cuerpoConexion(conexion),
      });
      onCreada(data.data);
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal abierto={punto !== null} titulo="Nueva propuesta de PMI" descripcion={punto ? `${coordenada(punto.lat)}, ${coordenada(punto.lon)}` : undefined} onCerrar={onCerrar} bloqueado={guardando}>
      {punto && (
        <form onSubmit={guardar}>
          <div className="mb-4 rounded-lg bg-bg-panel-alt px-3 py-2 text-[0.82rem]">
            <p>Municipio: <TextoMunicipio municipio={municipio} /></p>
            <p className="mt-0.5">
              PMI más cercano:{" "}
              {cercano ? (
                <><span className="font-mono text-[0.78rem]">{cercano.clave}</span> a <strong>{metros(cercano.distancia_m)}</strong></>
              ) : (
                <span className="text-text-dim">sin PMI importados</span>
              )}
            </p>
          </div>
          <label className={etiquetaCampo}>Nombre *</label>
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={100} required autoFocus className={`${inputClase} w-full`} placeholder="Ej. Cámara Parque El Llano" />
          <label className={`${etiquetaCampo} mt-3`}>Descripción</label>
          <textarea value={descripcion} onChange={(e) => setDescripcion(e.target.value)} rows={2} maxLength={500} className={`${inputClase} w-full resize-y`} placeholder="Qué se quiere cubrir, tipo de cámara…" />
          <div className="mt-3">
            <SelectorConexion valor={conexion} onCambio={setConexion} origen={punto} />
          </div>
          <label className={`${etiquetaCampo} mt-3`}>Primera nota (opcional)</label>
          <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={2} maxLength={1000} className={`${inputClase} w-full resize-y`} placeholder="Observaciones iniciales de viabilidad…" />
          {error && <p className={`mt-3 ${mensajeError}`}>{error}</p>}
          <div className={pieModal}>
            <button type="button" onClick={onCerrar} disabled={guardando} className={chipBoton}>Cancelar</button>
            <button
              type="submit"
              disabled={guardando || !nombre.trim() || !conexionCompleta(conexion)}
              title={!conexionCompleta(conexion) ? "Escoge el sitio del enlace (o deja la conexión “Por definir”)" : undefined}
              className={botonPrimario}
            >
              {guardando ? "Guardando…" : "Crear propuesta"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

/* ---------------- Reubicar ---------------- */
interface ReubicarProps {
  propuesta: Propuesta | null;
  destino: { lat: number; lon: number } | null;
  onCerrar: () => void;
  onReubicada: (p: Propuesta) => void;
}

export function ModalReubicar({ propuesta, destino, onCerrar, onReubicada }: ReubicarProps) {
  const [motivo, setMotivo] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const municipio = useMunicipioDe(destino?.lat ?? null, destino?.lon ?? null);
  const abierto = propuesta !== null && destino !== null;

  useEffect(() => {
    if (abierto) {
      setMotivo("");
      setError(null);
    }
  }, [abierto]);

  const distancia = propuesta && destino ? Math.round(distanciaM(propuesta.latitud, propuesta.longitud, destino.lat, destino.lon)) : 0;
  const cambia = municipio !== undefined && propuesta !== null && (municipio?.nombre ?? null) !== (propuesta.municipio_nombre ?? null);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!propuesta || !destino) return;
    setGuardando(true);
    setError(null);
    try {
      const { data } = await api.patch(`/propuestas/${propuesta.id_propuesta}/ubicacion`, {
        latitud: destino.lat,
        longitud: destino.lon,
        nota: motivo.trim(),
      });
      onReubicada(data.data);
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal abierto={abierto} titulo="Reubicar propuesta" descripcion={propuesta ? `${propuesta.clave} · ${propuesta.nombre}` : undefined} onCerrar={onCerrar} bloqueado={guardando}>
      {propuesta && destino && (
        <form onSubmit={guardar}>
          <div className="rounded-lg bg-bg-panel-alt px-3 py-2 text-[0.82rem]">
            <p>Se moverá <strong>{metros(distancia)}</strong>.</p>
            <p className="mt-0.5">
              Municipio: <span className="text-text-dim">{propuesta.municipio_nombre ?? "fuera de Oaxaca"}</span> → <TextoMunicipio municipio={municipio} />
            </p>
            <p className="mt-0.5 font-mono text-[0.72rem] text-text-dim">
              {coordenada(propuesta.latitud, 5)}, {coordenada(propuesta.longitud, 5)} → {coordenada(destino.lat, 5)}, {coordenada(destino.lon, 5)}
            </p>
          </div>
          {cambia && (
            <p className="mt-3 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/8 px-3 py-2 text-[0.8rem] text-warning-strong">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Con este movimiento la propuesta <strong>cambia de municipio</strong>. Quedará registrado en el historial.</span>
            </p>
          )}
          <label className={`${etiquetaCampo} mt-4`}>Motivo de la reubicación *</label>
          <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} maxLength={1000} required autoFocus className={`${inputClase} w-full resize-y`} placeholder="Por qué se mueve: obstrucción, petición del municipio, mejor cobertura…" />
          {error && <p className={`mt-3 ${mensajeError}`}>{error}</p>}
          <div className={pieModal}>
            <button type="button" onClick={onCerrar} disabled={guardando} className={chipBoton}>Cancelar</button>
            <button type="submit" disabled={guardando || motivo.trim().length < 3} className={botonPrimario}>{guardando ? "Guardando…" : "Confirmar reubicación"}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}

/* ---------------- Guardar trazo ---------------- */
interface TrazoProps {
  puntos: [number, number][] | null;
  metrosTrazo: number;
  onCerrar: () => void;
  onGuardado: (t: Trazo) => void;
}

export function ModalGuardarTrazo({ puntos, metrosTrazo, onCerrar, onGuardado }: TrazoProps) {
  const [nombre, setNombre] = useState("");
  const [notas, setNotas] = useState("");
  const [color, setColor] = useState("#0f766e");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (puntos) {
      setNombre("");
      setNotas("");
      setError(null);
    }
  }, [puntos]);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!puntos) return;
    setGuardando(true);
    setError(null);
    try {
      const { data } = await api.post("/trazos", {
        nombre: nombre.trim(),
        notas: notas.trim() || null,
        color,
        coordenadas: puntos.map(([lat, lon]) => [lon, lat]),
      });
      onGuardado(data.data);
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal abierto={puntos !== null} titulo="Guardar trazo de fibra" descripcion={puntos ? `${puntos.length} puntos · ${metros(metrosTrazo)}` : undefined} onCerrar={onCerrar} bloqueado={guardando}>
      {puntos && (
        <form onSubmit={guardar}>
          <label className={etiquetaCampo}>Nombre *</label>
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={100} required autoFocus className={`${inputClase} w-full`} placeholder="Ej. Ramal propuesto Av. Universidad" />
          <label className={`${etiquetaCampo} mt-3`}>Notas</label>
          <textarea value={notas} onChange={(e) => setNotas(e.target.value)} rows={2} maxLength={500} className={`${inputClase} w-full resize-y`} />
          <label className={`${etiquetaCampo} mt-3`}>Color</label>
          <div className="flex items-center gap-2">
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-9 w-14 cursor-pointer rounded border border-border bg-bg-panel p-1" />
            <span className="font-mono text-[0.78rem] text-text-dim">{color}</span>
          </div>
          <p className="mt-3 text-[0.78rem] text-text-dim">Los metros definitivos los calcula el servidor al guardar.</p>
          {error && <p className={`mt-3 ${mensajeError}`}>{error}</p>}
          <div className={pieModal}>
            <button type="button" onClick={onCerrar} disabled={guardando} className={chipBoton}>Seguir editando</button>
            <button type="submit" disabled={guardando || !nombre.trim()} className={botonPrimario}>{guardando ? "Guardando…" : "Guardar trazo"}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
