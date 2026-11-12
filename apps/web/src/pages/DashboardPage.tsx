import { Activity, Bell, ClipboardList, Package, RefreshCw, Truck, Users } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Link } from 'react-router';
import { useApi } from '../hooks/useApi';
import { useLiveRefresh } from '../hooks/useLiveRefresh';
import { scopeLabels, type Dashboard, type DistributionEntry } from '../features/dashboard/api';
import { statusLabels } from '../features/requests/api';

const panel = 'rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#11141b]';
const format = (value: number) => value.toLocaleString('es-AR');
function Metric({ title, value, detail, scope, icon: Icon, href }: { title: string; value: number; detail: string; scope: string; icon: LucideIcon; href: string }) {
  return <article aria-label={title} className={panel}>
    <div className="flex items-start justify-between gap-3"><div><h3 className="text-sm font-medium text-slate-600 dark:text-slate-400">{title}</h3><p className="mt-3 text-3xl font-bold" data-metric-value>{format(value)}</p></div><Icon size={22} className="shrink-0 text-indigo-600 dark:text-indigo-300" aria-hidden="true" /></div>
    <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">{detail}</p><p className="mt-2 text-xs text-slate-500">{scope}</p><Link to={href} className="mt-4 inline-block text-sm font-semibold text-indigo-700 dark:text-indigo-300">Consultar {title.toLowerCase()}</Link>
  </article>;
}
function Distribution({ title, entries, scope }: { title: string; entries: DistributionEntry[]; scope: string }) {
  const total = entries.reduce((sum, item) => sum + item.count, 0);
  return <section aria-label={title} className={panel}><h2 className="font-semibold">{title}</h2><p className="mt-1 text-xs text-slate-500">{scope}</p>
    {total === 0 ? <p className="mt-5 text-sm text-slate-500">No hay registros en este alcance.</p> : <ul className="mt-5 max-h-80 space-y-4 overflow-y-auto">{entries.map(item => <li key={item.key}><div className="flex items-start justify-between gap-3 text-sm"><span className="min-w-0 break-words">{item.label}</span><span className="shrink-0 font-semibold">{format(item.count)}</span></div><div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${item.count / total * 100}%` }} /></div></li>)}</ul>}
  </section>;
}
export default function DashboardPage() {
  const result = useApi<Dashboard>('/dashboard');
  useLiveRefresh(result.reload);
  const data = result.data;
  const metrics = data?.metrics;
  return <div className="space-y-8">
    <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><div className="mb-3 inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300"><Activity size={14} aria-hidden="true" />Panel operativo</div><h1 className="text-2xl font-bold sm:text-3xl">Resumen de operaciones</h1><p className="mt-2 text-sm text-slate-600 dark:text-slate-400">Indicadores actuales según tus permisos. Los alcances pueden variar entre módulos.</p></div><button type="button" disabled={result.loading} onClick={result.reload} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold disabled:opacity-50 dark:border-white/15"><RefreshCw size={16} aria-hidden="true" />Actualizar indicadores</button></header>
    {result.loading && <p role="status">Cargando indicadores…</p>}
    {result.error && <div role="alert" className={panel}><p>{result.error}</p><button type="button" onClick={result.reload} className="mt-3 font-semibold text-indigo-600 dark:text-indigo-300">Reintentar</button></div>}
    {data && metrics && <>
      <p className="text-xs text-slate-500">Actualizado: <time dateTime={data.generatedAt}>{new Date(data.generatedAt).toLocaleString('es-AR')}</time>. Fechas de vencimiento calculadas en UTC.</p>
      <section aria-label="Indicadores generales" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric title="Activos" value={metrics.assets.total} detail={`${format(metrics.assets.assigned)} asignados · ${format(metrics.assets.available)} disponibles · ${format(metrics.assets.reserved)} reservados en envíos`} scope={scopeLabels[data.scopes.assets]} icon={Package} href="/activos" />
        <Metric title="Usuarios" value={metrics.users.total} detail={`${format(metrics.users.active)} activos · ${format(metrics.users.inactive)} inactivos`} scope={scopeLabels[data.scopes.users]} icon={Users} href="/usuarios" />
        <Metric title="Solicitudes" value={metrics.requests.open} detail={`${format(metrics.requests.total)} en total · ${format(metrics.requests.pendingApproval)} pendientes de aprobación`} scope={scopeLabels[data.scopes.requests]} icon={ClipboardList} href="/solicitudes" />
        <Metric title="Envíos" value={metrics.shipments.open} detail={`${format(metrics.shipments.total)} en total · ${format(metrics.shipments.overdue)} atrasados`} scope={scopeLabels[data.scopes.shipments]} icon={Truck} href="/envios" />
      </section>
      <p className="text-xs text-slate-500">Solicitudes y envíos muestran los abiertos. Disponibles: activos operativos sin asignación ni reserva de envío. Asignados y reservados pueden superponerse.</p>
      <section aria-label="Atención y seguimiento" className="grid gap-4 md:grid-cols-3">
        <article className={panel}><h2 className="flex items-center gap-2 font-semibold"><Bell size={18} aria-hidden="true" />Alertas</h2><p className="mt-3 text-sm">{format(metrics.alerts.active)} activas · {format(metrics.alerts.critical)} críticas · {format(metrics.alerts.unacknowledged)} sin tu reconocimiento.</p><p className="mt-2 text-xs text-slate-500">Según tus permisos sobre cada recurso.</p><Link to="/alertas" className="mt-4 inline-block text-sm font-semibold text-indigo-700 dark:text-indigo-300">Ver alertas</Link></article>
        <article className={panel}><h2 className="font-semibold">Ciclo del empleado</h2><p className="mt-3 text-sm">{format(metrics.lifecycles.onboarding)} incorporaciones · {format(metrics.lifecycles.offboarding)} egresos en curso.</p><p className="mt-2 text-sm">{format(metrics.lifecycles.pendingReturns)} equipos pendientes de devolución en egresos.</p><p className="mt-2 text-xs text-slate-500">{scopeLabels[data.scopes.users]}</p><Link to="/ciclo-empleado" className="mt-4 inline-block text-sm font-semibold text-indigo-700 dark:text-indigo-300">Ver procesos</Link></article>
        <article className={panel}><h2 className="font-semibold">Renovaciones</h2><p className="mt-3 text-sm">{format(metrics.renewals.upcoming)} previstas en los próximos 30 días · {format(metrics.renewals.overdue)} vencidas.</p><p className="mt-2 text-xs text-slate-500">{scopeLabels[data.scopes.assets]}. Consultá las fechas desde el detalle del activo.</p><Link to="/activos" className="mt-4 inline-block text-sm font-semibold text-indigo-700 dark:text-indigo-300">Ver activos</Link></article>
      </section>
      <div className="grid gap-4 xl:grid-cols-3"><Distribution title="Activos por categoría" entries={data.distributions.assetCategories} scope={scopeLabels[data.scopes.assets]} /><Distribution title="Solicitudes por estado" entries={data.distributions.requestStatuses.map(item => ({ ...item, label: statusLabels[item.key] ?? item.label }))} scope={scopeLabels[data.scopes.requests]} /><Distribution title="Usuarios por área" entries={data.distributions.departments} scope={scopeLabels[data.scopes.users]} /></div>
    </>}
  </div>;
}
