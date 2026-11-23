import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router";
import { ProtectedRoute, RoleGuard } from "./auth/ProtectedRoute";
import { getDefaultRoute } from "./auth/roles";
import { useAuth } from "./auth/useAuth";
import { AppLayout } from "./layout/AppLayout";
import { AccessDeniedPage } from "./pages/AccessDeniedPage";
import { PasswordRecoveryPage } from "./pages/PasswordRecoveryPage";
import { LoginPage } from "./pages/LoginPage";
import { NotFoundPage } from "./pages/NotFoundPage";
const AssetImportPage = lazy(() => import("./pages/AssetImportPage"));
const ReportsPage = lazy(() => import("./pages/ReportsPage"));
const MapLocationsPage = lazy(() => import("./pages/MapLocationsPage"));
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const UsersPage = lazy(() => import("./pages/UsersPage"));
const NotificationsPage = lazy(() => import("./pages/NotificationsPage"));
const AlertsPage = lazy(() => import("./pages/AlertsPage"));
const ShipmentsPage = lazy(() => import("./pages/ShipmentsPage"));
const RequestsPage = lazy(() => import("./pages/RequestsPage"));
const EmployeeLifecyclePage = lazy(() => import("./pages/EmployeeLifecyclePage"));
const AssignmentsPage = lazy(() => import("./pages/AssignmentsPage"));
const AssetsPage = lazy(() => import("./pages/AssetsPage"));
const AssetCategoriesPage = lazy(() => import("./pages/AssetCategoriesPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));
function Home() {
  const { user } = useAuth();
  const route = getDefaultRoute(user!.roles);
  return route === "/" ? <DashboardPage /> : <Navigate to={route} replace />;
}
export default function App() {
  return (
    <Suspense
      fallback={
        <p role="status" className="p-8">
          Cargando sección…
        </p>
      }
    >
      <Routes>
        <Route path="/iniciar-sesion" element={<LoginPage />} />
        <Route path="/restablecer-contrasena" element={<PasswordRecoveryPage />} />
        <Route path="/acceso-denegado" element={<AccessDeniedPage />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route index element={<Home />} />
            <Route
              path="usuarios"
              element={
                <RoleGuard
                  allowedRoles={["ADMIN", "IT_SUPPORT", "HR", "MANAGER"]}
                >
                  <UsersPage />
                </RoleGuard>
              }
            />
            <Route path="activos/importar" element={<RoleGuard allowedRoles={["ADMIN", "IT_SUPPORT"]}><AssetImportPage /></RoleGuard>} />
            <Route path="reportes" element={<RoleGuard allowedRoles={["ADMIN", "IT_SUPPORT", "HR", "MANAGER"]}><ReportsPage /></RoleGuard>} />
            <Route path="mapa" element={<RoleGuard allowedRoles={["ADMIN", "IT_SUPPORT", "HR", "MANAGER"]}><MapLocationsPage /></RoleGuard>} />
            <Route path="notificaciones" element={<NotificationsPage />} />
            <Route path="alertas" element={<RoleGuard allowedRoles={["ADMIN", "IT_SUPPORT", "HR", "MANAGER"]}><AlertsPage /></RoleGuard>} />
            <Route path="envios" element={<ShipmentsPage />} />
            <Route path="solicitudes" element={<RequestsPage />} />
            <Route path="ciclo-empleado" element={<RoleGuard allowedRoles={["ADMIN", "IT_SUPPORT", "HR", "MANAGER"]}><EmployeeLifecyclePage /></RoleGuard>} />
            <Route path="asignaciones" element={<RoleGuard allowedRoles={["ADMIN", "IT_SUPPORT"]}><AssignmentsPage /></RoleGuard>} />
            <Route path="activos" element={<RoleGuard allowedRoles={["ADMIN", "IT_SUPPORT", "HR", "MANAGER"]}><AssetsPage /></RoleGuard>} />
            <Route path="categorias-activos" element={<RoleGuard allowedRoles={["ADMIN", "IT_SUPPORT"]}><AssetCategoriesPage /></RoleGuard>} />
            <Route path="configuracion" element={<SettingsPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  );
}
