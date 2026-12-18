import { Router } from "express";
import authRoutes, { authGuard } from "../modules/auth/auth.routes";
import capaRoutes from "../modules/capas/capa.routes";
import importacionRoutes from "../modules/importaciones/importacion.routes";
import incidentesRoutes from "../modules/incidentes/incidentes.routes";
import municipioRoutes from "../modules/municipios/municipio.routes";
import pmiRoutes from "../modules/pmi/pmi.routes";
import propuestaRoutes from "../modules/propuestas/propuesta.routes";
import trazoRoutes from "../modules/trazos/trazo.routes";
import usuarioRoutes from "../modules/usuarios/usuario.routes";

const router = Router();

// Login (público) y perfil. Todo lo que sigue exige sesión iniciada.
router.use("/auth", authRoutes);
router.use(authGuard);

// Límites municipales (INEGI) y "¿en qué municipio cae este punto?".
router.use("/municipios", municipioRoutes);
// PMI existentes, importados de monitoreoc5. Solo lectura + importar.
router.use("/pmi", pmiRoutes);
// Capas importadas: fibra óptica (KMZ), incidentes (KMZ/CSV) y otras.
router.use("/capas", capaRoutes);
// Propuestas de nuevos PMI con su historial completo.
router.use("/propuestas", propuestaRoutes);
// Trazos libres de fibra con su longitud en metros.
router.use("/trazos", trazoRoutes);
// Mapa de incidentes 066 / denuncias 089 (se importa el .html que lo trae).
router.use("/incidentes", incidentesRoutes);
// Quién puede entrar: alta manual o importados de monitoreoc5.
router.use("/usuarios", usuarioRoutes);
// Auditoría de archivos importados.
router.use("/importaciones", importacionRoutes);

export default router;
