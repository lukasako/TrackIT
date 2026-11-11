import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { X } from 'lucide-react';
import { api } from '../../../api';
import { ApiError, errorMessage } from '../../../api/client';
import { useAuth } from '../../../auth/useAuth';
import { useApi } from '../../../hooks/useApi';
import { useCatalog } from '../../../hooks/useCatalog';
import type { ApiUser, Page } from '../../users/api';
import type { HistoryEvent } from '../../assets/api';
import type { ApiAssignment } from '../../assignments/api';
import { AssignmentDialog } from '../../assignments/components/AssignmentDialog';
import { buttonClass, canTask, processDate, statusLabels, typeLabels, type ProcessAssignment, type ProcessDetail as Detail } from '../api';
import { ProcessForm } from './ProcessForm';
import { RequirementsForm } from './RequirementsForm';
export function ProcessDetail({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const pathId = encodeURIComponent(id);
  const { user } = useAuth(); const role = user!.roles[0];
  const coordinator = ['ADMIN', 'IT_SUPPORT', 'HR'].includes(role); const operator = role === 'ADMIN' || role === 'IT_SUPPORT';
  const result = useApi<Detail>(`/employee-lifecycles/${pathId}`); const data = result.data;
  const person = useApi<ApiUser>(data ? `/users/${data.userId}` : null);
  const [linkedPage, setLinkedPage] = useState(0); const [pendingPage, setPendingPage] = useState(0); const [historyPage, setHistoryPage] = useState(0);
  const linked = useApi<Page<ProcessAssignment>>(`/employee-lifecycles/${pathId}/assignments?page=${linkedPage}&size=10`);
  const outstanding = useApi<Page<ProcessAssignment>>(data?.type === 'OFFBOARDING' ? `/employee-lifecycles/${pathId}/pending-assets?page=${pendingPage}&size=10` : null);
  const history = useApi<Page<HistoryEvent>>(operator ? `/employee-lifecycles/${pathId}/history?page=${historyPage}&size=10` : null);
  const candidates = useCatalog<ApiAssignment>(operator && data?.type === 'ONBOARDING' && data.status === 'IN_PROGRESS' ? `/assignments?userId=${data.userId}&status=ACTIVE` : null);
  const [editing, setEditing] = useState(false); const [editingNeeds, setEditingNeeds] = useState(false); const [confirmClose, setConfirmClose] = useState(false);
  const [busy, setBusy] = useState(false); const pending = useRef(false); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [returning, setReturning] = useState<ApiAssignment | null>(null);
  function refresh() { setEditing(false); setEditingNeeds(false); result.reload(); linked.reload(); outstanding.reload(); history.reload(); candidates.reload(); person.reload(); onChanged(); }
  async function mutate(path: string, method = 'POST', body?: unknown) {
    if (pending.current) return false;
    pending.current = true; setBusy(true); setError(''); setNotice('');
    try { await api.request(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); setEditingNeeds(false); setConfirmClose(false); refresh(); setNotice('Cambios guardados.'); return true; }
    catch (failure) { setError(failure instanceof ApiError && failure.status >= 500 ? 'No pudimos confirmar la operación. Actualizá el proceso antes de volver a intentarlo.' : errorMessage(failure)); return false; }
    finally { pending.current = false; setBusy(false); }
  }
  async function openReturn(assignmentId: string) {
    if (pending.current) return; pending.current = true; setBusy(true); setError('');
    try { const assignment = await api.request<ApiAssignment>(`/assignments/${assignmentId}`); if (assignment.status !== 'ACTIVE') refresh(); else setReturning(assignment); }
    catch (failure) { setError(errorMessage(failure)); } finally { pending.current = false; setBusy(false); }
  }
  if (returning) return <AssignmentDialog state={{ mode: 'return', assignment: returning }} onClose={() => setReturning(null)} onSaved={message => { setReturning(null); refresh(); setNotice(message); }} onRefresh={() => { setReturning(null); refresh(); }} />;
  const inProgress = data?.status === 'IN_PROGRESS';
  const protectedTarget = data?.type === 'OFFBOARDING' && (data.userId === user!.id || (role !== 'ADMIN' && (!person.data || ['ADMIN', 'IT_SUPPORT'].includes(person.data.role))));
  const actionLabels: Record<string, string> = { LIFECYCLE_CREATED: 'Proceso iniciado', LIFECYCLE_UPDATED: 'Datos actualizados', LIFECYCLE_REQUIREMENTS_CHANGED: 'Necesidades actualizadas', LIFECYCLE_TASK_CHANGED: 'Tarea actualizada', LIFECYCLE_ASSIGNMENT_LINKED: 'Asignación vinculada', LIFECYCLE_COMPLETED: 'Proceso completado', LIFECYCLE_CANCELLED: 'Proceso cancelado', LIFECYCLE_REACTIVATED: 'Proceso reabierto' };
  return <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/55 backdrop-blur-sm sm:items-center sm:p-5" onMouseDown={event => { if (!busy && event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-label="Detalle del proceso" className="flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#11141b] sm:rounded-2xl">
      <header className="flex items-start justify-between gap-4 border-b border-slate-200 p-5 dark:border-white/10"><div><h2 className="text-lg font-semibold">{data ? `${typeLabels[data.type]} · ${data.userFullName}` : 'Detalle del proceso'}</h2>{data && <p className="mt-1 text-sm text-slate-500">{statusLabels[data.status]}</p>}</div><button type="button" disabled={busy} onClick={onClose} aria-label="Cerrar detalle" className="rounded-lg p-2"><X size={18} /></button></header>
      <div className="space-y-5 overflow-y-auto p-5">
        {(result.loading || busy) && <p role="status">Actualizando proceso…</p>}
        {(error || result.error || person.error) && <p role="alert" className="rounded-lg border border-rose-200 p-3 text-sm text-rose-700 dark:border-rose-400/20 dark:text-rose-300">{error || result.error || person.error}</p>}
        {notice && <p role="status" className="text-sm text-emerald-600 dark:text-emerald-300">{notice}</p>}
        <button type="button" disabled={busy} onClick={() => { setError(''); setNotice(''); setConfirmClose(false); refresh(); }} className={buttonClass}>Actualizar proceso</button>
        {data && <>
          <div className="grid gap-3 text-sm sm:grid-cols-2"><p>Inicio: {processDate(data.startDate)}</p><p>Objetivo: {processDate(data.targetDate)}</p></div>
          {data.notes && <p className="whitespace-pre-wrap break-words text-sm">{data.notes}</p>}
          {coordinator && inProgress && <button type="button" disabled={busy} className={buttonClass} onClick={() => setEditing(value => !value)}>Editar fechas y observaciones</button>}
          {editing && <ProcessForm process={data} onBusy={setBusy} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); refresh(); }} />}
          <section aria-label="Checklist del proceso" className="space-y-3"><h3 className="font-semibold">Checklist del proceso</h3>{data.tasks.map(task => <label key={task.id} className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 dark:border-white/10"><input type="checkbox" aria-label={task.title} checked={task.completed} disabled={busy || !inProgress || !canTask(role, task.code)} onChange={event => void mutate(`/employee-lifecycles/${pathId}/tasks/${task.id}`, 'PUT', { completed: event.target.checked })} className="mt-1 size-4 accent-indigo-600" /><span className="min-w-0"><span className="block text-sm font-semibold">{task.title}{task.required ? ' · Obligatoria' : ''}</span><span className="mt-1 block text-xs text-slate-500">{task.description}</span>{task.completedAt && <span className="mt-1 block text-xs text-emerald-600">Completada: {new Date(task.completedAt).toLocaleString('es-AR')}</span>}</span></label>)}</section>
          {data.type === 'ONBOARDING' && <section aria-label="Necesidades de equipamiento" className="space-y-3"><h3 className="font-semibold">Necesidades de equipamiento</h3>{data.requirements.length > 0 && <p className="text-sm text-slate-500">La entrega del equipamiento debe quedar confirmada en el checklist antes de cerrar el ingreso.</p>}{data.requirements.length === 0 && <p className="text-sm text-slate-500">No hay necesidades registradas.</p>}{data.requirements.map(item => <div key={item.id} className="rounded-lg border border-slate-200 p-3 text-sm dark:border-white/10"><p className="font-semibold">{item.category}</p><p>Requeridos: {item.quantity} · Cubiertos: {item.fulfilledQuantity} · Pendientes: {item.remainingQuantity}</p>{item.description && <p className="whitespace-pre-wrap">{item.description}</p>}</div>)}{coordinator && inProgress && <button type="button" disabled={busy} className={buttonClass} onClick={() => setEditingNeeds(value => !value)}>Editar necesidades</button>}{editingNeeds && <RequirementsForm key={data.updatedAt} requirements={data.requirements} busy={busy} onCancel={() => setEditingNeeds(false)} onSave={items => mutate(`/employee-lifecycles/${pathId}/requirements`, 'PUT', { items })} />}</section>}
          {data.type === 'OFFBOARDING' && <section aria-label="Activos pendientes de devolución" className="space-y-3"><h3 className="font-semibold">Activos pendientes de devolución · {data.pendingAssignmentCount}</h3>{outstanding.loading && <p role="status">Cargando pendientes…</p>}{outstanding.error && <p role="alert">{outstanding.error}</p>}{outstanding.data?.items.map(item => <div key={item.assignmentId} className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm dark:border-white/10"><p>{item.code} · {item.name}</p>{operator && inProgress && <button type="button" disabled={busy} className={buttonClass} onClick={() => void openReturn(item.assignmentId)}>Registrar devolución de {item.code}</button>}</div>)}<div className="flex justify-between gap-3 text-sm"><button disabled={busy || outstanding.loading || pendingPage === 0} onClick={() => setPendingPage(value => value - 1)}>Pendientes anteriores</button><button disabled={busy || outstanding.loading || pendingPage + 1 >= (outstanding.data?.totalPages ?? 0)} onClick={() => setPendingPage(value => value + 1)}>Más pendientes</button></div></section>}
          <section aria-label="Asignaciones vinculadas" className="space-y-3"><h3 className="font-semibold">Asignaciones vinculadas · {data.linkedAssignmentCount}</h3>{linked.loading && <p role="status">Cargando asignaciones…</p>}{linked.error && <p role="alert">{linked.error}</p>}{linked.data?.items.map(item => <p key={item.assignmentId} className="rounded-lg border border-slate-200 p-3 text-sm dark:border-white/10">{item.code} · {item.name} · {item.status === 'ACTIVE' ? 'Asignado' : 'Devuelto'}</p>)}<div className="flex justify-between gap-3 text-sm"><button disabled={busy || linked.loading || linkedPage === 0} onClick={() => setLinkedPage(value => value - 1)}>Vínculos anteriores</button><button disabled={busy || linked.loading || linkedPage + 1 >= (linked.data?.totalPages ?? 0)} onClick={() => setLinkedPage(value => value + 1)}>Más vínculos</button></div></section>
          {operator && inProgress && data.type === 'ONBOARDING' && <section aria-label="Vincular equipamiento" className="space-y-3"><h3 className="font-semibold">Vincular equipamiento</h3><p className="text-sm">Registrá la entrega desde <Link to="/asignaciones" className="text-indigo-600 underline">Asignaciones</Link> y vinculala a este proceso.</p>{candidates.loading && <p role="status">Cargando entregas…</p>}{candidates.error && <p role="alert">{candidates.error}</p>}{candidates.items.map(item => <button key={item.id} type="button" disabled={busy} className={`${buttonClass} block w-full text-left`} onClick={() => void mutate(`/employee-lifecycles/${pathId}/assignments/${item.id}`, 'PUT')}>Vincular {item.asset.code} · {item.asset.name}</button>)}</section>}
          {operator && <section aria-label="Historial del proceso" className="space-y-3"><h3 className="font-semibold">Historial del proceso</h3>{history.loading && <p role="status">Cargando historial…</p>}{history.error && <p role="alert">{history.error}</p>}{history.data?.items.length === 0 && <p className="text-sm">No hay acciones registradas.</p>}{history.data?.items.map(item => <div key={item.id} className="rounded-lg border border-slate-200 p-3 text-sm dark:border-white/10"><p>{actionLabels[item.action] ?? item.action}</p><p>{new Date(item.createdAt).toLocaleString('es-AR')} · {item.actorId} · {item.result === 'SUCCESS' ? 'Correcto' : item.result}</p></div>)}<div className="flex justify-between gap-3 text-sm"><button disabled={busy || history.loading || historyPage === 0} onClick={() => setHistoryPage(value => value - 1)}>Acciones anteriores</button><button disabled={busy || history.loading || historyPage + 1 >= (history.data?.totalPages ?? 0)} onClick={() => setHistoryPage(value => value + 1)}>Más acciones</button></div></section>}
          {coordinator && inProgress && <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-white/10">{protectedTarget ? <p className="text-sm text-amber-600">Este egreso requiere otro administrador autorizado para cerrar la cuenta.</p> : <>{data.type === 'OFFBOARDING' && <p className="text-sm text-amber-600">Completar el egreso inactivará la cuenta de {data.userFullName}.</p>}<button type="button" disabled={busy} className={buttonClass} onClick={() => data.type === 'OFFBOARDING' ? setConfirmClose(true) : void mutate(`/employee-lifecycles/${pathId}/complete`)}>Completar proceso</button>{confirmClose && <div className="rounded-lg border border-amber-200 p-3 text-sm"><p>Se cerrará el egreso y la persona ya no podrá acceder al sistema.</p><button type="button" disabled={busy} className={buttonClass} onClick={() => void mutate(`/employee-lifecycles/${pathId}/complete`)}>Confirmar cierre e inactivar</button></div>}</>}<button type="button" disabled={busy} className={`${buttonClass} ml-2`} onClick={() => void mutate(`/employee-lifecycles/${pathId}/cancel`)}>Cancelar proceso</button></div>}
          {coordinator && data.status === 'CANCELLED' && <button type="button" disabled={busy} className={buttonClass} onClick={() => void mutate(`/employee-lifecycles/${pathId}/reactivate`)}>Reabrir proceso</button>}
        </>}
      </div>
    </section>
  </div>;
}
