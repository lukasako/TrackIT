import type { EmployeeLifecycle, LifecycleFormValues, LifecycleTask, LifecycleType } from "./types";

export const LIFECYCLES_STORAGE_KEY = "track-it-employee-lifecycle-demo-v1";

const onboardingTasks = (): LifecycleTask[] => [
  { id: "account", title: "Validar datos del usuario", description: "Confirmar datos personales, área, puesto y responsable directo.", required: true, completed: false, completedAt: null },
  { id: "access", title: "Coordinar accesos", description: "Verificar que los accesos necesarios estén solicitados y documentados.", required: true, completed: false, completedAt: null },
  { id: "equipment", title: "Preparar equipamiento", description: "Confirmar disponibilidad y estado de los activos requeridos.", required: true, completed: false, completedAt: null },
  { id: "delivery", title: "Registrar entrega de activos", description: "Registrar la asignación de equipos desde el módulo de Asignaciones.", required: false, completed: false, completedAt: null },
  { id: "orientation", title: "Completar bienvenida y políticas", description: "Informar procedimientos internos y pautas de uso de activos.", required: false, completed: false, completedAt: null },
];

const offboardingTasks = (): LifecycleTask[] => [
  { id: "date", title: "Confirmar fecha de egreso", description: "Validar la fecha efectiva de salida con el responsable correspondiente.", required: true, completed: false, completedAt: null },
  { id: "assets", title: "Recuperar activos asignados", description: "Registrar la devolución de todos los activos desde el módulo de Asignaciones.", required: true, completed: false, completedAt: null },
  { id: "access", title: "Coordinar revocación de accesos", description: "Confirmar la baja de cuentas y permisos en los sistemas corporativos.", required: true, completed: false, completedAt: null },
  { id: "documentation", title: "Cerrar documentación", description: "Registrar la recepción de elementos y documentación pendiente.", required: false, completed: false, completedAt: null },
  { id: "confirmation", title: "Validar cierre con RR. HH.", description: "Confirmar que las tareas administrativas quedaron completadas.", required: true, completed: false, completedAt: null },
];

function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `lifecycle-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function isLifecycle(value: unknown): value is EmployeeLifecycle {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === "string" && typeof item.userId === "string" && (item.type === "ONBOARDING" || item.type === "OFFBOARDING") && typeof item.startDate === "string" && typeof item.targetDate === "string" && (item.status === "IN_PROGRESS" || item.status === "COMPLETED" || item.status === "CANCELLED") && typeof item.notes === "string" && Array.isArray(item.tasks) && typeof item.createdAt === "string" && typeof item.updatedAt === "string";
}

export function createLifecycleTasks(type: LifecycleType): LifecycleTask[] {
  return type === "ONBOARDING" ? onboardingTasks() : offboardingTasks();
}

export function loadLifecycles(): EmployeeLifecycle[] {
  try {
    const stored = localStorage.getItem(LIFECYCLES_STORAGE_KEY);
    if (!stored) return [];
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) && parsed.every(isLifecycle) ? parsed : [];
  } catch {
    return [];
  }
}

export function persistLifecycles(items: EmployeeLifecycle[]): boolean {
  try {
    localStorage.setItem(LIFECYCLES_STORAGE_KEY, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

export function buildLifecycle(values: LifecycleFormValues): EmployeeLifecycle {
  const timestamp = new Date().toISOString();
  return {
    id: createId(),
    userId: values.userId,
    type: values.type,
    startDate: values.startDate,
    targetDate: values.targetDate,
    status: "IN_PROGRESS",
    notes: values.notes.trim(),
    tasks: createLifecycleTasks(values.type),
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}
