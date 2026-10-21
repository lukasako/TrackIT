import type { RequestFormValues, RequestRecord, RequestStatus } from "./types";
import { loadUsers } from "../users/userStore";

export const REQUESTS_STORAGE_KEY = "track-it-requests-demo-v1";

function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `request-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function isRequestRecord(value: unknown): value is RequestRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return typeof record.id === "string" && typeof record.code === "string" && (record.type === "SUPPORT" || record.type === "ASSET") && typeof record.title === "string" && typeof record.description === "string" && typeof record.requesterId === "string" && typeof record.status === "string" && Array.isArray(record.requestedItems) && Array.isArray(record.comments) && typeof record.createdAt === "string";
}

function initialRequests(): RequestRecord[] {
  const users = loadUsers();
  const employee = users.find((user) => user.email === "empleado@trackit.demo");
  const support = users.find((user) => user.email === "soporte@trackit.demo");
  const manager = users.find((user) => user.email === "manager@trackit.demo");
  const now = new Date().toISOString();
  const records: RequestRecord[] = [];
  if (employee) {
    records.push({
      id: "demo-request-001",
      code: "SOL-0001",
      type: "SUPPORT",
      title: "Problemas de conexión VPN",
      description: "La conexión se interrumpe al intentar acceder a los recursos internos desde casa.",
      priority: "HIGH",
      status: "IN_PROGRESS",
      requesterId: employee.id,
      managerId: employee.managerId,
      assignedToId: support?.id ?? null,
      requestedItems: [],
      comments: [{ id: "demo-comment-001", authorId: support?.id ?? "system", body: "Estamos revisando la configuración de la conexión. ¿Podés confirmar si sucede en otra red?", createdAt: now }],
      rejectionReason: "",
      createdAt: now,
      updatedAt: now,
      resolvedAt: null,
    });
    records.push({
      id: "demo-request-002",
      code: "SOL-0002",
      type: "ASSET",
      title: "Solicitud de monitor adicional",
      description: "Necesito un segundo monitor para trabajar con documentación y herramientas de soporte.",
      priority: "MEDIUM",
      status: "PENDING_APPROVAL",
      requesterId: employee.id,
      managerId: employee.managerId,
      assignedToId: null,
      requestedItems: [{ id: "demo-item-001", category: "Monitor", description: "Monitor externo de 24 pulgadas", quantity: 1 }],
      comments: [],
      rejectionReason: "",
      createdAt: now,
      updatedAt: now,
      resolvedAt: null,
    });
  }
  if (manager) {
    records.push({
      id: "demo-request-003",
      code: "SOL-0003",
      type: "SUPPORT",
      title: "Instalación de herramienta de trabajo",
      description: "Necesito ayuda para instalar una herramienta aprobada por el área.",
      priority: "LOW",
      status: "SUBMITTED",
      requesterId: manager.id,
      managerId: null,
      assignedToId: null,
      requestedItems: [],
      comments: [],
      rejectionReason: "",
      createdAt: now,
      updatedAt: now,
      resolvedAt: null,
    });
  }
  return records;
}

export function loadRequests(): RequestRecord[] {
  try {
    const stored = localStorage.getItem(REQUESTS_STORAGE_KEY);
    if (!stored) {
      const seeded = initialRequests();
      persistRequests(seeded);
      return seeded;
    }
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) && parsed.every(isRequestRecord) ? parsed : initialRequests();
  } catch {
    return initialRequests();
  }
}

export function persistRequests(requests: RequestRecord[]): boolean {
  try {
    localStorage.setItem(REQUESTS_STORAGE_KEY, JSON.stringify(requests));
    return true;
  } catch {
    return false;
  }
}

export function buildRequest(values: RequestFormValues, requesterId: string, managerId: string | null, existing: RequestRecord[]): RequestRecord {
  const title = values.title.trim();
  const description = values.description.trim();
  if (!title || !description) throw new Error("Completá el título y la descripción.");
  if (values.type === "ASSET" && values.requestedItems.length === 0) throw new Error("Agregá al menos un artículo solicitado.");
  if (values.type === "ASSET" && !managerId) throw new Error("Tu usuario no tiene un responsable asignado. Contactá a Recursos Humanos para gestionar una solicitud de activos.");
  const items = values.type === "ASSET" ? values.requestedItems.map((item) => {
    if (!item.category.trim() || !item.description.trim() || !Number.isInteger(item.quantity) || item.quantity < 1) throw new Error("Completá la categoría, descripción y cantidad de cada artículo.");
    return { id: createId(), category: item.category.trim(), description: item.description.trim(), quantity: item.quantity };
  }) : [];
  const sequence = existing.reduce((max, item) => Math.max(max, Number(item.code.match(/(\d+)$/)?.[1] ?? 0)), 0) + 1;
  const now = new Date().toISOString();
  return {
    id: createId(),
    code: `SOL-${String(sequence).padStart(4, "0")}`,
    type: values.type,
    title,
    description,
    priority: values.priority,
    status: values.type === "ASSET" ? "PENDING_APPROVAL" : "SUBMITTED",
    requesterId,
    managerId: values.type === "ASSET" ? managerId : null,
    assignedToId: null,
    requestedItems: items,
    comments: [],
    rejectionReason: "",
    createdAt: now,
    updatedAt: now,
    resolvedAt: null,
  };
}

export function changeRequestStatus(request: RequestRecord, status: RequestStatus, rejectionReason = ""): RequestRecord {
  const allowed: Record<RequestStatus, RequestStatus[]> = {
    SUBMITTED: ["IN_PROGRESS", "CANCELLED"],
    PENDING_APPROVAL: ["APPROVED", "REJECTED", "CANCELLED"],
    APPROVED: ["IN_PROGRESS", "CANCELLED"],
    IN_PROGRESS: ["WAITING_USER", "RESOLVED", "CANCELLED"],
    WAITING_USER: ["IN_PROGRESS", "RESOLVED", "CANCELLED"],
    RESOLVED: ["IN_PROGRESS"],
    REJECTED: [],
    CANCELLED: [],
  };
  if (!allowed[request.status].includes(status)) throw new Error("La transición de estado no está permitida.");
  if (status === "REJECTED" && !rejectionReason.trim()) throw new Error("Indicá el motivo del rechazo.");
  const now = new Date().toISOString();
  return { ...request, status, rejectionReason: status === "REJECTED" ? rejectionReason.trim() : request.rejectionReason, updatedAt: now, resolvedAt: status === "RESOLVED" ? now : status === "IN_PROGRESS" ? null : request.resolvedAt };
}

export function addRequestComment(request: RequestRecord, authorId: string, body: string): RequestRecord {
  const text = body.trim();
  if (!text) throw new Error("Escribí un comentario antes de enviarlo.");
  const now = new Date().toISOString();
  return { ...request, comments: [...request.comments, { id: createId(), authorId, body: text, createdAt: now }], updatedAt: now };
}
