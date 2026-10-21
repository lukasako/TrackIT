
import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router";

import { ProtectedRoute, RoleGuard } from "./auth/ProtectedRoute";
import type { Role } from "./auth/roles";
import { AppLayout } from "./layout/AppLayout";
import { AccessDeniedPage } from "./pages/AccessDeniedPage";
import { DashboardPage } from "./pages/DashboardPage";
import { LoginPage } from "./pages/LoginPage";

const ModulePlaceholder = lazy(() =>
  import("./pages/ModulePlaceholder").then((module) => ({
    default: module.ModulePlaceholder,
  })),
);
const AssetsPage = lazy(() => import("./pages/AssetsPage"));
const AssetCategoriesPage = lazy(() => import("./pages/AssetCategoriesPage"));
const UsersPage = lazy(() => import("./pages/UsersPage"));
const AssignmentsPage = lazy(() => import("./pages/AssignmentsPage"));
const EmployeeLifecyclePage = lazy(() => import("./pages/EmployeeLifecyclePage"));
const ShipmentsPage = lazy(() => import("./pages/ShipmentsPage"));
const RequestsPage = lazy(() => import("./pages/RequestsPage"));

const ALL_ROLES: Role[] = ["ADMIN", "IT_SUPPORT", "HR", "MANAGER", "EMPLOYEE"];
const OPERATIONS_ROLES: Role[] = ["ADMIN", "IT_SUPPORT", "MANAGER"];
const SUPPORT_ROLES: Role[] = ["ADMIN", "IT_SUPPORT"];
const USER_ADMIN_ROLES: Role[] = ["ADMIN", "IT_SUPPORT", "HR"];
const ASSET_VIEW_ROLES: Role[] = ["ADMIN", "IT_SUPPORT", "HR", "MANAGER"];

function LoadingPage() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <div className="flex flex-col items-center gap-3" role="status" aria-live="polite">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-current border-r-transparent" />
        <p className="text-sm text-muted-foreground">Cargando módulo...</p>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<LoadingPage />}>
      <Routes>
        <Route path="/iniciar-sesion" element={<LoginPage />} />
        <Route path="/acceso-denegado" element={<AccessDeniedPage />} />

        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route
              index
              element={
                <RoleGuard allowedRoles={OPERATIONS_ROLES}>
                  <DashboardPage />
                </RoleGuard>
              }
            />

            <Route
              path="activos"
              element={
                <RoleGuard allowedRoles={ASSET_VIEW_ROLES}>
                  <AssetsPage />
                </RoleGuard>
              }
            />

            <Route
              path="categorias-activos"
              element={
                <RoleGuard allowedRoles={SUPPORT_ROLES}>
                  <AssetCategoriesPage />
                </RoleGuard>
              }
            />

            <Route
              path="usuarios"
              element={
                <RoleGuard allowedRoles={USER_ADMIN_ROLES}>
                  <UsersPage />
                </RoleGuard>
              }
            />

            <Route
              path="asignaciones"
              element={
                <RoleGuard allowedRoles={SUPPORT_ROLES}>
                  <AssignmentsPage />
                </RoleGuard>
              }
            />

            <Route
              path="ciclo-empleado"
              element={
                <RoleGuard allowedRoles={USER_ADMIN_ROLES}>
                  <EmployeeLifecyclePage />
                </RoleGuard>
              }
            />

            <Route
              path="envios"
              element={
                <RoleGuard allowedRoles={ALL_ROLES}>
                  <ShipmentsPage />
                </RoleGuard>
              }
            />

            <Route
              path="solicitudes"
              element={
                <RoleGuard allowedRoles={ALL_ROLES}>
                  <RequestsPage />
                </RoleGuard>
              }
            />

            <Route
              path="notificaciones"
              element={
                <RoleGuard allowedRoles={ALL_ROLES}>
                  <ModulePlaceholder
                    title="Notificaciones"
                    description="Avisos vinculados con solicitudes, envíos, activos y eventos del sistema."
                  />
                </RoleGuard>
              }
            />

            <Route
              path="alertas"
              element={
                <RoleGuard allowedRoles={OPERATIONS_ROLES}>
                  <ModulePlaceholder
                    title="Alertas operativas"
                    description="Seguimiento de devoluciones pendientes, stock bajo, renovaciones y entregas demoradas."
                  />
                </RoleGuard>
              }
            />

            <Route
              path="mapa"
              element={
                <RoleGuard allowedRoles={SUPPORT_ROLES}>
                  <ModulePlaceholder
                    title="Mapa de ubicaciones"
                    description="Visualización geográfica de las ubicaciones registradas de usuarios y activos asignados."
                  />
                </RoleGuard>
              }
            />

            <Route
              path="reportes"
              element={
                <RoleGuard allowedRoles={OPERATIONS_ROLES}>
                  <ModulePlaceholder
                    title="Reportes"
                    description="Consultas y exportación de inventario, asignaciones e indicadores operativos."
                  />
                </RoleGuard>
              }
            />

            <Route
              path="configuracion"
              element={
                <RoleGuard allowedRoles={["ADMIN"]}>
                  <ModulePlaceholder
                    title="Configuración"
                    description="Opciones generales de la plataforma y parámetros que correspondan al perfil autorizado."
                  />
                </RoleGuard>
              }
            />

            <Route
              path="*"
              element={
                <ModulePlaceholder
                  title="Página no encontrada"
                  description="La dirección ingresada no corresponde a una sección disponible."
                />
              }
            />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  );
}
