import { useMemo, useState } from "react";
import { AlertCircle, AlertTriangle, BellRing, Check, Clock3, ExternalLink, Filter, RefreshCw, Search, ShieldAlert } from "lucide-react";
import { Link } from "react-router";

import { useAuth } from "../auth/useAuth";
import type { AlertCategory, AlertRecord, AlertSeverity } from "../features/alerts/alertStore";
import { buildAlerts, formatAlertDate, getAlertCounts, loadAcknowledgedAlertIds, persistAcknowledgedAlertIds } from "../features/alerts/alertStore";

type AlertFilter = "ALL" | AlertCategory;
type SeverityFilter = "ALL" | AlertSeverity;
type StatusFilter = "ACTIVE" | "ACKNOWLEDGED" | "ALL";

const TODAY = new Date().toISOString().slice(0, 10);
const CATEGORY_LABELS: Record<AlertCategory, string> = { ASSET: "Activos", SHIPMENT: "Envíos", REQUEST: "Solicitudes", ASSIGNMENT: "Asignaciones" };
const SEVERITY_LABELS: Record<AlertSeverity, string> = { CRITICAL: "Crítica", HIGH: "Alta", MEDIUM: "Media", LOW: "Baja" };
const SEVERITY_STYLES: Record<AlertSeverity, string> = {
  CRITICAL: "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-400/20 dark:bg-rose-500/10 dark:text-rose-300",
  HIGH: "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-400/20 dark:bg-orange-500/10 dark:text-orange-300",
  MEDIUM: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-300",
  LOW: "border-slate-200 bg-slate-50 text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300",
};

function MetricCard({ label, value, detail, icon: Icon, tone = "indigo" }: { label: string; value: number; detail: string; icon: typeof BellRing; tone?: "indigo" | "rose" | "orange" | "slate" }) {
  const styles = {
    indigo: "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300",
    rose: "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
    orange: "bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300",
    slate: "bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300",
  };
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#11141b]">
      <div className="flex items-start justify-between gap-3">
        <div><p className="text-sm font-medium text-slate-600 dark:text-slate-400">{label}</p><p className="mt-2 text-3xl font-bold tracking-tight text-slate-950 dark:text-white">{value}</p><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{detail}</p></div>
        <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${styles[tone]}`}><Icon size={19} aria-hidden="true" /></span>
      </div>
    </article>
  );
}

function AlertItem({ alert, acknowledged, onToggle }: { alert: AlertRecord; acknowledged: boolean; onToggle: (id: string) => void }) {
  const Icon = alert.severity === "CRITICAL" ? ShieldAlert : alert.severity === "HIGH" ? AlertTriangle : AlertCircle;
  return (
    <article className={`rounded-xl border bg-white p-4 shadow-sm transition-colors dark:bg-[#11141b] sm:p-5 ${acknowledged ? "border-slate-200 opacity-75 dark:border-white/10" : "border-slate-200 dark:border-white/10"}`}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${alert.severity === "CRITICAL" ? "bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-300" : alert.severity === "HIGH" ? "bg-orange-50 text-orange-600 dark:bg-orange-500/10 dark:text-orange-300" : "bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300"}`}><Icon size={20} aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold text-slate-900 dark:text-white">{alert.title}</h2><span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${SEVERITY_STYLES[alert.severity]}`}>{SEVERITY_LABELS[alert.severity]}</span>{acknowledged && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 dark:bg-white/[0.06] dark:text-slate-300">Revisada</span>}</div>
          <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-400">{alert.description}</p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500 dark:text-slate-400"><span>{CATEGORY_LABELS[alert.category]}</span><span>Referencia: {alert.reference}</span><span className="inline-flex items-center gap-1"><Clock3 size={13} aria-hidden="true" />{formatAlertDate(alert.occurredAt)}</span></div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Link to={alert.href} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/[0.05]">Ver módulo <ExternalLink size={14} aria-hidden="true" /></Link>
            <button type="button" onClick={() => onToggle(alert.id)} className={`inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${acknowledged ? "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.06]" : "bg-indigo-600 text-white hover:bg-indigo-700"}`}>{acknowledged ? "Reabrir alerta" : <><Check size={15} aria-hidden="true" /> Marcar como revisada</>}</button>
          </div>
        </div>
      </div>
    </article>
  );
}

export default function AlertsPage() {
  const { user } = useAuth();
  const [refreshState, setRefreshState] = useState({ today: TODAY, revision: 0 });
  const [acknowledgedIds, setAcknowledgedIds] = useState<string[]>(() => loadAcknowledgedAlertIds());
  const [categoryFilter, setCategoryFilter] = useState<AlertFilter>("ALL");
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>("ALL");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ACTIVE");
  const [search, setSearch] = useState("");

  const alerts = useMemo(() => user ? buildAlerts(user, refreshState.today) : [], [user, refreshState]);
  const counts = useMemo(() => getAlertCounts(alerts, acknowledgedIds), [alerts, acknowledgedIds]);
  const filteredAlerts = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase("es-AR");
    return alerts.filter((alert) => {
      const isAcknowledged = acknowledgedIds.includes(alert.id);
      if (statusFilter === "ACTIVE" && isAcknowledged) return false;
      if (statusFilter === "ACKNOWLEDGED" && !isAcknowledged) return false;
      if (categoryFilter !== "ALL" && alert.category !== categoryFilter) return false;
      if (severityFilter !== "ALL" && alert.severity !== severityFilter) return false;
      if (normalized && ![alert.title, alert.description, alert.reference, CATEGORY_LABELS[alert.category], SEVERITY_LABELS[alert.severity]].some((value) => value.toLocaleLowerCase("es-AR").includes(normalized))) return false;
      return true;
    });
  }, [alerts, acknowledgedIds, statusFilter, categoryFilter, severityFilter, search]);

  function toggleAcknowledged(id: string) {
    const next = acknowledgedIds.includes(id) ? acknowledgedIds.filter((item) => item !== id) : [...acknowledgedIds, id];
    if (persistAcknowledgedAlertIds(next)) setAcknowledgedIds(next);
  }

  function refreshAlerts() {
    setRefreshState((current) => ({ today: new Date().toISOString().slice(0, 10), revision: current.revision + 1 }));
  }

  function acknowledgeAllVisible() {
    const next = [...new Set([...acknowledgedIds, ...filteredAlerts.map((alert) => alert.id)])];
    if (persistAcknowledgedAlertIds(next)) setAcknowledgedIds(next);
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 pb-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div><div className="mb-2 flex items-center gap-2 text-sm font-medium text-indigo-600 dark:text-indigo-400"><BellRing size={17} aria-hidden="true" /> Centro de control</div><h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">Alertas operativas</h1><p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-400">Priorizá situaciones que requieren seguimiento en activos, asignaciones, solicitudes y envíos.</p></div>
        <button type="button" onClick={refreshAlerts} className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200 dark:hover:bg-white/[0.06]"><RefreshCw size={16} aria-hidden="true" /> Actualizar alertas</button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Alertas activas" value={counts.active} detail={`${counts.total} situaciones detectadas`} icon={BellRing} />
        <MetricCard label="Críticas" value={counts.critical} detail="Requieren atención prioritaria" icon={ShieldAlert} tone="rose" />
        <MetricCard label="Prioridad alta" value={counts.high} detail="Conviene gestionarlas pronto" icon={AlertTriangle} tone="orange" />
        <MetricCard label="Revisadas" value={acknowledgedIds.filter((id) => alerts.some((alert) => alert.id === id)).length} detail="Alertas marcadas como revisadas" icon={Check} tone="slate" />
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#11141b] sm:p-5">
        <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-200"><Filter size={16} aria-hidden="true" /> Filtrar alertas</div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div><label htmlFor="alert-search" className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">Buscar</label><div className="relative"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" /><input id="alert-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Título, referencia..." className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 dark:border-white/10 dark:bg-white/[0.03] dark:text-white" /></div></div>
          <div><label htmlFor="alert-category" className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">Categoría</label><select id="alert-category" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value as AlertFilter)} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 dark:border-white/10 dark:bg-[#11141b] dark:text-white"><option value="ALL">Todas las categorías</option><option value="ASSET">Activos</option><option value="ASSIGNMENT">Asignaciones</option><option value="SHIPMENT">Envíos</option><option value="REQUEST">Solicitudes</option></select></div>
          <div><label htmlFor="alert-severity" className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">Prioridad</label><select id="alert-severity" value={severityFilter} onChange={(event) => setSeverityFilter(event.target.value as SeverityFilter)} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 dark:border-white/10 dark:bg-[#11141b] dark:text-white"><option value="ALL">Todas las prioridades</option><option value="CRITICAL">Crítica</option><option value="HIGH">Alta</option><option value="MEDIUM">Media</option><option value="LOW">Baja</option></select></div>
          <div><label htmlFor="alert-status" className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-400">Estado</label><select id="alert-status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as StatusFilter)} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 dark:border-white/10 dark:bg-[#11141b] dark:text-white"><option value="ACTIVE">Activas</option><option value="ACKNOWLEDGED">Revisadas</option><option value="ALL">Todas</option></select></div>
        </div>
        <div className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4 dark:border-white/[0.06] sm:flex-row sm:items-center sm:justify-between"><p className="text-sm text-slate-500 dark:text-slate-400">{filteredAlerts.length} {filteredAlerts.length === 1 ? "alerta encontrada" : "alertas encontradas"}</p><button type="button" onClick={acknowledgeAllVisible} disabled={filteredAlerts.length === 0 || filteredAlerts.every((alert) => acknowledgedIds.includes(alert.id))} className="inline-flex h-9 items-center justify-center gap-2 self-start rounded-lg px-3 text-sm font-semibold text-indigo-700 transition-colors hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-indigo-300 dark:hover:bg-indigo-500/10 sm:self-auto"><Check size={15} aria-hidden="true" /> Marcar visibles como revisadas</button></div>
      </section>

      <section className="space-y-3" aria-label="Listado de alertas">
        {filteredAlerts.map((alert) => <AlertItem key={alert.id} alert={alert} acknowledged={acknowledgedIds.includes(alert.id)} onToggle={toggleAcknowledged} />)}
        {filteredAlerts.length === 0 && <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-white/15 dark:bg-[#11141b]"><span className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300"><Check size={22} aria-hidden="true" /></span><h2 className="mt-4 font-semibold text-slate-900 dark:text-white">No hay alertas para mostrar</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Probá cambiar los filtros o actualizá las alertas para revisar los datos más recientes.</p></div>}
      </section>
      <p className="text-xs leading-5 text-slate-500 dark:text-slate-400">Las alertas se calculan a partir de los datos de demostración guardados en este navegador. Marcar una alerta como revisada solo registra el seguimiento visual; no modifica el estado del activo, envío o solicitud asociado.</p>
    </div>
  );
}
