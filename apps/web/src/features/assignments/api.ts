import type { AssetAssignment } from './types';
export type ApiAssignment = Omit<AssetAssignment, 'notes' | 'returnNotes'> & {
  asset: { id: string; code: string; name: string; model: string };
  recipient: { id: string; fullName: string; email: string; department: string | null };
  assignedByName: string;
  returnedByUserId: string | null;
  returnedByName: string | null;
  notes: string | null;
  returnNotes: string | null;
  createdAt: string;
};
export type AssignmentDialogState = { mode: 'assign' } | { mode: 'return' | 'reassign' | 'detail'; assignment: ApiAssignment };
export const assignmentDate = (value: string | null) => value ? new Date(value).toLocaleString('es-AR') : '—';

export const assignmentStatusLabel = (status: 'ACTIVE' | 'RETURNED' | 'CLOSED') => ({ ACTIVE: 'Asignado', RETURNED: 'Devuelto', CLOSED: 'Finalizada sin devolución' })[status];
