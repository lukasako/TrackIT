import type { Role } from "../../auth/roles";
import type { UserRecord, UserFormValues } from "./types";

export const USERS_STORAGE_KEY = "track-it-users-demo-v1";

const now = new Date().toISOString();

const initialUsers: UserRecord[] = [
  {
    id: "demo-admin",
    fullName: "Alex Rivera",
    email: "admin@trackit.demo",
    phone: "+54 11 4000-1001",
    department: "Administración",
    position: "Administrador de plataforma",
    address: "Av. Centenario 123",
    city: "San Isidro",
    province: "Buenos Aires",
    managerId: null,
    roles: ["ADMIN"],
    status: "ACTIVE",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "demo-support",
    fullName: "Sofía Martínez",
    email: "soporte@trackit.demo",
    phone: "+54 11 4000-1002",
    department: "Tecnología",
    position: "Analista de soporte IT",
    address: "Calle Rivadavia 245",
    city: "Vicente López",
    province: "Buenos Aires",
    managerId: "demo-manager",
    roles: ["IT_SUPPORT"],
    status: "ACTIVE",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "demo-hr",
    fullName: "Camila Torres",
    email: "rrhh@trackit.demo",
    phone: "+54 11 4000-1003",
    department: "Recursos Humanos",
    position: "Analista de Recursos Humanos",
    address: "Belgrano 456",
    city: "San Isidro",
    province: "Buenos Aires",
    managerId: null,
    roles: ["HR"],
    status: "ACTIVE",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "demo-manager",
    fullName: "Diego Fernández",
    email: "manager@trackit.demo",
    phone: "+54 11 4000-1004",
    department: "Operaciones",
    position: "Responsable de Operaciones",
    address: "Maipú 789",
    city: "Olivos",
    province: "Buenos Aires",
    managerId: null,
    roles: ["MANAGER"],
    status: "ACTIVE",
    createdAt: now,
    updatedAt: now,
  },
  {
    id: "demo-employee",
    fullName: "Lucía Gómez",
    email: "empleado@trackit.demo",
    phone: "+54 11 4000-1005",
    department: "Comercial",
    position: "Ejecutiva comercial",
    address: "Italia 321",
    city: "Martínez",
    province: "Buenos Aires",
    managerId: "demo-manager",
    roles: ["EMPLOYEE"],
    status: "ACTIVE",
    createdAt: now,
    updatedAt: now,
  },
];

function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `user-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function isUserRecord(value: unknown): value is UserRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.fullName === "string" &&
    typeof record.email === "string" &&
    typeof record.phone === "string" &&
    typeof record.department === "string" &&
    typeof record.position === "string" &&
    typeof record.address === "string" &&
    typeof record.city === "string" &&
    typeof record.province === "string" &&
    (record.managerId === null || typeof record.managerId === "string") &&
    Array.isArray(record.roles) &&
    record.roles.every((role) => typeof role === "string") &&
    (record.status === "ACTIVE" || record.status === "INACTIVE") &&
    typeof record.createdAt === "string" &&
    typeof record.updatedAt === "string"
  );
}

export function loadUsers(): UserRecord[] {
  try {
    const stored = localStorage.getItem(USERS_STORAGE_KEY);
    if (!stored) {
      persistUsers(initialUsers);
      return initialUsers.map((user) => ({ ...user, roles: [...user.roles] }));
    }
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed) || !parsed.every(isUserRecord)) {
      return initialUsers.map((user) => ({ ...user, roles: [...user.roles] }));
    }
    return parsed as UserRecord[];
  } catch {
    return initialUsers.map((user) => ({ ...user, roles: [...user.roles] }));
  }
}

export function persistUsers(users: UserRecord[]): boolean {
  try {
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
    return true;
  } catch {
    return false;
  }
}

export function buildUserRecord(values: UserFormValues, current?: UserRecord): UserRecord {
  const timestamp = new Date().toISOString();
  return {
    id: current?.id ?? createId(),
    fullName: values.fullName.trim(),
    email: values.email.trim().toLowerCase(),
    phone: values.phone.trim(),
    department: values.department.trim(),
    position: values.position.trim(),
    address: values.address.trim(),
    city: values.city.trim(),
    province: values.province.trim(),
    managerId: values.managerId || null,
    roles: [...new Set(values.roles as Role[])],
    status: current?.status ?? "ACTIVE",
    createdAt: current?.createdAt ?? timestamp,
    updatedAt: timestamp,
  };
}

export function getInitialUserRecords(): UserRecord[] {
  return initialUsers.map((user) => ({ ...user, roles: [...user.roles] }));
}
