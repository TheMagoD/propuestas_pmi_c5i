import { Navigate, Route, Routes } from "react-router-dom";
import AppLayout from "./components/AppLayout";
import CapasPage from "./pages/capas/CapasPage";
import ImportarPmiPage from "./pages/importar/ImportarPmiPage";
import LoginPage from "./pages/LoginPage";
import MapaPage from "./pages/mapa/MapaPage";
import PmiPage from "./pages/pmi/PmiPage";
import PropuestasPage from "./pages/propuestas/PropuestasPage";
import UsuariosPage from "./pages/usuarios/UsuariosPage";
import { ProtectedRoute, SoloSinSesion } from "./routes/ProtectedRoute";

export default function App() {
  return (
    <Routes>
      <Route element={<SoloSinSesion />}>
        <Route path="/login" element={<LoginPage />} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/" element={<Navigate to="/mapa" replace />} />
          <Route path="/mapa" element={<MapaPage />} />
          <Route path="/propuestas" element={<PropuestasPage />} />
          <Route path="/pmi" element={<PmiPage />} />
          <Route path="/capas" element={<CapasPage />} />
          <Route path="/importar-pmi" element={<ImportarPmiPage />} />
          <Route path="/usuarios" element={<UsuariosPage />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/mapa" replace />} />
    </Routes>
  );
}
