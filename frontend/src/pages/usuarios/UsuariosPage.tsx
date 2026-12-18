import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Ban, Eye, EyeOff, FileUp, KeyRound, Pencil, RotateCcw, Trash2, Upload, UserPlus, Users, X } from "lucide-react";
import api, { mensajeDeError } from "../../api/axios";
import DialogoConfirmar from "../../components/DialogoConfirmar";
import Modal from "../../components/Modal";
import {
  BuscadorVidrio, Chip, Encabezado, GrupoChips, Kpi, TablaVidrio, Td, Th,
  barraFiltrosVidrio, botonAccion, botonGuinda, paginaVidrio,
} from "../../components/vidrio";
import { Avatar, EditorFoto } from "../../components/FotoPerfil";
import { useAuth } from "../../context/AuthContext";
import {
  badgeAcento, badgeNeutro, badgeOk, badgePeligro, botonPrimario, chipBoton, etiquetaCampo, inputClase,
  mensajeAviso, mensajeError, mensajeExito, pieModal,
} from "../../lib/estilos";
import { fechaHora } from "../../lib/formato";

interface Usuario {
  id_usuario: number;
  usuario: string;
  nombre: string;
  activo: boolean;
  origen: "local" | "monitoreoc5" | string;
  creado_en: string;
  foto: string | null;
}

type Filtro = "todos" | "activos" | "inactivos" | "monitoreoc5";

const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Quién puede entrar al sistema: alta manual o importados de monitoreoc5. */
export default function UsuariosPage() {
  const { usuario: yo, actualizarSesion } = useAuth();
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");

  const [creando, setCreando] = useState(false);
  const [importando, setImportando] = useState(false);
  const [editando, setEditando] = useState<Usuario | null>(null);
  const [eliminando, setEliminando] = useState<Usuario | null>(null);
  const [desactivando, setDesactivando] = useState<Usuario | null>(null);

  function cargar() {
    api.get("/usuarios")
      .then((r) => { setUsuarios(r.data.data); setError(null); })
      .catch((e) => setError(mensajeDeError(e, "No se pudieron cargar los usuarios")))
      .finally(() => setCargando(false));
  }
  useEffect(cargar, []);

  const conteo = useMemo(() => ({
    activos: usuarios.filter((u) => u.activo).length,
    inactivos: usuarios.filter((u) => !u.activo).length,
    monitoreo: usuarios.filter((u) => u.origen === "monitoreoc5").length,
  }), [usuarios]);

  const filtrados = useMemo(() => {
    const q = normalizar(busqueda.trim());
    return usuarios.filter((u) => {
      if (filtro === "activos" && !u.activo) return false;
      if (filtro === "inactivos" && u.activo) return false;
      if (filtro === "monitoreoc5" && u.origen !== "monitoreoc5") return false;
      return !q || normalizar(`${u.usuario} ${u.nombre}`).includes(q);
    });
  }, [usuarios, busqueda, filtro]);

  async function reactivar(u: Usuario) {
    try {
      await api.put(`/usuarios/${u.id_usuario}`, { activo: true });
      cargar();
    } catch (e) {
      setError(mensajeDeError(e));
    }
  }

  return (
    <main className={paginaVidrio}>
      <Encabezado
        antetitulo="Administración"
        titulo="Usuarios"
        descripcion="Quién puede entrar al sistema. Puedes darlos de alta aquí o cargar los administradores exportados desde el Sistema de monitoreo."
        acciones={
          <>
            <button type="button" onClick={() => setImportando(true)} className="inline-flex items-center gap-2 rounded-full border border-guinda/30 bg-white/60 px-4 py-2 text-sm font-semibold text-guinda-strong transition-colors hover:bg-guinda/10">
              <Upload className="h-4 w-4" /> Cargar de monitoreo
            </button>
            <button type="button" onClick={() => setCreando(true)} className={botonGuinda}>
              <UserPlus className="h-4 w-4" /> Nuevo usuario
            </button>
          </>
        }
      />

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Kpi etiqueta="Usuarios" valor={usuarios.length} icono={<Users className="h-5 w-5" />} gradiente="from-guinda to-guinda-soft" />
        <Kpi etiqueta="Activos" valor={conteo.activos} detalle="pueden iniciar sesión" icono={<KeyRound className="h-5 w-5" />} gradiente="from-emerald-500 to-teal-600" />
        <Kpi etiqueta="Inactivos" valor={conteo.inactivos} detalle="sin acceso" icono={<Ban className="h-5 w-5" />} gradiente="from-zinc-400 to-zinc-600" />
        <Kpi etiqueta="De monitoreo" valor={conteo.monitoreo} detalle="importados de monitoreoc5" icono={<FileUp className="h-5 w-5" />} gradiente="from-violet-500 to-purple-600" />
      </section>

      <section className={barraFiltrosVidrio}>
        <BuscadorVidrio valor={busqueda} onCambio={setBusqueda} placeholder="Buscar usuario o nombre…" />
        <GrupoChips>
          <Chip activo={filtro === "todos"} onClick={() => setFiltro("todos")}>Todos <span className="tabular-nums opacity-60">{usuarios.length}</span></Chip>
          <Chip activo={filtro === "activos"} onClick={() => setFiltro("activos")}>Activos <span className="tabular-nums opacity-60">{conteo.activos}</span></Chip>
          <Chip activo={filtro === "inactivos"} onClick={() => setFiltro("inactivos")}>Inactivos <span className="tabular-nums opacity-60">{conteo.inactivos}</span></Chip>
          <Chip activo={filtro === "monitoreoc5"} onClick={() => setFiltro("monitoreoc5")}>De monitoreo <span className="tabular-nums opacity-60">{conteo.monitoreo}</span></Chip>
        </GrupoChips>
      </section>

      {error && <p className={mensajeError}>{error}</p>}
      {aviso && (
        <p className={`${mensajeExito} flex items-center justify-between gap-3`}>
          {aviso}
          <button type="button" onClick={() => setAviso(null)} aria-label="Cerrar aviso"><X className="h-4 w-4" /></button>
        </p>
      )}

      <TablaVidrio pie={filtrados.length > 0 ? <p className="border-t border-black/[0.06] px-4 py-2 text-[0.75rem] text-text/50">Mostrando <strong className="text-text/70">{filtrados.length}</strong> de {usuarios.length} usuarios</p> : undefined}>
        <thead>
          <tr>
            <Th>Usuario</Th>
            <Th className="w-[130px]">Estado</Th>
            <Th className="hidden w-[150px] md:table-cell">Origen</Th>
            <Th className="hidden w-[190px] lg:table-cell">Alta</Th>
            <Th className="w-[140px] text-right">Acciones</Th>
          </tr>
        </thead>
        <tbody>
          {!cargando && filtrados.length === 0 && (
            <tr>
              <td colSpan={5} className="px-4 py-16 text-center text-text/50">
                {usuarios.length ? "No hay usuarios con esos filtros." : "Aún no hay usuarios."}
              </td>
            </tr>
          )}
          {filtrados.map((u) => {
            const soyYo = u.id_usuario === yo?.id_usuario;
            return (
              <tr key={u.id_usuario} className={`group transition-colors hover:bg-white/45 ${u.activo ? "" : "opacity-60"}`}>
                <Td>
                  <div className="flex items-center gap-3">
                    <Avatar nombre={u.nombre} foto={u.foto} className="h-9 w-9 text-[0.85rem]" />
                    <div className="min-w-0">
                      <p className="truncate font-semibold" title={u.nombre}>
                        {u.nombre} {soyYo && <span className="ml-1 text-[0.7rem] font-medium text-guinda">(tú)</span>}
                      </p>
                      <p className="truncate font-mono text-[0.75rem] text-text/55">{u.usuario}</p>
                    </div>
                  </div>
                </Td>
                <Td>{u.activo ? <span className={badgeOk}>Activo</span> : <span className={badgePeligro}>Inactivo</span>}</Td>
                <Td className="hidden md:table-cell">
                  {u.origen === "monitoreoc5" ? <span className={badgeAcento}>Monitoreo</span> : <span className={badgeNeutro}>Este sistema</span>}
                </Td>
                <Td className="hidden text-[0.78rem] text-text/60 lg:table-cell">{fechaHora(u.creado_en)}</Td>
                <Td className="text-right">
                  <div className="inline-flex items-center gap-1">
                    <button type="button" onClick={() => setEditando(u)} className={botonAccion()} title="Editar / cambiar contraseña"><Pencil className="h-4 w-4" /></button>
                    {u.activo ? (
                      <button type="button" onClick={() => setDesactivando(u)} disabled={soyYo} className={`${botonAccion("peligro")} disabled:pointer-events-none disabled:opacity-30`} title={soyYo ? "No puedes desactivarte" : "Desactivar"}>
                        <Ban className="h-4 w-4" />
                      </button>
                    ) : (
                      <button type="button" onClick={() => reactivar(u)} className={botonAccion("guinda")} title="Reactivar"><RotateCcw className="h-4 w-4" /></button>
                    )}
                    <button type="button" onClick={() => setEliminando(u)} disabled={soyYo} className={`${botonAccion("peligro")} disabled:pointer-events-none disabled:opacity-30`} title={soyYo ? "No puedes eliminarte" : "Eliminar"}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </Td>
              </tr>
            );
          })}
        </tbody>
      </TablaVidrio>

      <ModalNuevoUsuario abierto={creando} onCerrar={() => setCreando(false)} onCreado={(u) => { setCreando(false); setAviso(`Usuario "${u.usuario}" creado.`); cargar(); }} />
      <ModalEditarUsuario
        usuario={editando}
        onCerrar={() => setEditando(null)}
        onGuardado={() => { setEditando(null); cargar(); }}
        onFoto={(u) => {
          // La foto se guarda al momento: se refleja en la tabla (y en el menú si soy yo).
          setUsuarios((l) => l.map((x) => (x.id_usuario === u.id_usuario ? u : x)));
          setEditando(u);
          if (u.id_usuario === yo?.id_usuario) actualizarSesion({ foto: u.foto });
        }}
      />
      <ModalImportar
        abierto={importando}
        onCerrar={() => setImportando(false)}
        onImportado={(r) => {
          setImportando(false);
          setAviso(
            `Carga terminada: ${r.creados} nuevo${r.creados === 1 ? "" : "s"}, ${r.actualizados} actualizado${r.actualizados === 1 ? "" : "s"}` +
              (r.omitidos.length ? `, ${r.omitidos.length} omitido${r.omitidos.length === 1 ? "" : "s"} por datos inválidos (${r.omitidos.join(", ")}).` : ".")
          );
          cargar();
        }}
      />
      <Confirmar
        usuario={desactivando}
        titulo="Desactivar usuario"
        pregunta="¿Desea desactivar a:"
        advertencia="Pierde el acceso al momento. Puedes reactivarlo cuando quieras."
        texto="Desactivar"
        accion={(u) => api.put(`/usuarios/${u.id_usuario}`, { activo: false })}
        onCancelar={() => setDesactivando(null)}
        onHecho={() => { setDesactivando(null); cargar(); }}
      />
      <Confirmar
        usuario={eliminando}
        titulo="Eliminar usuario"
        advertencia="Se borra definitivamente y pierde el acceso al momento. Si solo quieres quitarle el acceso por un tiempo, mejor desactívalo."
        texto="Eliminar"
        accion={(u) => api.delete(`/usuarios/${u.id_usuario}`)}
        onCancelar={() => setEliminando(null)}
        onHecho={() => { setEliminando(null); cargar(); }}
      />
    </main>
  );
}

/* ---------------- Piezas ---------------- */

function CampoPassword({ valor, onCambio, placeholder, requerido }: { valor: string; onCambio: (v: string) => void; placeholder?: string; requerido?: boolean }) {
  const [ver, setVer] = useState(false);
  return (
    <div className="relative">
      <input
        type={ver ? "text" : "password"}
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        placeholder={placeholder}
        required={requerido}
        minLength={valor || requerido ? 8 : undefined}
        maxLength={72}
        autoComplete="new-password"
        className={`${inputClase} w-full pr-10`}
      />
      <button type="button" onClick={() => setVer((v) => !v)} className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-text-dim hover:text-accent" aria-label={ver ? "Ocultar contraseña" : "Mostrar contraseña"}>
        {ver ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

function ModalNuevoUsuario({ abierto, onCerrar, onCreado }: { abierto: boolean; onCerrar: () => void; onCreado: (u: Usuario) => void }) {
  const [usuario, setUsuario] = useState("");
  const [nombre, setNombre] = useState("");
  const [password, setPassword] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!abierto) return;
    setUsuario(""); setNombre(""); setPassword(""); setError(null);
  }, [abierto]);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      const { data } = await api.post("/usuarios", { usuario: usuario.trim(), nombre: nombre.trim(), password });
      onCreado(data.data);
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal abierto={abierto} titulo="Nuevo usuario" onCerrar={onCerrar} bloqueado={guardando}>
      <form onSubmit={guardar}>
        <label className={etiquetaCampo}>Nombre</label>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={120} required placeholder="Ej. Juan Pérez" className={`${inputClase} w-full`} />
        <label className={`${etiquetaCampo} mt-3`}>Usuario (para iniciar sesión)</label>
        <input value={usuario} onChange={(e) => setUsuario(e.target.value)} maxLength={50} required pattern="[A-Za-z0-9._\-]{3,50}" title="De 3 a 50 caracteres: letras, números, punto, guion o guion bajo" autoComplete="off" placeholder="Ej. jperez" className={`${inputClase} w-full font-mono`} />
        <label className={`${etiquetaCampo} mt-3`}>Contraseña</label>
        <CampoPassword valor={password} onCambio={setPassword} placeholder="Mínimo 8 caracteres" requerido />
        {error && <p className={`mt-3 ${mensajeError}`}>{error}</p>}
        <div className={pieModal}>
          <button type="button" onClick={onCerrar} disabled={guardando} className={chipBoton}>Cancelar</button>
          <button type="submit" disabled={guardando} className={botonPrimario}>{guardando ? "Guardando…" : "Crear usuario"}</button>
        </div>
      </form>
    </Modal>
  );
}

function ModalEditarUsuario({ usuario, onCerrar, onGuardado, onFoto }: { usuario: Usuario | null; onCerrar: () => void; onGuardado: () => void; onFoto: (u: Usuario) => void }) {
  const [nombre, setNombre] = useState("");
  const [password, setPassword] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Solo al abrir otro usuario: cambiar la foto no debe borrar lo que ya se escribió.
  useEffect(() => {
    if (!usuario) return;
    setNombre(usuario.nombre); setPassword(""); setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usuario?.id_usuario]);

  async function cambiarFoto(foto: string | null) {
    if (!usuario) return;
    const { data } = await api.put(`/usuarios/${usuario.id_usuario}/foto`, { foto });
    onFoto(data.data);
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!usuario) return;
    setGuardando(true);
    setError(null);
    try {
      if (nombre.trim() !== usuario.nombre) await api.put(`/usuarios/${usuario.id_usuario}`, { nombre: nombre.trim() });
      if (password) await api.put(`/usuarios/${usuario.id_usuario}/password`, { password });
      onGuardado();
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Modal abierto={usuario !== null} titulo="Editar usuario" descripcion={usuario?.usuario} onCerrar={onCerrar} bloqueado={guardando}>
      <form onSubmit={guardar}>
        {usuario && <EditorFoto nombre={usuario.nombre} foto={usuario.foto} onCambio={cambiarFoto} />}
        <label className={`${etiquetaCampo} mt-4`}>Nombre</label>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={120} required className={`${inputClase} w-full`} />
        <label className={`${etiquetaCampo} mt-3`}>Nueva contraseña</label>
        <CampoPassword valor={password} onCambio={setPassword} placeholder="Déjala vacía para no cambiarla" />
        {usuario?.origen === "monitoreoc5" && (
          <p className={`mt-3 ${mensajeAviso}`}>
            Este usuario viene de monitoreo. Si lo vuelves a cargar desde allá, su nombre y contraseña se reemplazan por los de monitoreo.
          </p>
        )}
        {error && <p className={`mt-3 ${mensajeError}`}>{error}</p>}
        <div className={pieModal}>
          <button type="button" onClick={onCerrar} disabled={guardando} className={chipBoton}>Cancelar</button>
          <button type="submit" disabled={guardando || !nombre.trim()} className={botonPrimario}>{guardando ? "Guardando…" : "Guardar"}</button>
        </div>
      </form>
    </Modal>
  );
}

interface ResultadoImportacion { creados: number; actualizados: number; omitidos: string[] }

function ModalImportar({ abierto, onCerrar, onImportado }: { abierto: boolean; onCerrar: () => void; onImportado: (r: ResultadoImportacion) => void }) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [contenido, setContenido] = useState<{ formato?: string; exportado_en?: string; usuarios?: { usuario: string; nombre: string; apellido?: string | null; activo?: boolean }[] } | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!abierto) return;
    setArchivo(null); setContenido(null); setError(null);
  }, [abierto]);

  async function elegir(f: File | null) {
    setArchivo(f);
    setContenido(null);
    setError(null);
    if (!f) return;
    try {
      const json = JSON.parse(await f.text());
      if (json?.formato !== "c5i-usuarios" || !Array.isArray(json.usuarios)) {
        setError("Ese archivo no es una exportación de usuarios de monitoreo. En el Sistema de monitoreo ve a Gestión de usuarios → Exportar administradores.");
        return;
      }
      setContenido(json);
    } catch {
      setError("No se pudo leer el archivo: debe ser el .json que exporta el Sistema de monitoreo.");
    }
  }

  async function importar() {
    if (!contenido) return;
    setSubiendo(true);
    setError(null);
    try {
      const { data } = await api.post("/usuarios/importar", contenido);
      onImportado(data.data);
    } catch (err) {
      setError(mensajeDeError(err));
    } finally {
      setSubiendo(false);
    }
  }

  const lista = contenido?.usuarios ?? [];

  return (
    <Modal abierto={abierto} titulo="Cargar usuarios de monitoreo" descripcion="Administradores exportados desde el Sistema de monitoreo" onCerrar={onCerrar} tamano="ancho" bloqueado={subiendo}>
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); elegir(e.dataTransfer.files?.[0] ?? null); }}
        onClick={() => inputRef.current?.click()}
        className="flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-border px-4 py-4 transition-colors hover:border-guinda/50 hover:bg-guinda/[0.03]"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-guinda/10 text-guinda"><FileUp className="h-5 w-5" /></span>
        <div className="min-w-0 text-sm">
          <p className="truncate font-semibold">{archivo ? archivo.name : "Elige o arrastra el archivo"}</p>
          <p className="text-[0.78rem] text-text-dim">administradores-monitoreoc5-AAAA-MM-DD.json</p>
        </div>
        <input ref={inputRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { elegir(e.target.files?.[0] ?? null); e.target.value = ""; }} />
      </div>

      {contenido && (
        <div className="mt-4">
          <p className="text-sm">
            <strong className="tabular-nums">{lista.length}</strong> administrador{lista.length === 1 ? "" : "es"}
            {contenido.exportado_en && <span className="text-text-dim"> · exportado el {fechaHora(contenido.exportado_en)}</span>}
          </p>
          <ul className="mt-2 max-h-56 divide-y divide-border overflow-y-auto rounded-lg border border-border text-sm">
            {lista.map((u, i) => (
              <li key={`${u.usuario}-${i}`} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="min-w-0 truncate">
                  {[u.nombre, u.apellido].filter(Boolean).join(" ")} <span className="font-mono text-[0.78rem] text-text-dim">· {u.usuario}</span>
                </span>
                {u.activo === false && <span className={badgePeligro}>Inactivo</span>}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[0.78rem] text-text-dim">
            Entrarán con la <strong>misma contraseña que usan en monitoreo</strong>. Los que ya existan aquí con el mismo usuario se actualizan (nombre, contraseña y estado); los demás se crean. Nadie se borra.
          </p>
        </div>
      )}

      {error && <p className={`mt-4 ${mensajeError}`}>{error}</p>}
      <div className={pieModal}>
        <button type="button" onClick={onCerrar} disabled={subiendo} className={chipBoton}>Cancelar</button>
        <button type="button" onClick={importar} disabled={subiendo || !contenido || !lista.length} className={botonPrimario}>
          {subiendo ? "Cargando…" : `Cargar ${lista.length || ""} usuario${lista.length === 1 ? "" : "s"}`}
        </button>
      </div>
    </Modal>
  );
}

function Confirmar({ usuario, titulo, pregunta, advertencia, texto, accion, onCancelar, onHecho }: {
  usuario: Usuario | null;
  titulo: string;
  pregunta?: string;
  advertencia: string;
  texto: string;
  accion: (u: Usuario) => Promise<unknown>;
  onCancelar: () => void;
  onHecho: () => void;
}) {
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setError(null), [usuario]);

  async function confirmar() {
    if (!usuario) return;
    setProcesando(true);
    setError(null);
    try {
      await accion(usuario);
      onHecho();
    } catch (e) {
      setError(mensajeDeError(e));
    } finally {
      setProcesando(false);
    }
  }

  return (
    <DialogoConfirmar
      abierto={usuario !== null}
      nombre={usuario ? `${usuario.nombre} (${usuario.usuario})` : ""}
      titulo={titulo}
      pregunta={pregunta}
      advertencia={advertencia}
      textoConfirmar={texto}
      procesando={procesando}
      error={error}
      onConfirmar={confirmar}
      onCancelar={onCancelar}
    />
  );
}
