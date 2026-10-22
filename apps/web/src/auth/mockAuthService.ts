import type { AuthenticatedUser, Role } from "./roles";
import { DEFAULT_DEMO_PASSWORD, hasDemoPasswordOverride, verifyDemoPassword } from "./demoCredentials";
import { loadUsers } from "../features/users/userStore";

const DEMO_SESSION_KEY = "track-it-demo-account-id";

const demoAccounts = [
  { id: "demo-admin", label: "Administrador", email: "admin@trackit.demo", roles: ["ADMIN"] as Role[] },
  { id: "demo-support", label: "Soporte IT", email: "soporte@trackit.demo", roles: ["IT_SUPPORT"] as Role[] },
  { id: "demo-hr", label: "Recursos Humanos", email: "rrhh@trackit.demo", roles: ["HR"] as Role[] },
  { id: "demo-manager", label: "Manager", email: "manager@trackit.demo", roles: ["MANAGER"] as Role[] },
  { id: "demo-employee", label: "Empleado", email: "empleado@trackit.demo", roles: ["EMPLOYEE"] as Role[] },
];

export type DemoAccountOption = {
  id: string;
  label: string;
  email: string;
  password: string;
  roles: Role[];
};

function toAuthenticatedUser(record: ReturnType<typeof loadUsers>[number]): AuthenticatedUser {
  return {
    id: record.id,
    fullName: record.fullName,
    email: record.email,
    department: record.department,
    roles: [...record.roles],
  };
}

export function getDemoAccounts(): DemoAccountOption[] {
  const users = loadUsers();
  return users
    .filter((record) => record.status === "ACTIVE")
    .map((record) => ({
      id: record.id,
      label: demoAccounts.find((account) => account.id === record.id)?.label ?? record.fullName,
      email: record.email,
      password: hasDemoPasswordOverride(record.id) ? "" : DEFAULT_DEMO_PASSWORD,
      roles: [...record.roles],
    }));
}

export async function signInDemo(email: string, password: string): Promise<AuthenticatedUser> {
  const normalizedEmail = email.trim().toLowerCase();
  const record = loadUsers().find((candidate) => candidate.email.toLowerCase() === normalizedEmail);
  if (!record || record.status !== "ACTIVE" || !(await verifyDemoPassword(record.id, password))) {
    throw new Error("No pudimos validar el acceso. Revisá el correo y la contraseña.");
  }

  try {
    window.sessionStorage.setItem(DEMO_SESSION_KEY, record.id);
  } catch {
    return toAuthenticatedUser(record);
  }

  return toAuthenticatedUser(record);
}

export function restoreDemoSession(): AuthenticatedUser | null {
  try {
    const storedAccountId = window.sessionStorage.getItem(DEMO_SESSION_KEY);
    if (!storedAccountId) return null;
    const record = loadUsers().find((candidate) => candidate.id === storedAccountId && candidate.status === "ACTIVE");
    return record ? toAuthenticatedUser(record) : null;
  } catch {
    return null;
  }
}

export function signOutDemo(): void {
  try {
    window.sessionStorage.removeItem(DEMO_SESSION_KEY);
  } catch {
    return;
  }
}
