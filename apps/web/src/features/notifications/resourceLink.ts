import type { Role } from '../../auth/roles.ts';
export function resourceLink(type: string | null, id: string | null, role: Role): string | null {
  if (!id || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return null;
  const value = encodeURIComponent(id);
  if (type === 'REQUEST') return `/solicitudes?requestId=${value}`;
  if (type === 'SHIPMENT') return `/envios?shipmentId=${value}`;
  if (type === 'ASSET') return role === 'EMPLOYEE' ? null : `/activos?assetId=${value}`;
  if (type === 'ASSET_CATEGORY') return ['ADMIN', 'IT_SUPPORT'].includes(role) ? '/categorias-activos' : role === 'HR' || role === 'MANAGER' ? '/activos' : null;
  if (type === 'EMPLOYEE_LIFECYCLE' && role !== 'EMPLOYEE') return `/ciclo-empleado?processId=${value}`;
  return null;
}
