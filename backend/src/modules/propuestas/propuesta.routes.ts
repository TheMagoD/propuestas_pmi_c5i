import { Router } from "express";
import { body, param, query } from "express-validator";
import { USUARIO } from "../../utils/usuario";
import { validate } from "../../middlewares/validate.middleware";
import { asyncHandler } from "../../utils/asyncHandler";
import { ApiError } from "../../utils/ApiError";
import { subidaArchivo } from "../../utils/subida";
import * as importacion from "./propuesta.importacion";
import * as servicio from "./propuesta.service";
import { exportarKmz } from "./propuesta.kmz";

/**
 * Propuestas de nuevos PMI: listar, crear, reubicar, anotar, cambiar estado
 * y eliminar. Sin roles: cualquiera que abra el sistema puede hacerlo todo.
 */
const router = Router();

const id = param("id").isInt({ min: 1 }).withMessage("Id inválido");
const lat = body("latitud").isFloat({ min: -90, max: 90 }).withMessage("Latitud inválida").toFloat();
const lon = body("longitud").isFloat({ min: -180, max: 180 }).withMessage("Longitud inválida").toFloat();
const nombre = body("nombre").isString().trim().isLength({ min: 1, max: 100 }).withMessage("El nombre es obligatorio (máx. 100)");
const descripcion = body("descripcion").optional({ nullable: true }).isString().trim().isLength({ max: 500 }).withMessage("La descripción no puede pasar de 500 caracteres");
const notaOpcional = body("nota").optional({ nullable: true }).isString().trim().isLength({ max: 1000 });
const conexion = [
  body("conexion").optional({ nullable: true }).isIn(servicio.CONEXIONES as unknown as string[]).withMessage("La conexión debe ser fibra o enlace"),
  body("sitio").optional({ nullable: true }).isObject().withMessage("Sitio inválido"),
  body("sitio.id_capa").if(body("sitio").exists({ values: "null" })).isInt({ min: 1 }).toInt(),
  body("sitio.indice").if(body("sitio").exists({ values: "null" })).isInt({ min: 0 }).toInt(),
];
const notaObligatoria =body("nota").isString().trim().isLength({ min: 3, max: 1000 }).withMessage("Escribe el motivo (de 3 a 1000 caracteres)");

router.get(
  "/",
  [query("estado").optional().isIn(servicio.ESTADOS as unknown as string[]), query("municipio").optional().isString()],
  validate,
  asyncHandler(async (req, res) => {
    const data = await servicio.listar({
      estado: req.query.estado as string | undefined,
      municipio: req.query.municipio as string | undefined,
      incluirEliminadas: req.query.eliminadas === "1",
    });
    res.json({ ok: true, data });
  })
);

router.get("/resumen", asyncHandler(async (_req, res) => res.json({ ok: true, data: await servicio.resumen() })));

// Antes de "/:id" para que "historial" no se tome como id.
router.get("/historial", asyncHandler(async (_req, res) => {
  res.json({ ok: true, data: await servicio.historialCompleto() });
}));

/** Todas las propuestas vigentes en un KMZ (estado, conexión, historial…) para archivarlas. */
router.get("/exportar/kmz", asyncHandler(async (_req, res) => {
  const { nombre, contenido, total } = await exportarKmz();
  res.setHeader("Content-Type", "application/vnd.google-earth.kmz");
  res.setHeader("Content-Disposition", `attachment; filename="${nombre}"`);
  res.setHeader("X-Total-Propuestas", String(total));
  res.setHeader("Access-Control-Expose-Headers", "Content-Disposition, X-Total-Propuestas");
  res.send(contenido);
}));

router.get("/:id", [id], validate, asyncHandler(async (req, res) => {
  res.json({ ok: true, data: await servicio.obtener(Number(req.params.id)) });
}));

router.get("/:id/historial", [id], validate, asyncHandler(async (req, res) => {
  res.json({ ok: true, data: await servicio.historial(Number(req.params.id)) });
}));

/** Carga masiva, paso 1: leer el archivo y enseñar qué se crearía (no guarda nada). */
router.post(
  "/importar/vista-previa",
  subidaArchivo.single("archivo"),
  asyncHandler(async (req, res) => {
    if (!req.file) throw new ApiError(400, "Falta el archivo (.kmz, .kml, .csv o .geojson)");
    res.json({ ok: true, data: await importacion.vistaPrevia(req.file.originalname, req.file.buffer) });
  })
);

/** Carga masiva, paso 2: crear los puntos que el usuario dejó marcados. */
router.post(
  "/importar",
  [
    body("archivo").isString().trim().isLength({ min: 1, max: 200 }),
    body("puntos").isArray({ min: 1, max: 2000 }).withMessage("No hay puntos para importar"),
    body("puntos.*.nombre").isString().trim().isLength({ min: 1, max: 100 }).withMessage("Cada propuesta necesita nombre (máx. 100)"),
    body("puntos.*.descripcion").optional({ nullable: true }).isString().isLength({ max: 500 }),
    body("puntos.*.latitud").isFloat({ min: -90, max: 90 }).toFloat(),
    body("puntos.*.longitud").isFloat({ min: -180, max: 180 }).toFloat(),
    body("puntos.*.estado").optional().isIn(servicio.ESTADOS as unknown as string[]).withMessage("Estado inválido"),
  ],
  validate,
  asyncHandler(async (req, res) => {
    const data = await importacion.importar(req.body.puntos, req.body.archivo, USUARIO);
    res.status(201).json({ ok: true, data });
  })
);

router.post(
  "/",
  [nombre, descripcion, lat, lon, notaOpcional, ...conexion],
  validate,
  asyncHandler(async (req, res) => {
    const data = await servicio.crear(req.body, USUARIO);
    res.status(201).json({ ok: true, data });
  })
);

/** Fibra o enlace (con el sitio). `conexion: null` la deja sin definir. */
router.patch(
  "/:id/conexion",
  [id, ...conexion],
  validate,
  asyncHandler(async (req, res) => {
    const data = await servicio.cambiarConexion(Number(req.params.id), req.body.conexion ?? null, req.body.sitio ?? null, USUARIO);
    res.json({ ok: true, data });
  })
);

router.put(
  "/:id",
  [id, nombre, descripcion],
  validate,
  asyncHandler(async (req, res) => {
    const data = await servicio.editar(Number(req.params.id), req.body.nombre, req.body.descripcion || null, USUARIO);
    res.json({ ok: true, data });
  })
);

router.patch(
  "/:id/ubicacion",
  [id, lat, lon, notaObligatoria],
  validate,
  asyncHandler(async (req, res) => {
    const data = await servicio.reubicar(Number(req.params.id), req.body.latitud, req.body.longitud, req.body.nota, USUARIO);
    res.json({ ok: true, data: data.propuesta, movimiento: data.movimiento });
  })
);

router.post(
  "/:id/notas",
  [id, notaObligatoria],
  validate,
  asyncHandler(async (req, res) => {
    const data = await servicio.agregarNota(Number(req.params.id), req.body.nota, USUARIO);
    res.status(201).json({ ok: true, data });
  })
);

router.patch(
  "/:id/estado",
  [id, body("estado").isIn(servicio.ESTADOS as unknown as string[]).withMessage("Estado inválido"), notaOpcional],
  validate,
  asyncHandler(async (req, res) => {
    const data = await servicio.cambiarEstado(Number(req.params.id), req.body.estado, req.body.nota || null, USUARIO);
    res.json({ ok: true, data });
  })
);

/**
 * Eliminar TODAS las propuestas. Exige `confirmacion: "ELIMINAR"` para que no
 * pase por un clic accidental o una llamada equivocada.
 */
router.delete(
  "/",
  [body("confirmacion").equals("ELIMINAR").withMessage("Escribe ELIMINAR para confirmar"), notaOpcional],
  validate,
  asyncHandler(async (req, res) => {
    res.json({ ok: true, data: await servicio.eliminarTodas(req.body.nota?.trim() || null, USUARIO) });
  })
);

/** Borra un registro del historial (no deshace el cambio; "Creada" no se borra). */
router.delete(
  "/:id/historial/:idHistorial",
  [id, param("idHistorial").isInt({ min: 1 }).withMessage("Registro inválido")],
  validate,
  asyncHandler(async (req, res) => {
    const data = await servicio.eliminarEvento(Number(req.params.id), Number(req.params.idHistorial));
    res.json({ ok: true, data });
  })
);

router.delete(
  "/:id",
  [id, notaOpcional],
  validate,
  asyncHandler(async (req, res) => {
    await servicio.eliminar(Number(req.params.id), req.body?.nota || null, USUARIO);
    res.json({ ok: true, data: null });
  })
);

export default router;
