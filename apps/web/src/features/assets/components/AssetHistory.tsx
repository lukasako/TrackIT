import { useState } from 'react';
import { useApi } from '../../../hooks/useApi';
import type { Page, ApiUser } from '../../users/api';
import type { HistoryEvent } from '../api';
function Actor({ id }: { id: string }) {
  const result = useApi<ApiUser>(`/users/${id}`);
  return <span>{result.data?.fullName ?? id}</span>;
}
export function AssetHistory({ id }: { id: string }) {
  const [page, setPage] = useState(0);
  const result = useApi<Page<HistoryEvent>>(`/assets/${id}/history?page=${page}&size=10`);
  const actions: Record<string, string> = { ASSET_LOSS_ACCEPTED_IN_OFFBOARDING: 'Pérdida documentada durante el egreso', ASSET_RECEIVED_IN_OFFBOARDING: 'Recepción física registrada durante el egreso', ASSET_ASSIGNMENT_CLOSED: 'Asignación cerrada por pérdida o inactivación', ASSET_ASSIGNED: 'Equipo asignado', ASSET_RETURNED: 'Equipo devuelto', ASSET_CREATED: 'Activo registrado', ASSET_UPDATED: 'Datos actualizados', ASSET_STATE_CHANGED: 'Estado o condición actualizados', ASSET_RENEWAL_SCHEDULED: 'Renovación programada', ASSET_RENEWAL_UPDATED: 'Renovación actualizada', ASSET_RENEWAL_COMPLETED: 'Renovación completada', ASSET_RENEWAL_CANCELLED: 'Renovación cancelada', ASSET_REFERENCE_ADDED: 'Referencia documental agregada', ASSET_REFERENCE_UPDATED: 'Referencia documental actualizada' };
  return <section aria-label="Historial del activo" className="space-y-3">
    <h3 className="text-sm font-semibold">Historial del activo</h3>
    {result.loading && <p role="status">Cargando historial…</p>}
    {result.error && <p role="alert">{result.error} <button onClick={result.reload}>Actualizar historial</button></p>}
    {result.data?.items.length === 0 && <p>No hay acciones registradas para este activo.</p>}
    <ol className="space-y-3 text-sm">{result.data?.items.map(item => <li key={item.id} className="rounded-lg border border-slate-200 p-3 dark:border-white/10">
      <p className="font-semibold">{actions[item.action] ?? item.action}</p>
      <p><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('es-AR')}</time> · <Actor id={item.actorId} /> · {item.result === 'SUCCESS' ? 'Correcto' : item.result}</p>
      {item.description && <p className="whitespace-pre-wrap break-words">{item.description}</p>}
    </li>)}</ol>
    <div className="flex items-center justify-between gap-3 text-sm"><button disabled={result.loading || page === 0} onClick={() => setPage(value => value - 1)}>Acciones anteriores</button><span>Página {page + 1}</span><button disabled={result.loading || page + 1 >= (result.data?.totalPages ?? 0)} onClick={() => setPage(value => value + 1)}>Más acciones</button></div>
  </section>;
}
