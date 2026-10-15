import { Route, Routes } from "react-router";

import { ProtectedRoute, RoleGuard } from "./auth/ProtectedRoute";
import type { Role } from "./auth/roles";
import { AppLayout } from "./layout/AppLayout";
import { AccessDeniedPage } from "./pages/AccessDeniedPage";
import { DashboardPage } from "./pages/DashboardPage";
import { LoginPage } from "./pages/LoginPage";
import { ModulePlaceholder } from "./pages/ModulePlaceholder";
import AssetsPage from "./pages/AssetsPage";
import AssetCategoriesPage from "./pages/AssetCategoriesPage";

const ALL_ROLES: Role[] = ["ADMIN", "IT_SUPPORT", "HR", "MANAGER", "EMPLOYEE"];
const OPERATIONS_ROLES: Role[] = ["ADMIN", "IT_SUPPORT", "MANAGER"];
const SUPPORT_ROLES: Role[] = ["ADMIN", "IT_SUPPORT"];
const USER_ADMIN_ROLES: Role[] = ["ADMIN", "IT_SUPPORT", "HR"];

export default function App() {
  return (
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
              <RoleGuard allowedRoles={SUPPORT_ROLES}>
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
                <ModulePlaceholder
                  title="Gestión de usuarios"
                  description="Usuarios de la organización, responsables directos, estados y roles de acceso."
                />
              </RoleGuard>
            }
          />

          <Route
            path="asignaciones"
            element={
              <RoleGuard allowedRoles={SUPPORT_ROLES}>
                <ModulePlaceholder
                  title="Asignaciones"
                  description="Asignaciones actuales, devoluciones e historial de activos por persona."
                />
              </RoleGuard>
            }
          />

          <Route
            path="ciclo-empleado"
            element={
              <RoleGuard allowedRoles={USER_ADMIN_ROLES}>
                <ModulePlaceholder
                  title="Ingresos y egresos"
                  description="Seguimiento de incorporación y egreso de empleados, checklist y activos pendientes."
                />
              </RoleGuard>
            }
          />

          <Route
            path="envios"
            element={
              <RoleGuard allowedRoles={ALL_ROLES}>
                <ModulePlaceholder
                  title="Envíos"
                  description="Preparación, seguimiento por estados, entregas y retiros por oficina. La información detallada deberá filtrarse según el usuario autenticado."
                />
              </RoleGuard>
            }
          />

          <Route
            path="solicitudes"
            element={
              <RoleGuard allowedRoles={ALL_ROLES}>
                <ModulePlaceholder
                  title="Solicitudes IT"
                  description="Solicitudes de soporte y activos, aprobaciones, comentarios e historial de estados."
                />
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
            path="auditoria"
            element={
              <RoleGuard allowedRoles={SUPPORT_ROLES}>
                <ModulePlaceholder
                  title="Trazabilidad y auditoría"
                  description="Historial de acciones relevantes, cambios realizados y eventos de las entidades."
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
  );
}
