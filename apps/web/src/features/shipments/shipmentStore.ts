import { loadDemoAssets } from "../assets/mockAssets";
import { loadUsers } from "../users/userStore";
import type { DeliveryMethod, ShipmentFormValues, ShipmentRecord, ShipmentStatus, ShipmentType } from "./types";

export const SHIPMENTS_STORAGE_KEY = "track-it-shipments-demo-v1";

const initialShipments: ShipmentRecord[] = [
  {
    id: "demo-shipment-001",
    code: "ENV-2026-0001",
    type: "ONBOARDING",
    recipientId: "demo-employee",
    createdByUserId: "demo-support",
    assetIds: ["demo-asset-001", "demo-asset-004"],
    deliveryMethod: "SHIPMENT",
    destination: "Italia 321, Martínez, Buenos Aires",
    estimatedDeliveryDate: "2026-10-24",
    trackingNumber: "TRK-AR-204821",
    status: "IN_TRANSIT",
    notes: "Kit de ingreso. Coordinar entrega con el destinatario.",
    createdAt: "2026-10-14T13:00:00.000Z",
    updatedAt: "2026-10-18T15:30:00.000Z",
    deliveredAt: null,
  },
  {
    id: "demo-shipment-002",
    code: "ENV-2026-0002",
    type: "NEW_EQUIPMENT",
    recipientId: "demo-employee",
    createdByUserId: "demo-support",
    assetIds: ["demo-asset-003"],
    deliveryMethod: "OFFICE_PICKUP",
    destination: "Oficina Buenos Aires",
    estimatedDeliveryDate: "2026-10-16",
    trackingNumber: "",
    status: "DELIVERED",
    notes: "Retirado en oficina por el empleado.",
    createdAt: "2026-10-10T10:00:00.000Z",
    updatedAt: "2026-10-16T17:00:00.000Z",
    deliveredAt: "2026-10-16T17:00:00.000Z",
  },
  {
    id: "demo-shipment-003",
    code: "ENV-2026-0003",
    type: "EQUIPMENT_CHANGE",
    recipientId: "demo-support",
    createdByUserId: "demo-support",
    assetIds: ["demo-asset-002"],
    deliveryMethod: "SHIPMENT",
    destination: "Calle Rivadavia 245, Vicente López, Buenos Aires",
    estimatedDeliveryDate: "2026-10-28",
    trackingNumber: "",
    status: "PENDING",
    notes: "Reemplazo de equipo sujeto a aprobación.",
    createdAt: "2026-10-19T12:00:00.000Z",
    updatedAt: "2026-10-19T12:00:00.000Z",
    deliveredAt: null,
  },
];

function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `shipment-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function isShipment(value: unknown): value is ShipmentRecord {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === "string" && typeof item.code === "string" && typeof item.recipientId === "string" && typeof item.createdByUserId === "string" && Array.isArray(item.assetIds) && item.assetIds.every((id) => typeof id === "string") && typeof item.destination === "string" && typeof item.createdAt === "string" && typeof item.updatedAt === "string" && (item.deliveredAt === null || typeof item.deliveredAt === "string") && ["ONBOARDING", "EQUIPMENT_CHANGE", "NEW_EQUIPMENT", "OFFBOARDING"].includes(String(item.type)) && ["SHIPMENT", "OFFICE_PICKUP"].includes(String(item.deliveryMethod)) && ["PENDING", "APPROVED", "PREPARING", "IN_TRANSIT", "DELIVERED", "CANCELLED"].includes(String(item.status));
}

export function loadShipments(): ShipmentRecord[] {
  try {
    const stored = localStorage.getItem(SHIPMENTS_STORAGE_KEY);
    if (!stored) {
      localStorage.setItem(SHIPMENTS_STORAGE_KEY, JSON.stringify(initialShipments));
      return initialShipments;
    }
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed) || !parsed.every(isShipment)) return initialShipments;
    return parsed as ShipmentRecord[];
  } catch {
    return initialShipments;
  }
}

export function persistShipments(shipments: ShipmentRecord[]): boolean {
  try {
    localStorage.setItem(SHIPMENTS_STORAGE_KEY, JSON.stringify(shipments));
    return true;
  } catch {
    return false;
  }
}

export function buildShipment(values: ShipmentFormValues, currentUserId: string, existing: ShipmentRecord[]): ShipmentRecord {
  const users = loadUsers();
  const recipient = users.find((user) => user.id === values.recipientId && user.status === "ACTIVE");
  if (!recipient) throw new Error("Seleccioná un destinatario activo.");
  if (values.assetIds.length === 0) throw new Error("Seleccioná al menos un activo para el envío.");
  const assets = loadDemoAssets();
  for (const assetId of values.assetIds) {
    const asset = assets.find((item) => item.id === assetId);
    if (!asset || asset.status !== "ACTIVE" || asset.assignedUserId) throw new Error("Uno de los activos seleccionados ya no está disponible.");
    const shipmentHasAsset = existing.some((shipment) => shipment.status !== "DELIVERED" && shipment.status !== "CANCELLED" && shipment.assetIds.includes(assetId));
    if (shipmentHasAsset) throw new Error("Uno de los activos seleccionados ya está incluido en un envío pendiente.");
  }
  const destination = values.deliveryMethod === "OFFICE_PICKUP" ? "Oficina de la empresa" : [recipient.address, recipient.city, recipient.province].filter(Boolean).join(", ");
  const timestamp = new Date().toISOString();
  const year = new Date().getFullYear();
  const sequence = existing.filter((shipment) => shipment.code.includes(String(year))).length + 1;
  return {
    id: createId(),
    code: `ENV-${year}-${String(sequence).padStart(4, "0")}`,
    type: values.type as ShipmentType,
    recipientId: recipient.id,
    createdByUserId: currentUserId,
    assetIds: [...values.assetIds],
    deliveryMethod: values.deliveryMethod as DeliveryMethod,
    destination,
    estimatedDeliveryDate: values.estimatedDeliveryDate,
    trackingNumber: values.deliveryMethod === "SHIPMENT" ? values.trackingNumber.trim() : "",
    status: "PENDING",
    notes: values.notes.trim(),
    createdAt: timestamp,
    updatedAt: timestamp,
    deliveredAt: null,
  };
}

export function getNextShipmentStatuses(shipment: ShipmentRecord): ShipmentStatus[] {
  if (shipment.status === "PENDING") return ["APPROVED", "CANCELLED"];
  if (shipment.status === "APPROVED") return ["PREPARING", "CANCELLED"];
  if (shipment.status === "PREPARING") return shipment.deliveryMethod === "OFFICE_PICKUP" ? ["DELIVERED", "CANCELLED"] : ["IN_TRANSIT", "CANCELLED"];
  if (shipment.status === "IN_TRANSIT") return ["DELIVERED"];
  return [];
}

export function changeShipmentStatus(shipment: ShipmentRecord, status: ShipmentStatus): ShipmentRecord {
  if (!getNextShipmentStatuses(shipment).includes(status)) throw new Error("La transición de estado no está permitida.");
  const timestamp = new Date().toISOString();
  return { ...shipment, status, updatedAt: timestamp, deliveredAt: status === "DELIVERED" ? timestamp : shipment.deliveredAt };
}
