import { useMemo, useState, type FormEvent } from "react";
import { AlertCircle, CalendarDays, CheckCircle2, ChevronDown, Clock3, Eye, MapPin, Package, Plus, Search, Truck, X } from "lucide-react";

import { useAuth } from "../auth/useAuth";
import { hasAnyRole } from "../auth/roles";
import { loadDemoAssets, getAssetAssignedUserId } from "../features/assets/mockAssets";
import type { Asset } from "../features/assets/types";
import { loadUsers } from "../features/users/userStore";
import type { UserRecord } from "../features/users/types";
import { buildShipment, changeShipmentStatus, getNextShipmentStatuses, loadShipments, persistShipments } from "../features/shipments/shipmentStore";
import type { DeliveryMethod, ShipmentFormValues, ShipmentRecord, ShipmentStatus, ShipmentType } from "../features/shipments/types";

const SHIPMENT_TYPE_LABELS: Record<ShipmentType, string> = {
  ONBOARDING: "Ingreso de empleado",
  EQUIPMENT_CHANGE: "Cambio de equipamiento",
  NEW_EQUIPMENT: "Equipamiento nuevo o adicional",
  OFFBOARDING: "Egreso de empleado",
};

const DELIVERY_METHOD_LABELS: Record<DeliveryMethod, string> = {
  SHIPMENT: "Envío a domicilio",
  OFFICE_PICKUP: "Retiro por oficina",
};

const SHIPMENT_STATUS_LABELS: Record<ShipmentStatus, string> = {
  PENDING: "Pendiente de aprobación",
  APPROVED: "Aprobado",
  PREPARING: "En preparación",
  IN_TRANSIT: "En tránsito",
  DELIVERED: "Entregado",
  CANCELLED: "Cancelado",
};

const STATUS_STYLES: Record<ShipmentStatus, string> = {
  PENDING: "bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-400/10 dark:text-amber-300",
  APPROVED: "bg-blue-50 text-blue-700 ring-blue-600/20 dark:bg-blue-400/10 dark:text-blue-300",
  PREPARING: "bg-violet-50 text-violet-700 ring-violet-600/20 dark:bg-violet-400/10 dark:text-violet-300",
  IN_TRANSIT: "bg-indigo-50 text-indigo-700 ring-indigo-600/20 dark:bg-indigo-400/10 dark:text-indigo-300",
  DELIVERED: "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-400/10 dark:text-emerald-300",
  CANCELLED: "bg-slate-100 text-slate-600 ring-slate-500/20 dark:bg-white/10 dark:text-slate-300",
};

const EMPTY_FORM: ShipmentFormValues = {
  type: "ONBOARDING",
  recipientId: "",
  assetIds: [],
  deliveryMethod: "SHIPMENT",
  estimatedDeliveryDate: "",
  trackingNumber: "",
  notes: "",
};

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

function getStatusProgress(status: ShipmentStatus): number {
  const progress: Record<ShipmentStatus, number> = { PENDING: 15, APPROVED: 35, PREPARING: 55, IN_TRANSIT: 80, DELIVERED: 100, CANCELLED: 0 };
  return progress[status];
}

export default function ShipmentsPage() {
  const { user } = useAuth();
  const [shipments, setShipments] = useState<ShipmentRecord[]>(() => loadShipments());
  const [users] = useState<UserRecord[]>(() => loadUsers());
  const [assets] = useState<Asset[]>(() => loadDemoAssets());
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | ShipmentStatus>("ALL");
  const [methodFilter, setMethodFilter] = useState<"ALL" | DeliveryMethod>("ALL");
  const [showCreate, setShowCreate] = useState(false);
  const [selectedShipment, setSelectedShipment] = useState<ShipmentRecord | null>(null);
  const [form, setForm] = useState<ShipmentFormValues>(EMPTY_FORM);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const roles = user?.roles ?? [];
  const canManage = hasAnyRole(roles, ["ADMIN", "IT_SUPPORT"]);
  const activeUsers = users.filter((item) => item.status === "ACTIVE");
  const directReportIds = new Set(users.filter((item) => item.managerId === user?.id).map((item) => item.id));
  const visibleShipments = shipments.filter((shipment) => {
    if (hasAnyRole(roles, ["ADMIN", "IT_SUPPORT", "HR"])) return true;
    if (roles.includes("MANAGER")) return directReportIds.has(shipment.recipientId) || shipment.recipientId === user?.id;
    return shipment.recipientId === user?.id;
  });

  const filteredShipments = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase("es-AR");
    return visibleShipments.filter((shipment) => {
      const recipient = users.find((item) => item.id === shipment.recipientId);
      const shipmentAssets = shipment.assetIds.map((id) => assets.find((item) => item.id === id)).filter(Boolean) as Asset[];
      const matchesSearch = !normalized || [shipment.code, recipient?.fullName, recipient?.email, shipment.destination, shipment.trackingNumber, ...shipmentAssets.map((asset) => `${asset.code} ${asset.name} ${asset.model}`)].some((value) => value?.toLocaleLowerCase("es-AR").includes(normalized));
      const matchesStatus = statusFilter === "ALL" || shipment.status === statusFilter;
      const matchesMethod = methodFilter === "ALL" || shipment.deliveryMethod === methodFilter;
      return matchesSearch && matchesStatus && matchesMethod;
    }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [visibleShipments, users, assets, search, statusFilter, methodFilter]);

  const availableAssets = assets.filter((asset) => asset.status === "ACTIVE" && !getAssetAssignedUserId(asset) && !shipments.some((shipment) => shipment.status !== "DELIVERED" && shipment.status !== "CANCELLED" && shipment.assetIds.includes(asset.id)));
  const inProgressCount = visibleShipments.filter((shipment) => !["DELIVERED", "CANCELLED"].includes(shipment.status)).length;
  const transitCount = visibleShipments.filter((shipment) => shipment.status === "IN_TRANSIT").length;
  const deliveredCount = visibleShipments.filter((shipment) => shipment.status === "DELIVERED").length;

  function saveShipments(next: ShipmentRecord[], message: string) {
    if (!persistShipments(next)) {
      setFeedback({ type: "error", message: "No se pudieron guardar los cambios en este navegador." });
      return false;
    }
    setShipments(next);
    setFeedback({ type: "success", message });
    return true;
  }

  function createNewShipment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    try {
      const nextShipment = buildShipment(form, user.id, shipments);
      if (saveShipments([nextShipment, ...shipments], `Se creó el envío ${nextShipment.code}.`)) {
        setForm(EMPTY_FORM);
        setShowCreate(false);
      }
    } catch (error) {
      setFeedback({ type: "error", message: error instanceof Error ? error.message : "No se pudo crear el envío." });
    }
  }

  function updateStatus(shipment: ShipmentRecord, nextStatus: ShipmentStatus) {
    try {
      const updated = changeShipmentStatus(shipment, nextStatus);
      if (saveShipments(shipments.map((item) => item.id === shipment.id ? updated : item), `El envío ${shipment.code} ahora está: ${SHIPMENT_STATUS_LABELS[nextStatus].toLocaleLowerCase("es-AR")}.`)) {
        setSelectedShipment(updated);
      }
    } catch (error) {
      setFeedback({ type: "error", message: error instanceof Error ? error.message : "No se pudo actualizar el estado." });
    }
  }

  function toggleAsset(assetId: string, checked: boolean) {
    setForm((current) => ({ ...current, assetIds: checked ? [...current.assetIds, assetId] : current.assetIds.filter((id) => id !== assetId) }));
  }

  const stats = [
    { label: "En curso", value: inProgressCount, icon: Clock3, iconClass: "text-amber-600 bg-amber-50 dark:bg-amber-400/10 dark:text-amber-300" },
    { label: "En tránsito", value: transitCount, icon: Truck, iconClass: "text-indigo-600 bg-indigo-50 dark:bg-indigo-400/10 dark:text-indigo-300" },
    { label: "Entregados", value: deliveredCount, icon: CheckCircle2, iconClass: "text-emerald-600 bg-emerald-50 dark:bg-emerald-400/10 dark:text-emerald-300" },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 pb-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm font-medium text-indigo-600 dark:text-indigo-400"><Truck size={17} /> Operaciones</div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">Gestión de envíos</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-500 dark:text-slate-400">Prepará entregas de equipamiento, registrá retiros por oficina y seguí cada envío hasta su entrega.</p>
        </div>
        {canManage && <button type="button" onClick={() => { setFeedback(null); setForm(EMPTY_FORM); setShowCreate(true); }} className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"><Plus size={17} /> Crear envío</button>}
      </div>

      {feedback && <div role="status" className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${feedback.type === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-200" : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-200"}`}><AlertCircle size={18} className="mt-0.5 shrink-0" /><span>{feedback.message}</span><button type="button" aria-label="Cerrar aviso" onClick={() => setFeedback(null)} className="ml-auto rounded-md p-1 hover:bg-black/5 dark:hover:bg-white/10"><X size={15} /></button></div>}

      <div className="grid gap-4 sm:grid-cols-3">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return <div key={stat.label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#151922]"><div className="flex items-center justify-between"><span className="text-sm font-medium text-slate-500 dark:text-slate-400">{stat.label}</span><span className={`flex size-10 items-center justify-center rounded-xl ${stat.iconClass}`}><Icon size={19} /></span></div><p className="mt-3 text-3xl font-bold tracking-tight text-slate-950 dark:text-white">{stat.value}</p></div>;
        })}
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#151922]">
        <div className="border-b border-slate-200 p-4 dark:border-white/10 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row">
            <label className="relative block flex-1"><span className="sr-only">Buscar envíos</span><Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar por código, destinatario, activo o seguimiento..." className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-white/10 dark:bg-[#10131a] dark:text-white" /></label>
            <select aria-label="Filtrar por estado" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as "ALL" | ShipmentStatus)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-indigo-500 dark:border-white/10 dark:bg-[#10131a] dark:text-slate-200"><option value="ALL">Todos los estados</option>{Object.entries(SHIPMENT_STATUS_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
            <select aria-label="Filtrar por método de entrega" value={methodFilter} onChange={(event) => setMethodFilter(event.target.value as "ALL" | DeliveryMethod)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 outline-none focus:border-indigo-500 dark:border-white/10 dark:bg-[#10131a] dark:text-slate-200"><option value="ALL">Todos los métodos</option>{Object.entries(DELIVERY_METHOD_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          </div>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">Mostrando {filteredShipments.length} de {visibleShipments.length} envíos visibles para tu perfil.</p>
        </div>

        {filteredShipments.length === 0 ? <div className="flex flex-col items-center px-6 py-16 text-center"><span className="flex size-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-400"><Package size={25} /></span><h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">No hay envíos para mostrar</h2><p className="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">Probá cambiar los filtros o creá un envío nuevo si tu perfil tiene permisos de gestión.</p></div> : <div className="divide-y divide-slate-100 dark:divide-white/5">{filteredShipments.map((shipment) => {
          const recipient = users.find((item) => item.id === shipment.recipientId);
          const shipmentAssets = shipment.assetIds.map((id) => assets.find((item) => item.id === id)).filter(Boolean) as Asset[];
          const nextStatuses = canManage ? getNextShipmentStatuses(shipment) : [];
          return <article key={shipment.id} className="p-4 transition hover:bg-slate-50/70 dark:hover:bg-white/[0.02] sm:p-5"><div className="flex flex-col gap-4 xl:flex-row xl:items-center"><div className="flex min-w-0 flex-1 items-start gap-3"><span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-400/10 dark:text-indigo-300"><Package size={20} /></span><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-slate-950 dark:text-white">{shipment.code}</h3><span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${STATUS_STYLES[shipment.status]}`}>{SHIPMENT_STATUS_LABELS[shipment.status]}</span></div><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{SHIPMENT_TYPE_LABELS[shipment.type]} · {recipient?.fullName ?? "Destinatario no disponible"}</p><div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400"><span className="inline-flex items-center gap-1"><Package size={13} /> {shipmentAssets.map((asset) => asset.code).join(", ") || `${shipment.assetIds.length} activo(s)`}</span><span className="inline-flex items-center gap-1"><CalendarDays size={13} /> Entrega estimada: {formatDate(shipment.estimatedDeliveryDate)}</span><span className="inline-flex items-center gap-1"><MapPin size={13} /> {DELIVERY_METHOD_LABELS[shipment.deliveryMethod]}</span></div><div className="mt-3 h-1.5 max-w-xl overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"><div className={`h-full rounded-full ${shipment.status === "CANCELLED" ? "bg-slate-400" : shipment.status === "DELIVERED" ? "bg-emerald-500" : "bg-indigo-500"}`} style={{ width: `${getStatusProgress(shipment.status)}%` }} /></div></div></div><div className="flex flex-wrap items-center gap-2 xl:justify-end">{canManage && nextStatuses.length > 0 && <div className="relative"><select aria-label={`Cambiar estado de ${shipment.code}`} value="" onChange={(event) => { if (event.target.value) updateStatus(shipment, event.target.value as ShipmentStatus); }} className="max-w-full appearance-none rounded-lg border border-slate-200 bg-white py-2 pl-3 pr-8 text-xs font-semibold text-slate-700 outline-none hover:border-indigo-300 focus:border-indigo-500 dark:border-white/10 dark:bg-[#10131a] dark:text-slate-200"><option value="">Actualizar estado</option>{nextStatuses.map((status) => <option key={status} value={status}>{SHIPMENT_STATUS_LABELS[status]}</option>)}</select><ChevronDown size={13} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400" /></div>}<button type="button" onClick={() => setSelectedShipment(shipment)} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5"><Eye size={15} /> Ver detalle</button></div></div></article>;
        })}</div>}
      </section>

      {showCreate && <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowCreate(false); }}><section role="dialog" aria-modal="true" aria-labelledby="shipment-create-title" className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl dark:bg-[#151922] sm:rounded-2xl sm:p-6"><div className="flex items-start justify-between gap-4"><div><h2 id="shipment-create-title" className="text-lg font-bold text-slate-950 dark:text-white">Crear envío</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">El destinatario y la dirección se toman del registro de usuarios.</p></div><button type="button" onClick={() => setShowCreate(false)} aria-label="Cerrar formulario" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"><X size={18} /></button></div><form onSubmit={createNewShipment} className="mt-5 space-y-5"><div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Motivo del envío<select required value={form.type} onChange={(event) => setForm((current) => ({ ...current, type: event.target.value as ShipmentType }))} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-white/10 dark:bg-[#10131a] dark:text-white">{Object.entries(SHIPMENT_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Destinatario<select required value={form.recipientId} onChange={(event) => setForm((current) => ({ ...current, recipientId: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-white/10 dark:bg-[#10131a] dark:text-white"><option value="">Seleccionar usuario</option>{activeUsers.map((item) => <option key={item.id} value={item.id}>{item.fullName} · {item.department}</option>)}</select></label><label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Método de entrega<select required value={form.deliveryMethod} onChange={(event) => setForm((current) => ({ ...current, deliveryMethod: event.target.value as DeliveryMethod }))} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-white/10 dark:bg-[#10131a] dark:text-white"><option value="SHIPMENT">Envío a domicilio</option><option value="OFFICE_PICKUP">Retiro por oficina</option></select></label><label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Fecha estimada de entrega<input required type="date" value={form.estimatedDeliveryDate} onChange={(event) => setForm((current) => ({ ...current, estimatedDeliveryDate: event.target.value }))} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-white/10 dark:bg-[#10131a] dark:text-white" /></label>{form.deliveryMethod === "SHIPMENT" && <label className="block text-sm font-medium text-slate-700 dark:text-slate-200 sm:col-span-2">Código de seguimiento <span className="font-normal text-slate-400">(opcional)</span><input value={form.trackingNumber} onChange={(event) => setForm((current) => ({ ...current, trackingNumber: event.target.value }))} placeholder="Ej. TRK-AR-123456" className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-white/10 dark:bg-[#10131a] dark:text-white" /></label>}</div><fieldset><legend className="text-sm font-semibold text-slate-800 dark:text-slate-100">Activos incluidos <span className="font-normal text-slate-400">({form.assetIds.length} seleccionados)</span></legend><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Solo aparecen activos activos, sin asignación vigente ni incluidos en otro envío pendiente.</p><div className="mt-2 max-h-48 space-y-2 overflow-y-auto rounded-xl border border-slate-200 p-3 dark:border-white/10">{availableAssets.length === 0 ? <p className="py-3 text-sm text-slate-500 dark:text-slate-400">No hay activos disponibles para enviar.</p> : availableAssets.map((asset) => <label key={asset.id} className="flex cursor-pointer items-start gap-3 rounded-lg p-2 hover:bg-slate-50 dark:hover:bg-white/5"><input type="checkbox" checked={form.assetIds.includes(asset.id)} onChange={(event) => toggleAsset(asset.id, event.target.checked)} className="mt-1 size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" /><span className="min-w-0 flex-1"><span className="block text-sm font-medium text-slate-800 dark:text-slate-100">{asset.code} · {asset.name}</span><span className="block text-xs text-slate-500 dark:text-slate-400">{asset.model} · {asset.category}</span></span></label>)}</div></fieldset><label className="block text-sm font-medium text-slate-700 dark:text-slate-200">Observaciones <span className="font-normal text-slate-400">(opcional)</span><textarea rows={3} value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} placeholder="Instrucciones para preparar o coordinar la entrega..." className="mt-1.5 w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-white/10 dark:bg-[#10131a] dark:text-white" /></label><div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 dark:border-white/10 sm:flex-row sm:justify-end"><button type="button" onClick={() => setShowCreate(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5">Cancelar</button><button type="submit" disabled={form.assetIds.length === 0} className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50">Crear envío</button></div></form></section></div>}

      {selectedShipment && <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedShipment(null); }}><section role="dialog" aria-modal="true" aria-labelledby="shipment-detail-title" className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl dark:bg-[#151922] sm:rounded-2xl sm:p-6"><div className="flex items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">Detalle del envío</p><h2 id="shipment-detail-title" className="mt-1 text-xl font-bold text-slate-950 dark:text-white">{selectedShipment.code}</h2><span className={`mt-2 inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${STATUS_STYLES[selectedShipment.status]}`}>{SHIPMENT_STATUS_LABELS[selectedShipment.status]}</span></div><button type="button" onClick={() => setSelectedShipment(null)} aria-label="Cerrar detalle" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"><X size={18} /></button></div><div className="mt-6 space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div><p className="text-xs text-slate-500 dark:text-slate-400">Motivo</p><p className="mt-1 text-sm font-medium text-slate-900 dark:text-white">{SHIPMENT_TYPE_LABELS[selectedShipment.type]}</p></div><div><p className="text-xs text-slate-500 dark:text-slate-400">Destinatario</p><p className="mt-1 text-sm font-medium text-slate-900 dark:text-white">{users.find((item) => item.id === selectedShipment.recipientId)?.fullName ?? "No disponible"}</p></div><div><p className="text-xs text-slate-500 dark:text-slate-400">Método de entrega</p><p className="mt-1 text-sm font-medium text-slate-900 dark:text-white">{DELIVERY_METHOD_LABELS[selectedShipment.deliveryMethod]}</p></div><div><p className="text-xs text-slate-500 dark:text-slate-400">Fecha estimada</p><p className="mt-1 text-sm font-medium text-slate-900 dark:text-white">{formatDate(selectedShipment.estimatedDeliveryDate)}</p></div><div className="sm:col-span-2"><p className="text-xs text-slate-500 dark:text-slate-400">Destino registrado</p><p className="mt-1 text-sm font-medium text-slate-900 dark:text-white">{selectedShipment.destination}</p></div>{selectedShipment.trackingNumber && <div className="sm:col-span-2"><p className="text-xs text-slate-500 dark:text-slate-400">Código de seguimiento</p><p className="mt-1 text-sm font-medium text-slate-900 dark:text-white">{selectedShipment.trackingNumber}</p></div>}</div><div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Activos incluidos</p><div className="mt-2 space-y-2">{selectedShipment.assetIds.map((id) => { const asset = assets.find((item) => item.id === id); return <div key={id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-3 dark:border-white/10"><Package size={17} className="text-indigo-600 dark:text-indigo-400" /><div><p className="text-sm font-medium text-slate-900 dark:text-white">{asset ? `${asset.code} · ${asset.name}` : id}</p>{asset && <p className="text-xs text-slate-500 dark:text-slate-400">{asset.model}</p>}</div></div>; })}</div></div>{selectedShipment.notes && <div><p className="text-xs text-slate-500 dark:text-slate-400">Observaciones</p><p className="mt-1 whitespace-pre-wrap text-sm text-slate-700 dark:text-slate-300">{selectedShipment.notes}</p></div>}<div className="grid gap-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-500 dark:bg-white/[0.03] dark:text-slate-400 sm:grid-cols-2"><p>Creado: {formatDate(selectedShipment.createdAt)}</p><p>Última actualización: {formatDate(selectedShipment.updatedAt)}</p>{selectedShipment.deliveredAt && <p className="sm:col-span-2">Entregado: {formatDate(selectedShipment.deliveredAt)}</p>}</div></div><div className="mt-6 flex justify-end border-t border-slate-100 pt-4 dark:border-white/10"><button type="button" onClick={() => setSelectedShipment(null)} className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200">Cerrar</button></div></section></div>}
    </div>
  );
}
