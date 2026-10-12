export const ROLE_LABELS = {
  ADMIN: "Administrador",
  IT_SUPPORT: "Soporte IT",
  HR: "Recursos Humanos",
  MANAGER: "Manager",
  EMPLOYEE: "Empleado",
} as const;

export type Role = keyof typeof ROLE_LABELS;

export type AuthenticatedUser = {
  id: string;
  fullName: string;
  email: string;
  department: string;
  roles: Role[];
};

export function hasAnyRole(
  userRoles: readonly Role[],
  allowedRoles: readonly Role[],
): boolean {
  return userRoles.some((role) => allowedRoles.includes(role));
}

export function getDefaultRoute(roles: readonly Role[]): string {
  if (hasAnyRole(roles, ["ADMIN", "IT_SUPPORT", "MANAGER"])) {
    return "/";
  }

  if (roles.includes("HR")) {
    return "/ciclo-empleado";
  }

  return "/solicitudes";
}
