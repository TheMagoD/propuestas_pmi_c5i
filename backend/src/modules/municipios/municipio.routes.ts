import { Router } from "express";
import { body, param, query } from "express-validator";
import { validate } from "../../middlewares/validate.middleware";
import { asyncHandler } from "../../utils/asyncHandler";
import * as limiteService from "./limite.service";
import * as municipioService from "./municipio.service";

const router = Router();

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    res.json({ ok: true, data: await municipioService.listarMunicipios() });
  })
);

// Los límites pesan ~3 MB. El navegador los guarda, pero pregunta cada vez
// si siguen siendo los mismos (ETag): si no cambiaron responde 304 sin
// volver a mandarlos; si se cargaron límites nuevos, manda los nuevos.
router.get(
  "/geojson",
  asyncHandler(async (req, res) => {
    const { version, cuerpo } = await municipioService.geojsonMunicipios();
    const etag = `"mun-${version}"`;
    res.set("Cache-Control", "private, no-cache");
    res.set("ETag", etag);
    if (req.headers["if-none-match"] === etag) {
      res.status(304).end();
      return;
    }
    res.type("application/json").send(cuerpo);
  })
);

/** ¿En qué municipio cae este punto? Lo usa el mapa al mover el cursor
 *  de una propuesta antes de confirmar. */
router.get(
  "/localizar",
  [query("lat").isFloat({ min: -90, max: 90 }), query("lon").isFloat({ min: -180, max: 180 })],
  validate,
  asyncHandler(async (req, res) => {
    const data = await municipioService.localizarMunicipio(
      Number(req.query.lat),
      Number(req.query.lon)
    );
    res.json({ ok: true, data });
  })
);

// Límite de PMI por municipio y año (lo captura el usuario a mano).
router.get(
  "/limites",
  [query("anio").isInt({ min: 2000, max: 2100 })],
  validate,
  asyncHandler(async (req, res) => {
    res.json({ ok: true, data: await limiteService.limitesDelAnio(Number(req.query.anio)) });
  })
);

router.put(
  "/:clave/limites/:anio",
  [
    param("clave").isString().isLength({ min: 1, max: 5 }),
    param("anio").isInt({ min: 2000, max: 2100 }),
    body("limite")
      .custom((v) => v === null || (Number.isInteger(v) && v >= 0 && v <= 100000))
      .withMessage("El límite debe ser un número entero de 0 en adelante (o vacío)"),
  ],
  validate,
  asyncHandler(async (req, res) => {
    const limite = await limiteService.guardarLimite(String(req.params.clave), Number(req.params.anio), req.body.limite);
    res.json({ ok: true, data: { limite } });
  })
);

export default router;
