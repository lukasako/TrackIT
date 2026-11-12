export type Severity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
export type AlertState = 'ACTIVE' | 'RESOLVED' | 'ALL';
export type Alert = { id: string; kind: string; severity: Severity; title: string; description: string; resourceType: string; resourceId: string; reference: string; relatedUserId: string | null; occurredAt: string; resolvedAt: string | null; acknowledgedAt: string | null; href: string | null };
export const severityLabels = { CRITICAL: 'Crítica', HIGH: 'Alta', MEDIUM: 'Media', LOW: 'Baja' };
