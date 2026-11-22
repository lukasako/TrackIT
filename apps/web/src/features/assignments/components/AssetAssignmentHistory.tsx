import { useState } from 'react';
import { Link } from 'react-router';
import { useApi } from '../../../hooks/useApi';
import type { Page } from '../../users/api';
import { ASSET_CONDITION_LABELS } from '../../assets/types';
import { assignmentDate, assignmentStatusLabel, type ApiAssignment } from '../api';
export function AssetAssignmentHistory({ assetId }: { assetId: string }) {
  const [page, setPage] = useState(0);
  const result = useApi<Page<ApiAssignment>>(`/assets/${assetId}/assignments?page=${page}&size=10`);
  return <section aria-label="Entregas y devoluciones del activo" className="space-y-3">
    <h3 className="text-sm font-semibold">Entregas y devoluciones</h3>
    {result.loading && <p role="status">Cargando movimientos…</p>}
    {result.error && <p role="alert">{result.error} <button onClick={result.reload}>Actualizar movimientos</button></p>}
    {result.data?.items.length === 0 && <p className="text-sm text-slate-500">Este activo todavía no tiene entregas registradas.</p>}
    <ol className="space-y-3 text-sm">{result.data?.items.map(item => <li key={item.id} className="space-y-1 rounded-lg border border-slate-200 p-3 dark:border-white/10">
      <p className="break-words font-semibold">{item.recipient.fullName} · {item.status === 'ACTIVE' ? 'Asignación vigente' : assignmentStatusLabel(item.status)}</p>
      <p>Entrega: {assignmentDate(item.assignedAt)} · {item.assignedByName} · {ASSET_CONDITION_LABELS[item.assignedCondition]}</p>
      {item.notes && <p className="whitespace-pre-wrap break-words">{item.notes}</p>}
      {item.returnedAt && <><p>{item.status === 'CLOSED' ? 'Cierre' : 'Devolución'}: {assignmentDate(item.returnedAt)} · {item.returnedByName ?? 'Usuario registrado'} · {item.returnedCondition ? ASSET_CONDITION_LABELS[item.returnedCondition] : 'Sin devolución física'}</p>{item.returnNotes && <p className="whitespace-pre-wrap break-words">{item.returnNotes}</p>}</>}
    </li>)}</ol>
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm"><button disabled={result.loading || page === 0} onClick={() => setPage(value => value - 1)}>Anterior movimiento</button><span>Página {page + 1}</span><button disabled={result.loading || page + 1 >= (result.data?.totalPages ?? 0)} onClick={() => setPage(value => value + 1)}>Más movimientos</button></div>
    <Link to={`/asignaciones?assetId=${encodeURIComponent(assetId)}`} className="inline-block text-sm font-semibold text-indigo-600 underline dark:text-indigo-300">Gestionar asignaciones de este activo</Link>
  </section>;
}
