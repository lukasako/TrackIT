import type { AuthenticatedUser, Role } from "./roles";

/**
 * AUTENTICACIÓN FICTICIA PARA PROTOTIPO.
 *
 * Este servicio existe solo para poder construir y probar el frontend antes
 * de tener la API Kotlin/Spring Security. No valida credenciales en un servidor
 * y no debe considerarse un mecanismo de seguridad real.
 *
 * Al integrar el backend, reemplazar estas funciones por llamadas a la API.
 */

const DEMO_SESSION_KEY = "track-it-demo-account-id";
const DEMO_PASSWORD = "TrackIT2026!";

type DemoAccount = {
  id: string;
  label: string;
  email: string;
  password: string;
  user: AuthenticatedUser;
};

const demoAccounts: DemoAccount[] = [
  {
    id: "demo-admin",
    label: "Administrador",
    email: "admin@trackit.demo",
    password: DEMO_PASSWORD,
    user: {
      id: "demo-admin",
      fullName: "Alex Rivera",
      email: "admin@trackit.demo",
      department: "Administración",
      roles: ["ADMIN"],
    },
  },
  {
    id: "demo-support",
    label: "Soporte IT",
    email: "soporte@trackit.demo",
    password: DEMO_PASSWORD,
    user: {
      id: "demo-support",
      fullName: "Sofía Martínez",
      email: "soporte@trackit.demo",
      department: "Tecnología",
      roles: ["IT_SUPPORT"],
    },
  },
  {
    id: "demo-hr",
    label: "Recursos Humanos",
    email: "rrhh@trackit.demo",
    password: DEMO_PASSWORD,
    user: {
      id: "demo-hr",
      fullName: "Camila Torres",
      email: "rrhh@trackit.demo",
      department: "Recursos Humanos",
      roles: ["HR"],
    },
  },
  {
    id: "demo-manager",
    label: "Manager",
    email: "manager@trackit.demo",
    password: DEMO_PASSWORD,
    user: {
      id: "demo-manager",
      fullName: "Diego Fernández",
      email: "manager@trackit.demo",
      department: "Operaciones",
      roles: ["MANAGER"],
    },
  },
  {
    id: "demo-employee",
    label: "Empleado",
    email: "empleado@trackit.demo",
    password: DEMO_PASSWORD,
    user: {
      id: "demo-employee",
      fullName: "Lucía Gómez",
      email: "empleado@trackit.demo",
      department: "Comercial",
      roles: ["EMPLOYEE"],
    },
  },
];

export type DemoAccountOption = {
  id: string;
  label: string;
  email: string;
  password: string;
  roles: Role[];
};

export function getDemoAccounts(): DemoAccountOption[] {
  return demoAccounts.map((account) => ({
    id: account.id,
    label: account.label,
    email: account.email,
    password: account.password,
    roles: [...account.user.roles],
  }));
}

export function signInDemo(email: string, password: string): AuthenticatedUser {
  const normalizedEmail = email.trim().toLowerCase();
  const account = demoAccounts.find(
    (candidate) =>
      candidate.email.toLowerCase() === normalizedEmail &&
      candidate.password === password,
  );

  if (!account) {
    // Mensaje genérico: no se distingue entre correo inexistente y clave incorrecta.
    throw new Error("No pudimos validar el acceso. Revisá el correo y la contraseña.");
  }

  try {
    // Solo se guarda el identificador de cuenta de prueba, nunca una contraseña ni JWT.
    // El valor sigue siendo manipulable desde el navegador: es únicamente una demo.
    window.sessionStorage.setItem(DEMO_SESSION_KEY, account.id);
  } catch {
    // Si el almacenamiento está bloqueado, la sesión sigue funcionando en memoria.
  }

  return { ...account.user, roles: [...account.user.roles] };
}

export function restoreDemoSession(): AuthenticatedUser | null {
  try {
    const storedAccountId = window.sessionStorage.getItem(DEMO_SESSION_KEY);
    const account = demoAccounts.find(({ id }) => id === storedAccountId);

    return account
      ? { ...account.user, roles: [...account.user.roles] }
      : null;
  } catch {
    return null;
  }
}

export function signOutDemo(): void {
  try {
    window.sessionStorage.removeItem(DEMO_SESSION_KEY);
  } catch {
    // La sesión en memoria igualmente se elimina desde AuthContext.
  }
}
