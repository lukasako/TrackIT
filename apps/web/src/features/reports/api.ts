import { ROLE_LABELS, type Role } from '../../auth/roles.ts';
import { ASSET_STATUS_LABELS, ASSET_CONDITION_LABELS, type AssetStatus, type AssetCondition } from '../assets/types.ts';
import { statusLabels as requestStatuses, typeLabels as requestTypes, priorityLabels as priorities } from '../requests/api.ts';
export { statusLabels as requestStatuses } from '../requests/api.ts';
import type { RequestStatus, RequestType, RequestPriority } from '../requests/types.ts';
export type ReportKind = 'ASSETS' | 'ASSIGNMENTS' | 'USERS' | 'REQUESTS';
export type AssetReport = { id: string; code: string; name: string; categoryId: string; category: string; status: AssetStatus; condition: AssetCondition; assignedUserId: string | null; assignee: string; locationId: string; location: string; createdAt: string; reserved: boolean };
export type AssignmentReport = { id: string; assetId: string; asset: string; userId: string; userName: string; assignedAt: string; status: 'ACTIVE' | 'RETURNED' | 'CLOSED'; returnedAt: string | null; assignedCondition: AssetCondition; returnedCondition: AssetCondition | null };
export type UserReport = { id: string; name: string; email: string; department: string | null; position: string | null; status: 'ACTIVE' | 'INACTIVE'; role: Role; createdAt: string };
export type RequestReport = { id: string; code: string; title: string; type: RequestType; priority: RequestPriority; status: RequestStatus; requesterId: string; requester: string; createdAt: string };
export type ReportRow = AssetReport | AssignmentReport | UserReport | RequestReport;
export type ReportFilters = { q: string; status: string; from: string; to: string };
export const emptyFilters: ReportFilters = { q: '', status: '', from: '', to: '' };
export const reportLabels: Record<ReportKind, string> = { ASSETS: 'Inventario', ASSIGNMENTS: 'Asignaciones', USERS: 'Usuarios', REQUESTS: 'Solicitudes' };
const assignmentStatuses = { ACTIVE: 'Vigente', RETURNED: 'Devuelta', CLOSED: 'Finalizada sin devolución' };
export function statusOptions(kind: ReportKind): Record<string, string> {
  return kind === 'REQUESTS' ? requestStatuses : kind === 'ASSIGNMENTS' ? assignmentStatuses : kind === 'USERS' ? { ACTIVE: 'Activo', INACTIVE: 'Inactivo' } : ASSET_STATUS_LABELS;
}
export function reportQuery(filters: ReportFilters): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value.trim()) params.set(key, value.trim());
  return params.toString();
}
export function scopeLabel(role: Role, kind: ReportKind): string {
  if (role === 'HR' && kind === 'REQUESTS') return 'Solo tus solicitudes';
  if (role === 'MANAGER') return kind === 'REQUESTS' ? 'Vos y tu equipo directo' : 'Tu equipo directo';
  return 'Toda la organización';
}
export function canExport(role: Role, kind: ReportKind): boolean {
  return (role === 'ADMIN' || role === 'IT_SUPPORT') && (kind === 'ASSETS' || kind === 'ASSIGNMENTS');
}
export function exportFilename(kind: ReportKind, date = new Date()): string {
  return `track-it-${kind.toLowerCase()}-${date.toISOString().slice(0, 10)}.csv`;
}
const date = (value: string | null) => value ? new Date(value).toLocaleString('es-AR', { timeZone: 'UTC' }) : '—';
export function reportTable(kind: ReportKind, rows: ReportRow[]): { columns: string[]; rows: { id: string; cells: string[] }[] } {
  switch (kind) {
    case 'ASSETS': return { columns: ['Código', 'Activo', 'Categoría', 'Estado operativo', 'Condición física', 'Asignado a', 'Reservado en envío', 'Ubicación base', 'Alta (UTC)'], rows: (rows as AssetReport[]).map(item => ({ id: item.id, cells: [item.code, item.name, item.category, ASSET_STATUS_LABELS[item.status], ASSET_CONDITION_LABELS[item.condition], item.assignee || 'Sin asignar', item.reserved ? 'Sí' : 'No', item.location, date(item.createdAt)] })) };
    case 'ASSIGNMENTS': return { columns: ['Activo', 'Usuario', 'Asignación (UTC)', 'Estado', 'Cierre (UTC)', 'Condición de entrega', 'Condición de devolución'], rows: (rows as AssignmentReport[]).map(item => ({ id: item.id, cells: [item.asset, item.userName, date(item.assignedAt), assignmentStatuses[item.status], date(item.returnedAt), ASSET_CONDITION_LABELS[item.assignedCondition], item.returnedCondition ? ASSET_CONDITION_LABELS[item.returnedCondition] : '—'] })) };
    case 'USERS': return { columns: ['Usuario', 'Correo', 'Área', 'Puesto', 'Estado', 'Rol', 'Alta (UTC)'], rows: (rows as UserReport[]).map(item => ({ id: item.id, cells: [item.name, item.email, item.department ?? '—', item.position ?? '—', ASSET_STATUS_LABELS[item.status], ROLE_LABELS[item.role], date(item.createdAt)] })) };
    case 'REQUESTS': return { columns: ['Código', 'Solicitud', 'Tipo', 'Prioridad', 'Estado', 'Solicitante', 'Alta (UTC)'], rows: (rows as RequestReport[]).map(item => ({ id: item.id, cells: [item.code, item.title, requestTypes[item.type], priorities[item.priority], requestStatuses[item.status], item.requester, date(item.createdAt)] })) };
  }
}
