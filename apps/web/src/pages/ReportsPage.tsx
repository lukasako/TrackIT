import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Download, FileBarChart, RefreshCw } from 'lucide-react';
import { Link } from 'react-router';
import { api } from '../api';
import { errorMessage } from '../api/client';
import { useAuth } from '../auth/useAuth';
import { useApi } from '../hooks/useApi';
import type { Page } from '../features/users/api';
import { canExport, emptyFilters, exportFilename, reportLabels, reportQuery, reportTable, scopeLabel, statusOptions, type ReportFilters, type ReportKind, type ReportRow } from '../features/reports/api';

const panel = 'rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#11141b]';
const field = 'mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-white/10 dark:bg-[#11141b]';
const button = 'min-h-10 rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold disabled:opacity-50 dark:border-white/10';
export default function ReportsPage() {
  const { user } = useAuth();
  const [kind, setKind] = useState<ReportKind>('ASSETS');
  const [draft, setDraft] = useState<ReportFilters>({ ...emptyFilters });
  const [filters, setFilters] = useState<ReportFilters>({ ...emptyFilters });
  const [page, setPage] = useState(0);
  const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false);
  const download = useRef<AbortController | null>(null);
  useEffect(() => () => { download.current?.abort(); }, []);
  const query = reportQuery(filters);
  const result = useApi<Page<ReportRow>>(`/reports/${kind}?${query}&page=${page}&size=20`);
  const table = result.data ? reportTable(kind, result.data.items) : null;
  const pendingFilters = reportQuery(draft) !== query;
  function apply(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setNotice(''); setError('');
    if (draft.from && draft.to && draft.from > draft.to) { setError('La fecha inicial no puede superar la final.'); return; }
    setFilters({ ...draft }); setPage(0); result.reload();
  }
  function changeKind(value: ReportKind) {
    setKind(value); setDraft({ ...emptyFilters }); setFilters({ ...emptyFilters }); setPage(0); setError(''); setNotice('');
  }
  async function exportCsv() {
    if (download.current || pendingFilters || !canExport(user!.roles[0], kind)) return;
    const controller = new AbortController(); download.current = controller; setBusy(true); setError(''); setNotice('');
    try {
      const blob = await api.downloadCsv(`/reports/${kind}/export?${query}`, { signal: controller.signal });
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      try {
        const link = document.createElement('a'); link.href = url; link.download = exportFilename(kind); document.body.appendChild(link); link.click(); link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (failure) { URL.revokeObjectURL(url); throw failure; }
      setNotice('Archivo CSV descargado con todos los resultados del filtro, hasta 10.000 registros.');
    } catch (failure) { if (!controller.signal.aborted) setError(errorMessage(failure)); }
    finally { if (!controller.signal.aborted) setBusy(false); download.current = null; }
  }
  return <div className="space-y-6">
    <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><h1 className="flex items-center gap-2 text-2xl font-bold"><FileBarChart size={25} aria-hidden="true" />Reportes</h1><p className="mt-2 text-sm text-slate-500">Consultas operativas con datos reales y el alcance de tu perfil.</p><Link to="/" className="mt-2 inline-block text-sm font-semibold text-indigo-600 dark:text-indigo-300">Ver indicadores del panel operativo</Link></div><button disabled={busy || result.loading} onClick={() => { setError(''); setNotice(''); result.reload(); }} className={`${button} inline-flex items-center justify-center gap-2`}><RefreshCw size={16} aria-hidden="true" />Actualizar reporte</button></header>
    <section className={panel} aria-label="Filtros del reporte">
      <label className="block text-sm">Tipo de reporte<select disabled={busy} value={kind} onChange={event => changeKind(event.target.value as ReportKind)} className={field}>{Object.entries(reportLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <p className="mt-3 text-sm text-indigo-600 dark:text-indigo-300">Alcance: {scopeLabel(user!.roles[0], kind)}.</p>
      <form onSubmit={apply} className="mt-5"><fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <label className="text-sm">Buscar en el reporte<input type="search" maxLength={160} value={draft.q} onChange={event => setDraft(current => ({ ...current, q: event.target.value }))} className={field} placeholder="Nombre, código o datos del reporte" /></label>
        <label className="text-sm">Estado<select value={draft.status} onChange={event => setDraft(current => ({ ...current, status: event.target.value }))} className={field}><option value="">Todos los estados</option>{Object.entries(statusOptions(kind)).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label className="text-sm">Desde<input type="date" min="0001-01-01" max="9999-12-31" value={draft.from} onChange={event => setDraft(current => ({ ...current, from: event.target.value }))} className={field} /></label>
        <label className="text-sm">Hasta<input type="date" min="0001-01-01" max="9999-12-31" value={draft.to} onChange={event => setDraft(current => ({ ...current, to: event.target.value }))} className={field} /></label>
        <div className="flex flex-wrap gap-3 sm:col-span-2 xl:col-span-4"><button type="submit" className={`${button} bg-indigo-600 text-white`}>Aplicar filtros</button><button type="button" className={button} onClick={() => { setDraft({ ...emptyFilters }); setFilters({ ...emptyFilters }); setPage(0); setError(''); setNotice(''); }}>Limpiar filtros</button></div>
      </fieldset></form>
      <p className="mt-3 text-xs text-slate-500">{kind === 'ASSIGNMENTS' ? 'El rango se aplica a la fecha de asignación, incluyendo movimientos devueltos.' : 'El rango se aplica a la fecha de alta del registro.'} Se incluyen ambos días y se usa UTC.</p>
      {kind === 'ASSETS' && <p className="mt-2 text-xs text-slate-500">Estado operativo y condición física son distintos. La ubicación informada es la base del activo; el mapa muestra la del usuario cuando está asignado.</p>}
    </section>
    {pendingFilters && <p role="status" className="text-sm text-amber-700 dark:text-amber-300">Hay cambios sin aplicar. El listado conserva los filtros anteriores.</p>}
    {error && <p role="alert" className="rounded-lg border border-rose-300 p-4 text-sm">{error}</p>}
    {notice && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{notice}</p>}
    <section className={panel} aria-label="Resultados del reporte">
      <div className="flex flex-wrap items-center justify-between gap-4"><h2 className="font-semibold">{reportLabels[kind]}</h2>{canExport(user!.roles[0], kind) && <button disabled={busy || pendingFilters || result.loading || !result.data?.totalElements} onClick={() => void exportCsv()} className={`${button} inline-flex items-center gap-2`}><Download size={16} aria-hidden="true" />{busy ? 'Descargando…' : 'Exportar CSV'}</button>}</div>
      <p className="mt-2 text-xs text-slate-500">Exportación de inventario y asignaciones disponible únicamente para ADMIN y Soporte IT. El CSV incluye todos los resultados del filtro y admite hasta 10.000 registros.</p>
      {result.loading && <p role="status" className="py-6">Cargando reporte…</p>}
      {result.error && <div role="alert" className="py-5"><p>{result.error}</p><button onClick={result.reload} className={`${button} mt-3`}>Reintentar reporte</button></div>}
      {result.data && table && <><p className="mt-4 text-sm text-slate-500">{result.data.totalElements} registros encontrados</p>{table.rows.length === 0 ? <p className="py-8 text-sm text-slate-500">No hay resultados para este filtro.</p> : <>
        <div className="mt-4 hidden overflow-x-auto md:block"><table className="w-full text-left text-sm"><thead><tr>{table.columns.map(column => <th key={column} scope="col" className="whitespace-nowrap border-b border-slate-200 px-3 py-3 dark:border-white/10">{column}</th>)}</tr></thead><tbody>{table.rows.map(row => <tr key={row.id}>{row.cells.map((cell, index) => <td key={table.columns[index]} className="border-b border-slate-100 px-3 py-4 dark:border-white/5">{cell}</td>)}</tr>)}</tbody></table></div>
        <div className="mt-4 space-y-4 md:hidden">{table.rows.map(row => <article key={row.id} className="rounded-lg border border-slate-200 p-4 dark:border-white/10"><dl className="space-y-3">{row.cells.map((cell, index) => <div key={table.columns[index]}><dt className="text-xs text-slate-500">{table.columns[index]}</dt><dd className="mt-1 break-words text-sm">{cell}</dd></div>)}</dl></article>)}</div>
      </>}<footer className="mt-5 flex items-center justify-between gap-3 text-sm"><button disabled={busy || result.loading || page === 0} onClick={() => { setPage(value => value - 1); setNotice(''); }}>Anterior</button><span>Página {page + 1} de {Math.max(1, result.data.totalPages)}</span><button disabled={busy || result.loading || page + 1 >= result.data.totalPages} onClick={() => { setPage(value => value + 1); setNotice(''); }}>Siguiente</button></footer></>}
    </section>
  </div>;
}
