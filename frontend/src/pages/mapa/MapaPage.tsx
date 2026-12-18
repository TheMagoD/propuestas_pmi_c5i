import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FeatureCollection } from "geojson";
import L from "leaflet";
import { useSearchParams } from "react-router-dom";
import { MapContainer, TileLayer, useMap } from "react-leaflet";
import api, { mensajeDeError } from "../../api/axios";
import { mensajeError } from "../../lib/estilos";
import {
  CENTRO_OAXACA, SIN_MUNICIPIO, Visibilidad, ZOOM_INICIAL, contarPorMunicipio, guardarVisibilidad, leerVisibilidad, mapaBase, metrosDeLinea,
} from "../../lib/mapa";
import { fibraMasCercana, lineasDeCapa, lineasDeTrazos } from "../../lib/fibra";
import type { Capa, CapaConSitios, MapaIncidentes, PmiBase, Propuesta, SitioEnlace, Trazo } from "../../types";
import { ElegirSitioContexto } from "../../components/ElegirSitioContexto";
import { cargarSitios } from "../../components/SelectorConexion";
import { BarraElegirSitio, CapaElegirSitio } from "./ElegirSitio";
import { CapaIncidentes, PanelIncidentes, guardarVisIncidentes, leerVisIncidentes, type VisIncidentes } from "./incidentes";
import {
  CapaCalor, CapaEnlaces, CapaGeoJson,CapaMunicipios, CapaPmis, CapaPropuestas, CapaTrazos, CapturaClic, ContornoMunicipio, Encuadrar, MarcadorTemporal, PinFantasma,
  MarcaDestino, TrazoEnCurso, VolarA,
} from "./capas";
import { ModalGuardarTrazo, ModalNuevaPropuesta, ModalReubicar } from "./modales";
import PanelCapas, { Herramienta } from "./PanelCapas";
import PanelPropuesta from "./PanelPropuesta";
import PanelTrazo from "./PanelTrazo";
import ResumenMunicipio from "./ResumenMunicipio";

/**
 * Pantalla principal. Todo lo que el usuario ve y hace pasa por aquí:
 * capas (PMI, propuestas, fibra, calor, municipios, trazos), herramientas
 * (nueva propuesta, reubicar, trazar) y los paneles de detalle.
 */
/**
 * Avisa a Leaflet cuando su contenedor cambia de tamaño (carga inicial, menú lateral,
 * ventana, zoom del navegador). Sin esto calcula con el ancho viejo y deja una franja gris.
 */
function AjustarTamano() {
  const map = useMap();
  useEffect(() => {
    const contenedor = map.getContainer();
    let cuadro = 0;
    const obs = new ResizeObserver(() => {
      cancelAnimationFrame(cuadro);
      cuadro = requestAnimationFrame(() => map.invalidateSize({ pan: false }));
    });
    obs.observe(contenedor);
    return () => {
      cancelAnimationFrame(cuadro);
      obs.disconnect();
    };
  }, [map]);
  return null;
}

export default function MapaPage() {
  const [params, setParams] = useSearchParams();

  const [pmis, setPmis] = useState<PmiBase[]>([]);
  const [propuestas, setPropuestas] = useState<Propuesta[]>([]);
  const [trazos, setTrazos] = useState<Trazo[]>([]);
  const [capas, setCapas] = useState<Capa[]>([]);
  const [geojsonCapas, setGeojsonCapas] = useState<Record<number, FeatureCollection>>({});
  const [geojsonMunicipios, setGeojsonMunicipios] = useState<FeatureCollection | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [visibilidad, setVisibilidad] = useState<Visibilidad>(() => ({
    base: "calles", pmi: true, propuestas: true, trazos: true, municipios: false, capas: {}, ...leerVisibilidad(),
  }));
  const base = mapaBase(visibilidad.base);
  // Estados de propuesta a mostrar; lista vacía = todas.
  const [filtroEstado, setFiltroEstado] = useState<string[]>([]);
  const [filtroMunicipio, setFiltroMunicipio] = useState<string | null>(null);
  const [herramienta, setHerramienta] = useState<Herramienta>("ninguna");
  const [seleccionada, setSeleccionada] = useState<number | null>(null);
  const [trazoSeleccionado, setTrazoSeleccionado] = useState<Trazo | null>(null);
  const [destino, setDestino] = useState<{ lat: number; lon: number; zoom?: number; n: number } | null>(null);
  /** Marca que late sobre el PMI/propuesta al que se llevó al usuario. */
  const [marca, setMarca] = useState<{ lat: number; lon: number; titulo: string; subtitulo?: string } | null>(null);
  const quitarMarca = useCallback(() => setMarca(null), []);

  // Estado de las herramientas.
  const [puntoNuevo, setPuntoNuevo] = useState<{ lat: number; lon: number } | null>(null);
  const [puntoReubicacion, setPuntoReubicacion] = useState<{ lat: number; lon: number } | null>(null);
  const [puntosTrazo, setPuntosTrazo] = useState<[number, number][]>([]);
  const [trazoPorGuardar, setTrazoPorGuardar] = useState<[number, number][] | null>(null);

  /* ---------- Carga inicial ---------- */
  useEffect(() => {
    Promise.all([api.get("/pmi"), api.get("/propuestas"), api.get("/trazos"), api.get("/capas")])
      .then(([p, pr, t, c]) => {
        setPmis(p.data.data);
        setPropuestas(pr.data.data);
        setTrazos(t.data.data);
        setCapas(c.data.data);
      })
      .catch((e) => setError(mensajeDeError(e, "No se pudo cargar el mapa")));
  }, []);

  // ?propuesta=ID desde la lista: seleccionar y volar.
  useEffect(() => {
    const id = Number(params.get("propuesta"));
    if (!id || !propuestas.length) return;
    const p = propuestas.find((x) => x.id_propuesta === id);
    if (p) {
      setSeleccionada(id);
      setDestino({ lat: p.latitud, lon: p.longitud, zoom: 17, n: Date.now() });
      setMarca({ lat: p.latitud, lon: p.longitud, titulo: `Propuesta ${p.clave}`, subtitulo: p.nombre });
      setVisibilidad((v) => (v.propuestas ? v : { ...v, propuestas: true }));
    }
    params.delete("propuesta");
    setParams(params, { replace: true });
  }, [params, propuestas, setParams]);

  useEffect(() => guardarVisibilidad(visibilidad), [visibilidad]);

  // Mapa de incidentes (066 / 089): se pide aparte porque pesa ~700 KB.
  const [incidentes, setIncidentes] = useState<MapaIncidentes | null>(null);
  const [cargandoIncidentes, setCargandoIncidentes] = useState(true);
  const [visIncidentes, setVisIncidentes] = useState<VisIncidentes>(leerVisIncidentes);
  useEffect(() => guardarVisIncidentes(visIncidentes), [visIncidentes]);
  const cargarIncidentes = useCallback(() => {
    setCargandoIncidentes(true);
    api
      .get("/incidentes")
      .then((r) => setIncidentes(r.data.data))
      .catch((e) => setError(mensajeDeError(e, "No se pudo cargar el mapa de incidentes")))
      .finally(() => setCargandoIncidentes(false));
  }, []);
  useEffect(cargarIncidentes, [cargarIncidentes]);

  /* ---------- Escoger en el mapa el sitio de un enlace ---------- */
  // Lo pide el selector de conexión (desde una ventana); la ventana se oculta
  // mientras tanto y la promesa le devuelve el sitio elegido (o null).
  const [eligiendo, setEligiendo] = useState<{
    capas: CapaConSitios[];
    idCapa: number;
    origen: { lat: number; lon: number };
    actual: SitioEnlace | null;
    resolver: (s: SitioEnlace | null) => void;
  } | null>(null);

  const elegirSitio = useCallback(
    (idCapa: number | null, origen: { lat: number; lon: number }, actual: SitioEnlace | null) =>
      cargarSitios().then((capas) => {
        if (!capas.length) throw new Error("No hay capas con sitios para escoger");
        const id = capas.some((c) => c.id_capa === idCapa) ? idCapa! : capas[0].id_capa;
        return new Promise<SitioEnlace | null>((resolver) => setEligiendo({ capas, idCapa: id, origen, actual, resolver }));
      }),
    []
  );

  const terminarEleccion = useCallback((s: SitioEnlace | null) => {
    setEligiendo((e) => {
      e?.resolver(s);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!eligiendo) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && terminarEleccion(null);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [eligiendo, terminarEleccion]);

  const contextoElegir = useMemo(() => ({ elegir: elegirSitio, activo: eligiendo !== null }), [elegirSitio, eligiendo]);

  // ?pmi=ID desde la sección PMI: volar al poste.
  useEffect(() => {
    const id = Number(params.get("pmi"));
    if (!id || !pmis.length) return;
    const p = pmis.find((x) => x.id_pmi_base === id);
    if (p) {
      setDestino({ lat: p.latitud, lon: p.longitud, zoom: 17, n: Date.now() });
      setMarca({ lat: p.latitud, lon: p.longitud, titulo: `PMI ${p.clave}`, subtitulo: p.nombre ?? undefined });
      // Si los PMI estaban apagados, se prenden para que se vea el poste.
      setVisibilidad((v) => (v.pmi ? v : { ...v, pmi: true }));
    }
    params.delete("pmi");
    setParams(params, { replace: true });
  }, [params, pmis, setParams]);

  // Las capas importadas se descargan la primera vez que se necesitan
  // (una sola petición por capa aunque varias cosas la pidan a la vez).
  const pidiendo = useRef(new Set<number>());
  const pedirCapa = useCallback((id: number) => {
    if (pidiendo.current.has(id)) return;
    pidiendo.current.add(id);
    api
      .get(`/capas/${id}/geojson`)
      .then((r) => setGeojsonCapas((g) => ({ ...g, [id]: r.data.data })))
      .catch((e) => {
        pidiendo.current.delete(id);
        setError(mensajeDeError(e));
      });
  }, []);

  useEffect(() => {
    for (const c of capas) {
      const visible = visibilidad.capas[c.id_capa] ?? c.visible;
      if (visible && !geojsonCapas[c.id_capa]) pedirCapa(c.id_capa);
    }
  }, [capas, visibilidad.capas, geojsonCapas, pedirCapa]);

  // Para medir a la fibra hacen falta todas las capas de fibra, aunque estén apagadas.
  const necesitaFibra = seleccionada !== null;
  useEffect(() => {
    if (!necesitaFibra) return;
    for (const c of capas) if (c.tipo === "fibra" && !geojsonCapas[c.id_capa]) pedirCapa(c.id_capa);
  }, [necesitaFibra, capas, geojsonCapas, pedirCapa]);

  // Los límites también se necesitan para resaltar el municipio filtrado.
  useEffect(() => {
    if ((visibilidad.municipios || filtroMunicipio) && !geojsonMunicipios) {
      api.get("/municipios/geojson").then((r) => setGeojsonMunicipios(r.data.data)).catch((e) => setError(mensajeDeError(e)));
    }
  }, [visibilidad.municipios, filtroMunicipio, geojsonMunicipios]);

  /* ---------- Derivados ---------- */
  const enMunicipio = useCallback(
    (clave: string | null) => !filtroMunicipio || (clave ?? SIN_MUNICIPIO) === filtroMunicipio,
    [filtroMunicipio]
  );
  const pmisVisibles = useMemo(() => pmis.filter((p) => enMunicipio(p.municipio_clave)), [pmis, enMunicipio]);
  const propuestasDelMunicipio = useMemo(
    () => propuestas.filter((p) => enMunicipio(p.municipio_clave)),
    [propuestas, enMunicipio]
  );
  const propuestasVisibles = useMemo(
    () => (filtroEstado.length ? propuestasDelMunicipio.filter((p) => filtroEstado.includes(p.estado)) : propuestasDelMunicipio),
    [propuestasDelMunicipio, filtroEstado]
  );
  const municipiosConCamaras = useMemo(() => contarPorMunicipio(pmis, propuestas), [pmis, propuestas]);
  // Para encuadrar al filtrar: la caja del municipio completo (en cuanto llegan
  // los límites) más sus cámaras; mientras tanto, solo las cámaras.
  const puntosDelMunicipio = useMemo<[number, number][]>(() => {
    const camaras: [number, number][] = [...pmisVisibles, ...propuestasDelMunicipio].map((x) => [x.latitud, x.longitud]);
    const f = filtroMunicipio && geojsonMunicipios?.features.find((x) => x.properties?.clave_inegi === filtroMunicipio);
    if (!f) return camaras;
    const caja = L.geoJSON(f).getBounds();
    return [[caja.getSouth(), caja.getWest()], [caja.getNorth(), caja.getEast()], ...camaras];
  }, [pmisVisibles, propuestasDelMunicipio, filtroMunicipio, geojsonMunicipios]);
  const propuestaSeleccionada = propuestas.find((p) => p.id_propuesta === seleccionada) ?? null;
  const metrosTrazo = useMemo(() => metrosDeLinea(puntosTrazo), [puntosTrazo]);

  // Todas las líneas de fibra conocidas: capas importadas tipo "fibra" + trazos propios.
  const lineasFibra = useMemo(
    () => [
      ...capas.filter((c) => c.tipo === "fibra" && geojsonCapas[c.id_capa]).flatMap((c) => lineasDeCapa(geojsonCapas[c.id_capa], c.nombre, c.color)),
      ...lineasDeTrazos(trazos),
    ],
    [capas, geojsonCapas, trazos]
  );
  const fibraDePropuesta = useMemo(
    () => (propuestaSeleccionada ? fibraMasCercana(propuestaSeleccionada.latitud, propuestaSeleccionada.longitud, lineasFibra) : null),
    [propuestaSeleccionada, lineasFibra]
  );
  // La distancia a la fibra solo se muestra como dato en el panel de la propuesta (ya no se traza en el mapa).
  const midiendoFibra = capas.some((c) => c.tipo === "fibra" && !geojsonCapas[c.id_capa]);

  // Posición anterior de la propuesta que se está mirando (pin fantasma, solo visual).
  const [fantasma, setFantasma] = useState<{ lat: number; lon: number; etiqueta: string; id: number } | null>(null);
  useEffect(() => setFantasma(null), [seleccionada]);

  /** Quita el pin fantasma y regresa el mapa a donde está hoy la propuesta. */
  function ocultarFantasma() {
    if (!fantasma) return;
    setFantasma(null);
    if (propuestaSeleccionada) setDestino({ lat: propuestaSeleccionada.latitud, lon: propuestaSeleccionada.longitud, n: Date.now() });
  }

  /* ---------- Acciones ---------- */
  const irA = useCallback((lat: number, lon: number, idPropuesta?: number, m?: { titulo: string; subtitulo?: string }) => {
    setDestino({ lat, lon, n: Date.now() });
    setMarca(m ? { lat, lon, ...m } : null);
    if (idPropuesta) {
      setSeleccionada(idPropuesta);
      setTrazoSeleccionado(null);
    }
  }, []);

  function cambiarHerramienta(h: Herramienta) {
    setHerramienta(h);
    if (h !== "trazar") setPuntosTrazo([]);
    if (h !== "reubicar") setPuntoReubicacion(null);
    if (h === "trazar") {
      setSeleccionada(null);
      setTrazoSeleccionado(null);
    }
  }

  function clicEnMapa(lat: number, lon: number) {
    if (herramienta === "nueva") setPuntoNuevo({ lat, lon });
    else if (herramienta === "reubicar" && seleccionada) setPuntoReubicacion({ lat, lon });
  }

  function reemplazar(p: Propuesta) {
    setPropuestas((lista) => lista.map((x) => (x.id_propuesta === p.id_propuesta ? p : x)));
  }

  const deshacerPuntoTrazo = useCallback(() => setPuntosTrazo((p) => p.slice(0, -1)), []);

  /** Mientras se traza, clic en una cámara (propuesta o PMI) agrega un punto exactamente sobre ella. */
  function conectarA(p: { latitud: number; longitud: number }) {
    setPuntosTrazo((pts) => {
      const ultimo = pts[pts.length - 1];
      if (ultimo && ultimo[0] === p.latitud && ultimo[1] === p.longitud) return pts;
      return [...pts, [p.latitud, p.longitud]];
    });
  }

  const seleccionar = (id: number) => {
    if (herramienta === "trazar") {
      const p = propuestas.find((x) => x.id_propuesta === id);
      return p && conectarA(p);
    }
    if (herramienta === "reubicar" && id !== seleccionada) return;
    setSeleccionada(id);
    setTrazoSeleccionado(null);
  };

  function clicEnPmi(p: PmiBase) {
    if (herramienta === "trazar") conectarA(p);
  }

  const nombreMunicipio = filtroMunicipio ? municipiosConCamaras.find((m) => m.clave === filtroMunicipio)?.nombre ?? "Municipio" : null;
  const resumenMunicipio = nombreMunicipio ? (
    <ResumenMunicipio
      nombre={nombreMunicipio}
      pmis={pmisVisibles.length}
      propuestas={propuestasDelMunicipio}
      filtroEstado={filtroEstado}
      onFiltroEstado={setFiltroEstado}
      onQuitar={() => setFiltroMunicipio(null)}
    />
  ) : null;

  const claseCursor = herramienta === "nueva" || herramienta === "trazar" || herramienta === "reubicar" ? "cursor-crosshair" : "";

  return (
    <ElegirSitioContexto.Provider value={contextoElegir}>
    <main className={`relative h-full w-full ${claseCursor}`}>
      <MapContainer center={CENTRO_OAXACA} zoom={ZOOM_INICIAL} preferCanvas className="h-full w-full" zoomControl={false}>
        {/* key: la atribución no se actualiza en caliente, así que se recrea la capa al cambiar de mapa base. */}
        {/* keepBuffer: conserva/precarga más mosaicos alrededor de lo visible para que no queden huecos grises. */}
        <TileLayer key={base.id} url={base.url} attribution={base.atribucion} maxNativeZoom={base.maxNativeZoom} maxZoom={19} keepBuffer={6} />
        <AjustarTamano />
        <VolarA destino={destino} />
        {marca && <MarcaDestino key={`${marca.lat},${marca.lon},${marca.titulo}`} {...marca} onQuitar={quitarMarca} />}

        {visibilidad.municipios && geojsonMunicipios && <CapaMunicipios datos={geojsonMunicipios} />}

        {capas.map((c) => {
          const visible = visibilidad.capas[c.id_capa] ?? c.visible;
          const datos = geojsonCapas[c.id_capa];
          if (!visible || !datos) return null;
          if (c.tipo === "incidentes") return <CapaCalor key={c.id_capa} datos={datos} />;
          return <CapaGeoJson key={c.id_capa} id={c.id_capa} datos={datos} color={c.color} icono={c.icono} />;
        })}

        {incidentes && visIncidentes.mostrar && (
          <CapaIncidentes mapa={incidentes} vis={visIncidentes} interactivo={herramienta === "ninguna"} />
        )}

        {filtroMunicipio && filtroMunicipio !== SIN_MUNICIPIO && geojsonMunicipios && (
          <ContornoMunicipio datos={geojsonMunicipios} clave={filtroMunicipio} />
        )}
        <Encuadrar puntos={puntosDelMunicipio} clave={filtroMunicipio ? `${filtroMunicipio}|${geojsonMunicipios ? "limite" : "camaras"}` : null} />

        {visibilidad.pmi && <CapaPmis pmis={pmisVisibles} onClic={clicEnPmi} resaltado={base.id !== "calles"} />}
        {fantasma && propuestaSeleccionada && (
          <PinFantasma lat={fantasma.lat} lon={fantasma.lon} etiqueta={fantasma.etiqueta} actual={[propuestaSeleccionada.latitud, propuestaSeleccionada.longitud]} />
        )}
        {herramienta === "ninguna" && fantasma && (
          <CapturaClic onClic={ocultarFantasma} />
        )}
        {visibilidad.trazos && <CapaTrazos trazos={trazos} onSeleccionar={(t) => { if (herramienta === "ninguna") { setTrazoSeleccionado(t); setSeleccionada(null); } }} />}
        {visibilidad.propuestas && <CapaEnlaces propuestas={propuestasVisibles} seleccionada={herramienta === "ninguna" ? seleccionada : null} />}
        {visibilidad.propuestas && (
          <CapaPropuestas
            propuestas={propuestasVisibles}
            seleccionada={seleccionada}
            arrastrableId={herramienta === "reubicar" ? seleccionada : null}
            onSeleccionar={seleccionar}
            onArrastrada={(_id, lat, lon) => setPuntoReubicacion({ lat, lon })}
          />
        )}

        {(herramienta === "nueva" || herramienta === "reubicar") && !eligiendo && <CapturaClic onClic={clicEnMapa} />}
        {eligiendo && (
          <CapaElegirSitio
            capa={eligiendo.capas.find((c) => c.id_capa === eligiendo.idCapa)!}
            origen={eligiendo.origen}
            actual={eligiendo.actual}
            onElegir={terminarEleccion}
          />
        )}
        {herramienta === "trazar" && (
          <TrazoEnCurso
            puntos={puntosTrazo}
            onAgregar={(lat, lon) => setPuntosTrazo((p) => [...p, [lat, lon]])}
            onMoverVertice={(i, lat, lon) => setPuntosTrazo((p) => p.map((x, j) => (j === i ? [lat, lon] : x)))}
            onTerminar={() => puntosTrazo.length >= 2 && setTrazoPorGuardar(puntosTrazo)}
            onDeshacer={deshacerPuntoTrazo}
          />
        )}
        {puntoNuevo && <MarcadorTemporal lat={puntoNuevo.lat} lon={puntoNuevo.lon} etiqueta="Nueva propuesta" />}
        {puntoReubicacion && propuestaSeleccionada && (
          <MarcadorTemporal lat={puntoReubicacion.lat} lon={puntoReubicacion.lon} estado={propuestaSeleccionada.estado} etiqueta="Nueva ubicación" />
        )}
      </MapContainer>

      {eligiendo && (
        <BarraElegirSitio
          capas={eligiendo.capas}
          idCapa={eligiendo.idCapa}
          onCapa={(id) => setEligiendo((e) => (e ? { ...e, idCapa: id } : e))}
          onCancelar={() => terminarEleccion(null)}
        />
      )}

      {/* En pantallas chicas el resumen del municipio va abajo al centro. */}
      {resumenMunicipio && (
        <div className="pointer-events-none absolute inset-x-0 bottom-4 z-[500] flex justify-center px-3 md:hidden">{resumenMunicipio}</div>
      )}

      {/* Paneles flotantes */}
      <div className="pointer-events-none absolute inset-0 z-[500] flex items-start justify-between gap-3 p-3 sm:p-4 transition-[padding] duration-300 lg:pl-[calc(var(--margen-menu)+4px)]">
        {/* Columna izquierda: capas/herramientas y, aparte, incidentes. Cada uno se pliega. */}
        <div className="flex max-h-full min-h-0 shrink-0 flex-col gap-3">
        <PanelCapas
          visibilidad={visibilidad}
          onVisibilidad={setVisibilidad}
          capas={capas}
          conteos={{ pmi: pmisVisibles.length, propuestas: propuestasDelMunicipio.length, trazos: trazos.length }}
          filtroEstado={filtroEstado}
          onFiltroEstado={setFiltroEstado}
          municipios={municipiosConCamaras}
          filtroMunicipio={filtroMunicipio}
          onFiltroMunicipio={(m) => {
            setFiltroMunicipio(m);
            // Si la propuesta abierta queda fuera del filtro, se cierra su panel.
            const sel = propuestas.find((x) => x.id_propuesta === seleccionada);
            if (m && sel && (sel.municipio_clave ?? SIN_MUNICIPIO) !== m) setSeleccionada(null);
          }}
          herramienta={herramienta}
          onHerramienta={cambiarHerramienta}
          pmis={pmis}
          propuestas={propuestas}
          onIrA={irA}
          puntosTrazo={puntosTrazo.length}
          metrosTrazo={metrosTrazo}
          onTerminarTrazo={() => setTrazoPorGuardar(puntosTrazo)}
          onDeshacerTrazo={deshacerPuntoTrazo}
          onCancelarTrazo={() => cambiarHerramienta("ninguna")}
        />
        <PanelIncidentes
          mapa={incidentes}
          cargando={cargandoIncidentes}
          vis={visIncidentes}
          onVis={setVisIncidentes}
          onRecargar={cargarIncidentes}
          capasCalor={capas.filter((c) => c.tipo === "incidentes")}
          capaVisible={(c) => visibilidad.capas[c.id_capa] ?? c.visible}
          onCapa={(id, x) => setVisibilidad((v) => ({ ...v, capas: { ...v.capas, [id]: x } }))}
        />
        </div>

        {/* Resumen del municipio filtrado: ocupa el hueco entre los dos paneles, arriba al centro. */}
        <div className="hidden min-w-0 flex-1 justify-center md:flex">
          {resumenMunicipio}
        </div>

        <div className="flex h-full min-h-0 flex-col items-end gap-3">
          {error && <p className={`pointer-events-auto ${mensajeError}`}>{error}</p>}
          {propuestaSeleccionada && herramienta !== "reubicar" && (
            <PanelPropuesta
              propuesta={propuestaSeleccionada}
              onCerrar={() => setSeleccionada(null)}
              onReubicar={() => cambiarHerramienta("reubicar")}
              onActualizada={reemplazar}
              onEliminada={(id) => {
                setPropuestas((l) => l.filter((x) => x.id_propuesta !== id));
                setSeleccionada(null);
              }}
              fibra={fibraDePropuesta}
              midiendoFibra={midiendoFibra}
              posicionVista={fantasma?.id ?? null}
              onVerPosicion={(lat, lon, etiqueta, id) => {
                setDestino({ lat, lon, zoom: 18, n: Date.now() });
                setFantasma({ lat, lon, etiqueta, id });
              }}
              onOcultarPosicion={ocultarFantasma}
            />
          )}
          {trazoSeleccionado && (
            <PanelTrazo
              trazo={trazoSeleccionado}
              onCerrar={() => setTrazoSeleccionado(null)}
              onEliminado={(id) => {
                setTrazos((l) => l.filter((t) => t.id_trazo !== id));
                setTrazoSeleccionado(null);
              }}
            />
          )}
        </div>
      </div>

      {/* Modales */}
      <ModalNuevaPropuesta
        punto={puntoNuevo}
        pmis={pmis}
        onCerrar={() => setPuntoNuevo(null)}
        onCreada={(p) => {
          setPropuestas((l) => [p, ...l]);
          setPuntoNuevo(null);
          cambiarHerramienta("ninguna");
          setSeleccionada(p.id_propuesta);
        }}
      />
      <ModalReubicar
        propuesta={herramienta === "reubicar" ? propuestaSeleccionada : null}
        destino={puntoReubicacion}
        onCerrar={() => setPuntoReubicacion(null)}
        onReubicada={(p) => {
          reemplazar(p);
          setPuntoReubicacion(null);
          cambiarHerramienta("ninguna");
          setSeleccionada(p.id_propuesta);
        }}
      />
      <ModalGuardarTrazo
        puntos={trazoPorGuardar}
        metrosTrazo={trazoPorGuardar ? metrosDeLinea(trazoPorGuardar) : 0}
        onCerrar={() => setTrazoPorGuardar(null)}
        onGuardado={(t) => {
          setTrazos((l) => [t, ...l]);
          setTrazoPorGuardar(null);
          cambiarHerramienta("ninguna");
          setTrazoSeleccionado(t);
        }}
      />
    </main>
    </ElegirSitioContexto.Provider>
  );
}
