import { Route, Routes } from "react-router";

import { AppLayout } from "./layout/AppLayout";
import { DashboardPage } from "./pages/DashboardPage";
import { ModulePlaceholder } from "./pages/ModulePlaceholder";

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<DashboardPage />} />

        <Route
          path="activos"
          element={
            <ModulePlaceholder
              title="Gestión de activos"
              description="Inventario corporativo, categorías, estados, condiciones y documentación de equipos."
            />
          }
        />

        <Route
          path="usuarios"
          element={
            <ModulePlaceholder
              title="Gestión de usuarios"
              description="Usuarios de la organización, responsables directos, estados y roles de acceso."
            />
          }
        />

        <Route
          path="asignaciones"
          element={
            <ModulePlaceholder
              title="Asignaciones"
              description="Asignaciones actuales, devoluciones e historial de activos por persona."
            />
          }
        />

        <Route
          path="ciclo-empleado"
          element={
            <ModulePlaceholder
              title="Ingresos y egresos"
              description="Seguimiento de incorporación y egreso de empleados, checklist y activos pendientes."
            />
          }
        />

        <Route
          path="envios"
          element={
            <ModulePlaceholder
              title="Envíos"
              description="Preparación, seguimiento por estados, entregas y retiros por oficina."
            />
          }
        />

        <Route
          path="solicitudes"
          element={
            <ModulePlaceholder
              title="Solicitudes IT"
              description="Solicitudes de soporte y activos, aprobaciones, comentarios e historial de estados."
            />
          }
        />

        <Route
          path="notificaciones"
          element={
            <ModulePlaceholder
              title="Notificaciones"
              description="Avisos vinculados con solicitudes, envíos, activos y eventos del sistema."
            />
          }
        />

        <Route
          path="alertas"
          element={
            <ModulePlaceholder
              title="Alertas operativas"
              description="Seguimiento de devoluciones pendientes, stock bajo, renovaciones y entregas demoradas."
            />
          }
        />

        <Route
          path="mapa"
          element={
            <ModulePlaceholder
              title="Mapa de ubicaciones"
              description="Visualización geográfica de las ubicaciones registradas de usuarios y activos asignados."
            />
          }
        />

        <Route
          path="reportes"
          element={
            <ModulePlaceholder
              title="Reportes"
              description="Consultas y exportación de inventario, asignaciones e indicadores operativos."
            />
          }
        />

        <Route
          path="auditoria"
          element={
            <ModulePlaceholder
              title="Trazabilidad y auditoría"
              description="Historial de acciones relevantes, cambios realizados y eventos de las entidades."
            />
          }
        />

        <Route
          path="configuracion"
          element={
            <ModulePlaceholder
              title="Configuración"
              description="Opciones generales de la plataforma y parámetros que correspondan al perfil autorizado."
            />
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
    </Routes>
  );
}