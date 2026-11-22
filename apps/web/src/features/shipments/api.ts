import type { AssetCondition } from '../assets/types';
import type { DeliveryMethod, ShipmentDirection, ShipmentPurpose, ShipmentStatus } from './types';
export type ShipmentLocation = { id: string; name: string; type: 'HOME' | 'OFFICE' | 'WAREHOUSE'; country: string; province: string; city: string; address: string; postalCode: string | null };
export type ShipmentSummary = { id: string; code: string; recipientId: string; recipientName: string; createdByUserId: string; purpose: ShipmentPurpose; direction: ShipmentDirection; deliveryMethod: DeliveryMethod; status: ShipmentStatus; originLocationId: string; destinationLocationId: string; destination: string; requestId: string | null; assetIds: string[]; assetCount: number; receivedAssetCount: number; pendingAssetCount: number; expectedDeliveryDate: string | null; trackingNumber: string | null; notes: string | null; createdAt: string; updatedAt: string; deliveredAt: string | null };
export type ShipmentLine = { id: string; assetId: string; code: string; name: string; model: string; received: boolean; receivedCondition: AssetCondition | null; receiptId: string | null };
export type ShipmentDetail = ShipmentSummary & { origin: ShipmentLocation; destinationLocation: ShipmentLocation; lifecycleIds: string[]; assets: ShipmentLine[] };
export type Receipt = { id: string; shipmentId: string; receivedAt: string; recordedByUserId: string; notes: string | null; items: { id: string; shipmentAssetId: string; assetId: string; condition: AssetCondition; notes: string | null }[] };
export const purposeLabels: Record<ShipmentPurpose, string> = { ONBOARDING: 'Ingreso de empleado', ASSET_CHANGE: 'Cambio de equipamiento', NEW_ASSET: 'Equipamiento nuevo', EXTRA_ASSET: 'Equipamiento adicional', OFFBOARDING: 'Egreso de empleado' };
export const methodLabels: Record<DeliveryMethod, string> = { SHIPMENT: 'Envío a domicilio', OFFICE_PICKUP: 'Retiro o devolución en oficina' };
export const directionLabels: Record<ShipmentDirection, string> = { OUTBOUND: 'Entrega', RETURN: 'Devolución' };
export const statusLabels: Record<ShipmentStatus, string> = { PENDING: 'Pendiente', APPROVED: 'Aprobado', PREPARING: 'En preparación', IN_TRANSIT: 'En tránsito', PARTIALLY_DELIVERED: 'Recepción parcial', DELIVERED: 'Entregado', CANCELLED: 'Cancelado' };
export function nextStates(shipment: ShipmentSummary): ShipmentStatus[] {
  if (shipment.status === 'PENDING') return ['APPROVED', 'CANCELLED'];
  if (shipment.status === 'APPROVED') return ['PREPARING', 'CANCELLED'];
  if (shipment.status === 'PREPARING') return shipment.deliveryMethod === 'SHIPMENT' ? ['IN_TRANSIT', 'CANCELLED'] : ['CANCELLED'];
  return [];
}
export function canReceive(shipment: ShipmentSummary) { return shipment.status === 'PARTIALLY_DELIVERED' || (shipment.deliveryMethod === 'OFFICE_PICKUP' && shipment.status === 'PREPARING') || (shipment.deliveryMethod === 'SHIPMENT' && shipment.status === 'IN_TRANSIT'); }
export const fieldClass = 'mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-white/10 dark:bg-[#11141b] dark:text-slate-100';
export const buttonClass = 'min-h-10 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:hover:bg-white/5';

export function shipmentHistoryLabel(event: { action: string; oldValue: string | null; newValue: string | null }): string {
  function metadata(value: string | null): Record<string, unknown> {
    try { const parsed: unknown = JSON.parse(value ?? '{}'); return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {}; } catch { return {}; }
  }
  const before = metadata(event.oldValue);
  const after = metadata(event.newValue);
  const label = (value: unknown) => typeof value === 'string' && Object.hasOwn(statusLabels, value) ? statusLabels[value as ShipmentStatus] : null;
  const previous = label(before.status);
  const next = label(after.status);
  if (event.action === 'SHIPMENT_STATUS_CHANGED') return next ? `Estado actualizado: ${previous ? `${previous} → ` : ''}${next}` : 'Estado actualizado';
  if (event.action === 'SHIPMENT_RECEIVED') return `Recepción registrada${typeof after.receivedCount === 'number' ? ` · ${after.receivedCount} ${after.receivedCount === 1 ? 'equipo recibido' : 'equipos recibidos'} en total` : ''}${next ? ` · ${next}` : ''}`;
  return ({ SHIPMENT_CREATED: `Envío creado${next ? ` · ${next}` : ''}`, SHIPMENT_UPDATED: 'Seguimiento y observaciones actualizados' })[event.action] ?? 'Acción registrada';
}
