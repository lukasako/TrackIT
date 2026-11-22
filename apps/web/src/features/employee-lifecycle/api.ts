import type { Role } from '../../auth/roles';
import type { LifecycleType, LifecycleStatus } from './types';
export type ProcessTask = { id: string; code: string; title: string; description: string | null; required: boolean; completed: boolean; completedAt: string | null; completedByUserId: string | null; position: number };
export type ProcessSummary = { id: string; userId: string; userFullName: string; type: LifecycleType; status: LifecycleStatus; startDate: string; targetDate: string; notes: string | null; createdByUserId: string; createdAt: string; updatedAt: string; completedAt: string | null; tasks: ProcessTask[] };
export type Requirement = { id: string; categoryId: string; category: string; quantity: number; description: string | null; fulfilledQuantity: number; remainingQuantity: number };
export type ProcessDetail = ProcessSummary & { requirements: Requirement[]; pendingAssignmentCount: number; linkedAssignmentCount: number; documentedLossCount: number };
export type ProcessAssignment = { assignmentId: string; assetId: string; code: string; name: string; model: string; status: 'ACTIVE' | 'RETURNED' | 'CLOSED'; assetStatus: string; condition: string; assignedAt: string; returnedAt: string | null; linkId: string | null; recoveryOutcome: 'RECEIVED' | 'LOSS_ACCEPTED' | null; recoveryReason: string | null; resolvedAt: string | null; resolvedByName: string | null; receivedCondition: string | null; receivedLocationName: string | null };
export const typeLabels = { ONBOARDING: 'Ingreso', OFFBOARDING: 'Egreso' };
export const statusLabels = { IN_PROGRESS: 'En curso', COMPLETED: 'Completado', CANCELLED: 'Cancelado' };
export const fieldClass = 'mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-white/10 dark:bg-[#0b0d12] dark:text-slate-100';
export const buttonClass = 'min-h-10 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:hover:bg-white/5';
export function canTask(role: Role, code: string): boolean {
  const scopes: Partial<Record<Role, readonly string[]>> = { HR: ['account', 'orientation', 'date', 'documentation', 'confirmation'], IT_SUPPORT: ['access', 'equipment', 'delivery', 'assets'], MANAGER: ['account', 'orientation', 'date'] };
  return role === 'ADMIN' || (scopes[role]?.includes(code) ?? false);
}
export function processDate(value: string) { return new Date(`${value.slice(0, 10)}T12:00:00Z`).toLocaleDateString('es-AR', { timeZone: 'UTC' }); }
