import type { ShipmentFormValues, ShipmentRecord, ShipmentStatus } from "./types";
import { integrationPending } from "../integrationPending";

export function loadShipments(): ShipmentRecord[] {
  return integrationPending();
}

export function persistShipments(shipments: ShipmentRecord[]): boolean {
  void [shipments];
  return integrationPending();
}

export function buildShipment(values: ShipmentFormValues, currentUserId: string, existing: ShipmentRecord[]): ShipmentRecord {
  void [values, currentUserId, existing];
  return integrationPending();
}

export function getNextShipmentStatuses(shipment: ShipmentRecord): ShipmentStatus[] {
  if (shipment.status === "PENDING") return ["APPROVED", "CANCELLED"];
  if (shipment.status === "APPROVED") return ["PREPARING", "CANCELLED"];
  if (shipment.status === "PREPARING") return shipment.deliveryMethod === "OFFICE_PICKUP" ? ["DELIVERED", "CANCELLED"] : ["IN_TRANSIT", "CANCELLED"];
  if (shipment.status === "IN_TRANSIT") return ["DELIVERED"];
  return [];
}

export function changeShipmentStatus(shipment: ShipmentRecord, status: ShipmentStatus): ShipmentRecord {
  void [shipment, status];
  return integrationPending();
}
