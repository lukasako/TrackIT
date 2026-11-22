import { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ClipboardCheck, Clock3, Eye, Laptop, Plus, Search, UserRound, X } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { api } from '../api';
import { errorMessage } from '../api/client';
import { useApi } from '../hooks/useApi';
import type { Page } from '../features/users/api';
import type { ApiAsset } from '../features/assets/api';
import { ASSET_CONDITION_LABELS } from '../features/assets/types';
import { assignmentDate, assignmentStatusLabel, type ApiAssignment, type AssignmentDialogState } from '../features/assignments/api';
import { AssignmentDialog } from '../features/assignments/components/AssignmentDialog';

const inputClass = 'min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-white/10 dark:bg-[#11141b] dark:text-slate-200';
const actionClass = 'inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/[0.06]';
type ViewFilter = 'ACTIVE' | 'RETURNED' | 'CLOSED' | 'ALL';
type Notice = { type: 'success' | 'warning'; text: string };
function StatusBadge({ status }: { status: ApiAssignment['status'] }) {
  const active = status === 'ACTIVE';
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${active ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300' : 'bg-slate-100 text-slate-600 dark:bg-white/[0.07] dark:text-slate-400'}`}>{assignmentStatusLabel(status)}</span>;
}
function Metric({ label, value, icon: Icon }: { label: string; value: number | undefined; icon: typeof Laptop }) {
  return <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#11141b]"><div className="flex items-center justify-between gap-3"><p className="text-sm font-medium text-slate-600 dark:text-slate-400">{label}</p><span className="flex size-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"><Icon size={18} aria-hidden="true" /></span></div><p className="mt-3 text-3xl font-bold tracking-tight">{value ?? '—'}</p></article>;
}
export default function AssignmentsPage() {
  const [params, setParams] = useSearchParams();
  const assetId = params.get('assetId');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [viewFilter, setViewFilter] = useState<ViewFilter>('ACTIVE');
  const [modal, setModal] = useState<AssignmentDialogState | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const opening = useRef(false);
  useEffect(() => { const timer = setTimeout(() => { setSearch(query.trim()); setPage(0); }, 300); return () => clearTimeout(timer); }, [query]);
  const searchPending = search !== query.trim();
  const filters = new URLSearchParams({ page: String(page), size: '20', sort: 'assignedAt', direction: 'desc' });
  if (search) filters.set('q', search);
  if (viewFilter !== 'ALL') filters.set('status', viewFilter);
  if (assetId) filters.set('assetId', assetId);
  const result = useApi<Page<ApiAssignment>>(`/assignments?${filters}`);
  const total = useApi<Page<ApiAssignment>>('/assignments?size=1');
  const active = useApi<Page<ApiAssignment>>('/assignments?size=1&status=ACTIVE');
  const returned = useApi<Page<ApiAssignment>>('/assignments?size=1&status=RETURNED');
  const available = useApi<Page<ApiAsset>>('/assets?size=1&status=ACTIVE&assigned=false');
  const filteredAsset = useApi<ApiAsset>(assetId ? `/assets/${encodeURIComponent(assetId)}` : null);
  const items = result.data?.items ?? [];
  function reload() { setPage(0); result.reload(); total.reload(); active.reload(); returned.reload(); available.reload(); filteredAsset.reload(); }
  async function openRecord(item: ApiAssignment, mode: 'return' | 'reassign' | 'detail') {
    if (opening.current) return;
    opening.current = true; setBusy(true);
    try {
      const assignment = await api.request<ApiAssignment>(`/assignments/${item.id}`);
      if (mode !== 'detail' && assignment.status !== 'ACTIVE') { setNotice({ type: 'warning', text: 'La asignación ya finalizó. Se actualizaron los registros.' }); reload(); }
      else setModal({ mode, assignment });
    } catch (error) { setNotice({ type: 'warning', text: errorMessage(error) }); }
    finally { opening.current = false; setBusy(false); }
  }
  function actions(item: ApiAssignment) {
    return <div className="record-actions"><button type="button" disabled={busy} className={actionClass} onClick={() => void openRecord(item, 'detail')}><Eye size={14} />Ver detalle</button>{item.status === 'ACTIVE' && <><button type="button" disabled={busy} className={actionClass} onClick={() => void openRecord(item, 'reassign')}>Reasignar</button><button type="button" disabled={busy} className={actionClass} onClick={() => void openRecord(item, 'return')}><ArrowDownToLine size={14} />Registrar devolución</button></>}</div>;
  }
  const error = result.error || total.error || active.error || returned.error || available.error || filteredAsset.error;
  return <div className="space-y-8">
    <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><div className="mb-3 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 dark:border-indigo-400/20 dark:bg-indigo-500/10 dark:text-indigo-300"><ClipboardCheck size={14} />Control de inventario</div><h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Asignaciones</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-400">Registrá entregas, devoluciones y reasignaciones, y conservá el historial de cada equipo.</p></div><button type="button" disabled={busy} onClick={() => setModal({ mode: 'assign' })} className="inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 sm:self-auto"><Plus size={17} />Nueva asignación</button></section>
    {notice && <div role={notice.type === 'warning' ? 'alert' : 'status'} className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${notice.type === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-200' : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-200'}`}><p>{notice.text}</p><button type="button" onClick={() => setNotice(null)} aria-label="Cerrar aviso"><X size={16} /></button></div>}
    {error && <p role="alert" className="rounded-xl border border-rose-200 p-4 text-sm text-rose-600 dark:border-rose-400/20 dark:text-rose-300">{error} <button type="button" onClick={reload} className="underline">Actualizar registros</button></p>}
    <section aria-label="Resumen de asignaciones" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Asignaciones activas" value={active.data?.totalElements} icon={UserRound} /><Metric label="Activos sin asignación" value={available.data?.totalElements} icon={Laptop} /><Metric label="Devoluciones registradas" value={returned.data?.totalElements} icon={ArrowDownToLine} /><Metric label="Movimientos registrados" value={total.data?.totalElements} icon={Clock3} /></section>
    {available.data?.totalElements === 0 && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-200">No hay equipos activos sin asignación. Podés consultar los movimientos anteriores o registrar devoluciones.</p>}
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#11141b]">
      <header className="space-y-4 border-b border-slate-200 p-4 dark:border-white/10 sm:p-5"><div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between"><div><h2 className="font-semibold">Registro de asignaciones</h2><p className="mt-1 text-sm text-slate-500">{searchPending ? '—' : result.data?.totalElements ?? '—'} resultados. Los movimientos devueltos conservan su historial.</p></div><label className="relative w-full md:max-w-xs"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><span className="sr-only">Buscar asignaciones</span><input type="search" maxLength={160} value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar activo, persona o notas…" className={`${inputClass} pl-9`} /></label></div>
        <div className="flex flex-wrap gap-2">{([{ value: 'ACTIVE', label: 'Vigentes' }, { value: 'RETURNED', label: 'Devueltas' }, { value: 'CLOSED', label: 'Finalizadas sin devolución' }, { value: 'ALL', label: 'Todas' }] as const).map(option => <button key={option.value} type="button" aria-pressed={viewFilter === option.value} onClick={() => { setViewFilter(option.value); setPage(0); }} className={`rounded-lg px-3 py-2 text-sm font-medium ${viewFilter === option.value ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/[0.06] dark:text-slate-300'}`}>{option.label}</button>)}</div>
        {assetId && <div className="flex flex-wrap items-center gap-3 text-sm"><span>Activo: {filteredAsset.data ? `${filteredAsset.data.code} · ${filteredAsset.data.name}` : 'Consultando activo…'}</span><button type="button" className="text-indigo-600 underline dark:text-indigo-300" onClick={() => { setParams({}); setPage(0); }}>Quitar filtro de activo</button></div>}
      </header>
      {searchPending || result.loading || busy ? <p role="status" className="p-5">Cargando asignaciones…</p> : result.error ? null : items.length === 0 ? <div className="px-6 py-14 text-center"><h3 className="font-semibold">No hay asignaciones para mostrar</h3><p className="mt-2 text-sm text-slate-500">Probá con otra búsqueda o cambiá el filtro de estado.</p></div> : <>
        <div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[1080px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-white/[0.03]"><tr>{['Activo', 'Persona asignada', 'Entrega', 'Condición', 'Estado', 'Cierre', 'Acciones'].map(label => <th key={label} scope="col" className="px-5 py-3 font-semibold">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">{items.map(item => <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-white/[0.025]"><td className="px-5 py-4"><p className="font-semibold">{item.asset.code}</p><p className="mt-1">{item.asset.name} · {item.asset.model}</p></td><td className="px-5 py-4"><p className="font-medium">{item.recipient.fullName}</p><p className="mt-1 text-xs text-slate-500">{item.recipient.email}</p></td><td className="px-5 py-4"><p>{assignmentDate(item.assignedAt)}</p><p className="mt-1 text-xs text-slate-500">{item.assignedByName}</p></td><td className="px-5 py-4">{ASSET_CONDITION_LABELS[item.returnedCondition ?? item.assignedCondition]}</td><td className="px-5 py-4"><StatusBadge status={item.status} /></td><td className="px-5 py-4">{assignmentDate(item.returnedAt)}</td><td className="px-5 py-4">{actions(item)}</td></tr>)}</tbody></table></div>
        <div className="divide-y divide-slate-100 md:hidden dark:divide-white/[0.06]">{items.map(item => <article key={item.id} className="space-y-3 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-mono text-xs">{item.asset.code}</span><StatusBadge status={item.status} /></div><h3 className="break-words font-semibold">{item.asset.name}</h3><p className="break-words text-sm">{item.recipient.fullName} · {item.recipient.email}</p><p className="text-sm text-slate-500">Entrega: {assignmentDate(item.assignedAt)} · {ASSET_CONDITION_LABELS[item.assignedCondition]}</p>{item.returnedAt && <p className="text-sm text-slate-500">Cierre: {assignmentDate(item.returnedAt)} · {item.returnedCondition ? ASSET_CONDITION_LABELS[item.returnedCondition] : 'Sin datos'}</p>}{actions(item)}</article>)}</div>
      </>}
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 p-4 text-sm dark:border-white/10"><button type="button" disabled={searchPending || result.loading || page === 0} onClick={() => setPage(value => value - 1)}>Anterior</button><span>Página {page + 1} de {Math.max(1, result.data?.totalPages ?? 1)}</span><button type="button" disabled={searchPending || result.loading || page + 1 >= (result.data?.totalPages ?? 0)} onClick={() => setPage(value => value + 1)}>Siguiente</button></footer>
    </section>
    {modal && <AssignmentDialog state={modal} onClose={() => setModal(null)} onSaved={text => { setModal(null); setNotice({ type: 'success', text }); reload(); }} onRefresh={() => { setModal(null); reload(); }} />}
  </div>;
}
