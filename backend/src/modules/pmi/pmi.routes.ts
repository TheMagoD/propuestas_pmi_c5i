import { Router } from "express";
import { USUARIO } from "../../utils/usuario";
import { asyncHandler } from "../../utils/asyncHandler";
import { subidaArchivo } from "../../utils/subida";
import { ApiError } from "../../utils/ApiError";
import { decodificarTexto } from "../../utils/texto";
import { convertirArchivo } from "../capas/conversion";
import * as pmiService from "./pmi.service";

const router = Router();

router.get(
  "/",
  asyncHandler(async (req, res) => {
    const todos = req.query.todos === "1";
    res.json({ ok: true, data: await pmiService.listar(!todos) });
  })
);

router.get(
  "/resumen",
  asyncHandler(async (_req, res) => {
    res.json({ ok: true, data: await pmiService.resumen() });
  })
);

/**
 * Importar PMI: la exportación de monitoreoc5 (.json) o un KMZ/KML con los
 * puntos. Sea cual sea, REEMPLAZA todos los PMI: queda solo la última carga.
 * También acepta el JSON directo en el cuerpo (sin archivo).
 */
router.post(
  "/importar",
  subidaArchivo.single("archivo"),
  asyncHandler(async (req, res) => {
    const nombre = req.file?.originalname ?? null;
    const ext = (nombre?.split(".").pop() ?? "").toLowerCase();

    if (req.file && (ext === "kmz" || ext === "kml")) {
      const { geojson } = await convertirArchivo(nombre!, req.file.buffer);
      const pmis = pmiService.desdeGeojson(geojson);
      const resumen = await pmiService.importar(
        pmis,
        { origen: "kmz", recibidos: pmis.length, sinCoordenadas: 0, exportadoEn: null },
        USUARIO,
        nombre
      );
      return res.status(201).json({ ok: true, data: resumen });
    }

    let cuerpo: unknown = req.body;
    if (req.file) {
      if (ext !== "json") throw new ApiError(400, "Sube la exportación de monitoreoc5 (.json) o un .kmz / .kml");
      try {
        cuerpo = JSON.parse(decodificarTexto(req.file.buffer));
      } catch {
        throw new ApiError(400, "El archivo no es un JSON válido");
      }
    }
    const archivo = pmiService.validarArchivo(cuerpo);
    const { pmis, sinCoordenadas } = pmiService.desdeExportacion(archivo);
    const resumen = await pmiService.importar(
      pmis,
      { origen: "monitoreoc5", recibidos: archivo.pmis.length, sinCoordenadas, exportadoEn: archivo.exportado_en },
      USUARIO,
      nombre
    );
    res.status(201).json({ ok: true, data: resumen });
  })
);

export default router;
