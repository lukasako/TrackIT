import type { Role } from "../../auth/roles";
import { getAssetAssignedUserId, loadDemoAssets } from "../assets/mockAssets";
import { loadAssignments } from "../assignments/assignmentStore";
import { loadRequests } from "../requests/requestStore";
import type { RequestStatus } from "../requests/types";
import { loadShipments } from "../shipments/shipmentStore";
import type { ShipmentStatus } from "../shipments/types";
import { loadUsers } from "../users/userStore";
import type { UserRecord } from "../users/types";

export const ACKNOWLEDGED_ALERTS_STORAGE_KEY = "track-it-alerts-acknowledged-demo-v1";

export type AlertSeverity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
export type AlertCategory = "ASSET" | "SHIPMENT" | "REQUEST" | "ASSIGNMENT";

export type AlertRecord = {
  id: string;
  category: AlertCategory;
  severity: AlertSeverity;
  title: string;
  description: string;
  reference: string;
  occurredAt: string;
  href: string;
  relatedUserId: string | null;
};

const FULL_ACCESS_ROLES: Role[] = ["ADMIN", "IT_SUPPORT", "HR"];
const OPEN_REQUEST_STATUSES: RequestStatus[] = ["SUBMITTED", "PENDING_APPROVAL", "APPROVED", "IN_PROGRESS", "WAITING_USER"];
const ACTIVE_SHIPMENT_STATUSES: ShipmentStatus[] = ["PENDING", "APPROVED", "PREPARING", "IN_TRANSIT"];

function hasAnyRole(roles: Role[], allowedRoles: Role[]): boolean {
  return roles.some((role) => allowedRoles.includes(role));
}

function elapsedDays(from: string, to: string): number {
  const start = Date.parse(`${from.slice(0, 10)}T00:00:00Z`);
  const end = Date.parse(`${to.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
  return Math.floor((end - start) / 86_400_000);
}

type AlertUser = Pick<UserRecord, "id" | "roles">;

function userScope(user: AlertUser, users: UserRecord[]): Set<string> {
  if (hasAnyRole(user.roles, FULL_ACCESS_ROLES)) return new Set(users.map((record) => record.id));
  if (user.roles.includes("MANAGER")) return new Set(users.filter((record) => record.managerId === user.id).map((record) => record.id));
  return new Set();
}

export function buildAlerts(user: AlertUser, today: string): AlertRecord[] {
  const users = loadUsers();
  const visibleUserIds = userScope(user, users);
  const fullAccess = hasAnyRole(user.roles, FULL_ACCESS_ROLES);
  const assets = loadDemoAssets();
  const assignments = loadAssignments();
  const requests = loadRequests();
  const shipments = loadShipments();
  const alerts: AlertRecord[] = [];
  const visibleAssets = assets.filter((asset) => {
    const assignedUserId = getAssetAssignedUserId(asset);
    return fullAccess || (assignedUserId !== null && visibleUserIds.has(assignedUserId));
  });
  const visibleAssignments = assignments.filter((assignment) => fullAccess || visibleUserIds.has(assignment.userId));
  const visibleRequests = requests.filter((request) => fullAccess || visibleUserIds.has(request.requesterId));
  const visibleShipments = shipments.filter((shipment) => fullAccess || visibleUserIds.has(shipment.recipientId));

  for (const asset of visibleAssets) {
    const assignedUserId = getAssetAssignedUserId(asset);
    const assignee = users.find((record) => record.id === assignedUserId);
    if (asset.status === "LOST") {
      alerts.push({ id: `asset-lost-${asset.id}`, category: "ASSET", severity: "CRITICAL", title: "Activo marcado como perdido", description: `${asset.name} (${asset.code}) requiere seguimiento y validación de su última ubicación registrada.`, reference: asset.code, occurredAt: asset.updatedAt, href: "/activos", relatedUserId: assignedUserId });
    }
    if (asset.condition === "POOR" && asset.status !== "LOST") {
      alerts.push({ id: `asset-condition-${asset.id}`, category: "ASSET", severity: "HIGH", title: "Activo en mal estado", description: `${asset.name} (${asset.code}) necesita revisión técnica antes de una nueva asignación.`, reference: asset.code, occurredAt: asset.updatedAt, href: "/activos", relatedUserId: assignedUserId });
    }
    if (assignee?.status === "INACTIVE" && asset.status === "ACTIVE") {
      alerts.push({ id: `asset-inactive-assignee-${asset.id}`, category: "ASSIGNMENT", severity: "HIGH", title: "Activo asignado a un usuario inactivo", description: `${asset.code} continúa vinculado a ${assignee.fullName}; verificá la devolución o reasignación del equipo.`, reference: asset.code, occurredAt: asset.updatedAt, href: "/asignaciones", relatedUserId: assignedUserId });
    }
  }

  for (const assignment of visibleAssignments) {
    const asset = assets.find((record) => record.id === assignment.assetId);
    if (assignment.status === "ACTIVE" && asset?.status === "INACTIVE") {
      alerts.push({ id: `assignment-inactive-asset-${assignment.id}`, category: "ASSIGNMENT", severity: "MEDIUM", title: "Asignación activa con activo inactivo", description: `${asset.code} figura inactivo, pero conserva una asignación abierta.`, reference: asset.code, occurredAt: assignment.assignedAt, href: "/asignaciones", relatedUserId: assignment.userId });
    }
  }

  for (const shipment of visibleShipments) {
    if (ACTIVE_SHIPMENT_STATUSES.includes(shipment.status) && shipment.estimatedDeliveryDate && shipment.estimatedDeliveryDate < today) {
      alerts.push({ id: `shipment-overdue-${shipment.id}`, category: "SHIPMENT", severity: "HIGH", title: "Envío fuera de fecha", description: `${shipment.code} tenía entrega estimada para ${shipment.estimatedDeliveryDate}. Confirmá el estado con el destinatario.`, reference: shipment.code, occurredAt: shipment.updatedAt, href: "/envios", relatedUserId: shipment.recipientId });
    } else if (["PENDING", "APPROVED", "PREPARING"].includes(shipment.status) && elapsedDays(shipment.createdAt, today) >= 3) {
      alerts.push({ id: `shipment-pending-${shipment.id}`, category: "SHIPMENT", severity: "MEDIUM", title: "Envío pendiente de gestión", description: `${shipment.code} lleva al menos tres días sin completar la preparación o entrega.`, reference: shipment.code, occurredAt: shipment.createdAt, href: "/envios", relatedUserId: shipment.recipientId });
    }
  }

  for (const request of visibleRequests) {
    if (!OPEN_REQUEST_STATUSES.includes(request.status)) continue;
    const requester = users.find((record) => record.id === request.requesterId);
    if (request.priority === "URGENT" || request.priority === "HIGH") {
      alerts.push({ id: `request-priority-${request.id}`, category: "REQUEST", severity: request.priority === "URGENT" ? "CRITICAL" : "HIGH", title: request.priority === "URGENT" ? "Solicitud urgente sin resolver" : "Solicitud de prioridad alta abierta", description: `${request.code}: ${request.title}. Solicitante: ${requester?.fullName ?? "Usuario no disponible"}.`, reference: request.code, occurredAt: request.updatedAt, href: "/solicitudes", relatedUserId: request.requesterId });
    }
    if (request.status === "PENDING_APPROVAL" && elapsedDays(request.createdAt, today) >= 2) {
      alerts.push({ id: `request-approval-${request.id}`, category: "REQUEST", severity: "MEDIUM", title: "Solicitud pendiente de aprobación", description: `${request.code} espera una decisión desde hace al menos dos días.`, reference: request.code, occurredAt: request.createdAt, href: "/solicitudes", relatedUserId: request.requesterId });
    }
  }

  return alerts.sort((a, b) => severityRank(b.severity) - severityRank(a.severity) || b.occurredAt.localeCompare(a.occurredAt));
}

function severityRank(severity: AlertSeverity): number {
  return { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 }[severity];
}

export function loadAcknowledgedAlertIds(): string[] {
  try {
    const stored = localStorage.getItem(ACKNOWLEDGED_ALERTS_STORAGE_KEY);
    if (!stored) return [];
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) && parsed.every((item) => typeof item === "string") ? parsed : [];
  } catch {
    return [];
  }
}

export function persistAcknowledgedAlertIds(ids: string[]): boolean {
  try {
    localStorage.setItem(ACKNOWLEDGED_ALERTS_STORAGE_KEY, JSON.stringify([...new Set(ids)]));
    return true;
  } catch {
    return false;
  }
}

export function getAlertCounts(alerts: AlertRecord[], acknowledgedIds: string[]) {
  const active = alerts.filter((alert) => !acknowledgedIds.includes(alert.id));
  return {
    total: alerts.length,
    active: active.length,
    critical: active.filter((alert) => alert.severity === "CRITICAL").length,
    high: active.filter((alert) => alert.severity === "HIGH").length,
  };
}

export function formatAlertDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Fecha no disponible";
  return new Intl.DateTimeFormat("es-AR", { dateStyle: "medium" }).format(date);
}

