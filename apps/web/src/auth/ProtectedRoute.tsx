import type { ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router";

import { useAuth } from "./useAuth";
import type { Role } from "./roles";
import { hasAnyRole } from "./roles";

export function ProtectedRoute() {
  const { isAuthenticated } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/iniciar-sesion"
        replace
        state={{ from: location.pathname }}
      />
    );
  }

  return <Outlet />;
}

type RoleGuardProps = {
  allowedRoles: readonly Role[];
  children: ReactNode;
};

export function RoleGuard({ allowedRoles, children }: RoleGuardProps) {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to="/iniciar-sesion" replace />;
  }

  if (!hasAnyRole(user.roles, allowedRoles)) {
    return <Navigate to="/acceso-denegado" replace />;
  }

  return <>{children}</>;
}
