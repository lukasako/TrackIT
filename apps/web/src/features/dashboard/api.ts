import type { RequestStatus } from '../requests/types';
export type DashboardScope = 'GLOBAL' | 'DIRECT_TEAM' | 'OWN' | 'OWN_AND_DIRECT_TEAM';
export const scopeLabels: Record<DashboardScope, string> = {
  GLOBAL: 'Toda la organización', DIRECT_TEAM: 'Tu equipo directo', OWN: 'Solo tus solicitudes', OWN_AND_DIRECT_TEAM: 'Vos y tu equipo directo',
};
export type DistributionEntry = { key: string; label: string; count: number };
export type Dashboard = {
  generatedAt: string;
  scopes: Record<'assets' | 'users' | 'assignments' | 'requests' | 'shipments', DashboardScope>;
  metrics: {
    assets: { total: number; assigned: number; available: number; reserved: number; inactive: number; lost: number };
    users: { total: number; active: number; inactive: number };
    assignments: { total: number; active: number; returned: number };
    requests: { total: number; open: number; pendingApproval: number };
    shipments: { total: number; open: number; overdue: number };
    lifecycles: { onboarding: number; offboarding: number; pendingReturns: number };
    renewals: { upcoming: number; overdue: number };
    alerts: { active: number; unacknowledged: number; critical: number };
  };
  distributions: { assetCategories: DistributionEntry[]; departments: DistributionEntry[]; requestStatuses: (DistributionEntry & { key: RequestStatus })[] };
};
