import type { UserRecord } from "../users/types";
import { integrationPending } from "../integrationPending";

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

type AlertUser = Pick<UserRecord, "id" | "roles">;

export function buildAlerts(user: AlertUser, today: string): AlertRecord[] {
  void [user, today];
  return integrationPending();
}

export function loadAcknowledgedAlertIds(): string[] {
  return integrationPending();
}

export function persistAcknowledgedAlertIds(ids: string[]): boolean {
  void [ids];
  return integrationPending();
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
