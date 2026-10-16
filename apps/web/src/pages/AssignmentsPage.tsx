import { useMemo, useState } from "react";
import { ArrowDownToLine, ClipboardCheck, Clock3, Laptop, Plus, Search, UserRound, X } from "lucide-react";
import { useAuth } from "../auth/useAuth";
import { loadDemoAssets, persistDemoAssets } from "../features/assets/mockAssets";
import { ASSET_CONDITION_LABELS, type Asset, type AssetCondition } from "../features/assets/types";
import { loadUsers } from "../features/users/userStore";
import type { UserRecord } from "../features/users/types";
import { createAssignment, loadAssignments, persistAssignments, updateAssetAssignment } from "../features/assignments/assignmentStore";
import type { AssetAssignment, AssignmentFormValues } from "../features/assignments/types";

const inputClass = "min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-white/10 dark:bg-[#11141b] dark:text-slate-200 dark:focus:border-indigo-400";
const currentDate = new Date();
const currentMonth = currentDate.getMonth();
const currentYear = currentDate.getFullYear();
type ViewFilter = "ACTIVE" | "HISTORY" | "ALL";
type ModalState = { mode: "assign" } | { mode: "return"; assignment: AssetAssignment } | null;
type Notice = { type: "success" | "warning"; text: string };

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("es-AR", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

function StatusBadge({ active }: { active: boolean }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${active ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300" : "bg-slate-100 text-slate-600 dark:bg-white/[0.07] dark:text-slate-400"}`}>{active ? "Asignado" : "Devuelto"}</span>;
}

function Metric({ label, value, icon: Icon }: { label: string; value: number; icon: typeof Laptop }) {
  return <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#11141b]"><div className="flex items-center justify-between gap-3"><p className="text-sm font-medium text-slate-600 dark:text-slate-400">{label}</p><span className="flex size-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"><Icon size={18} aria-hidden="true" /></span></div><p className="mt-3 text-3xl font-bold tracking-tight text-slate-950 dark:text-white">{value}</p></article>;
}

export default function AssignmentsPage() {
  const { user: authenticatedUser } = useAuth();
  const [assets, setAssets] = useState<Asset[]>(() => loadDemoAssets());
  const [users] = useState<UserRecord[]>(() => loadUsers());
  const [assignments, setAssignments] = useState<AssetAssignment[]>(() => loadAssignments());
  const [query, setQuery] = useState("");
  const [viewFilter, setViewFilter] = useState<ViewFilter>("ACTIVE");
  const [modal, setModal] = useState<ModalState>(null);
  const [form, setForm] = useState<AssignmentFormValues>({ assetId: "", userId: "", notes: "" });
  const [returnCondition, setReturnCondition] = useState<AssetCondition>("GOOD");
  const [returnNotes, setReturnNotes] = useState("");
  const [notice, setNotice] = useState<Notice | null>(null);

  const activeAssignments = assignments.filter((item) => item.status === "ACTIVE");
  const availableAssets = assets.filter((asset) => asset.status === "ACTIVE" && !activeAssignments.some((item) => item.assetId === asset.id) && !asset.assignedUserId);
  const activeUsers = users.filter((item) => item.status === "ACTIVE").sort((a, b) => a.fullName.localeCompare(b.fullName, "es-AR"));

  const visibleAssignments = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("es-AR");
    return assignments.filter((assignment) => {
      if (viewFilter === "ACTIVE" && assignment.status !== "ACTIVE") return false;
      if (viewFilter === "HISTORY" && assignment.status !== "RETURNED") return false;
      const asset = assets.find((item) => item.id === assignment.assetId);
      const assignedUser = users.find((item) => item.id === assignment.userId);
      const assignedBy = users.find((item) => item.id === assignment.assignedByUserId);
      const searchable = [asset?.code ?? "", asset?.name ?? "", asset?.model ?? "", assignedUser?.fullName ?? "", assignedUser?.email ?? "", assignedBy?.fullName ?? "", assignment.notes, assignment.returnNotes];
      return !normalizedQuery || searchable.some((value) => value.toLocaleLowerCase("es-AR").includes(normalizedQuery));
    }).sort((a, b) => new Date(b.assignedAt).getTime() - new Date(a.assignedAt).getTime());
  }, [assignments, assets, users, query, viewFilter]);

  const returnedThisMonth = assignments.filter((item) => {
    if (!item.returnedAt) return false;
    const returnedDate = new Date(item.returnedAt);
    return returnedDate.getMonth() === currentMonth && returnedDate.getFullYear() === currentYear;
  }).length;

  function closeModal() {
    setModal(null);
    setForm({ assetId: "", userId: "", notes: "" });
    setReturnNotes("");
  }

  function openAssignModal() {
    setForm({ assetId: availableAssets[0]?.id ?? "", userId: activeUsers[0]?.id ?? "", notes: "" });
    setModal({ mode: "assign" });
  }

  function handleAssign(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const asset = assets.find((item) => item.id === form.assetId);
    const recipient = users.find((item) => item.id === form.userId);
    if (!asset || asset.status !== "ACTIVE" || asset.assignedUserId || activeAssignments.some((item) => item.assetId === asset.id)) {
      setNotice({ type: "warning", text: "El activo seleccionado ya no está disponible para asignación." });
      return;
    }
    if (!recipient || recipient.status !== "ACTIVE") {
      setNotice({ type: "warning", text: "Elegí una persona activa para recibir el activo." });
      return;
    }
    const assignment = createAssignment(form, assets, authenticatedUser?.id ?? "demo-support");
    const nextAsset = updateAssetAssignment(asset, recipient.id);
    const nextAssets = assets.map((item) => item.id === nextAsset.id ? nextAsset : item);
    const nextAssignments = [assignment, ...assignments];
    const assetsSaved = persistDemoAssets(nextAssets);
    const assignmentsSaved = persistAssignments(nextAssignments);
    setAssets(nextAssets);
    setAssignments(nextAssignments);
    setNotice({ type: assetsSaved && assignmentsSaved ? "success" : "warning", text: assetsSaved && assignmentsSaved ? `Se asignó ${asset.code} a ${recipient.fullName}. Se registró el evento en el historial local.` : "La asignación se reflejó en pantalla, pero no se pudo confirmar el guardado completo en el navegador." });
    closeModal();
  }

  function handleReturn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!modal || modal.mode !== "return") return;
    const assignment = assignments.find((item) => item.id === modal.assignment.id);
    if (!assignment || assignment.status !== "ACTIVE") {
      setNotice({ type: "warning", text: "La asignación ya no está activa." });
      closeModal();
      return;
    }
    const timestamp = new Date().toISOString();
    const nextAssignments = assignments.map((item) => item.id === assignment.id ? { ...item, status: "RETURNED" as const, returnedAt: timestamp, returnedCondition: returnCondition, returnNotes: returnNotes.trim() } : item);
    const asset = assets.find((item) => item.id === assignment.assetId);
    const nextAssets = asset ? assets.map((item) => item.id === asset.id ? { ...item, assignedUserId: null, condition: returnCondition, updatedAt: timestamp } : item) : assets;
    const assetsSaved = persistDemoAssets(nextAssets);
    const assignmentsSaved = persistAssignments(nextAssignments);
    setAssets(nextAssets);
    setAssignments(nextAssignments);
    setNotice({ type: assetsSaved && assignmentsSaved ? "success" : "warning", text: assetsSaved && assignmentsSaved ? "Se registró la devolución y se actualizó el estado del activo." : "La devolución se reflejó en pantalla, pero no se pudo confirmar el guardado completo en el navegador." });
    closeModal();
  }


  const canAssign = availableAssets.length > 0 && activeUsers.length > 0;

  return (
    <div className="space-y-8">
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div><div className="mb-3 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 dark:border-indigo-400/20 dark:bg-indigo-500/10 dark:text-indigo-300"><ClipboardCheck size={14} aria-hidden="true" /> Control de inventario</div><h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">Asignaciones</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-400">Registrá la entrega y devolución de activos, consultá quién tiene cada equipo y conservá el historial de movimientos.</p></div>
        <button type="button" onClick={openAssignModal} disabled={!canAssign} className="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 sm:self-auto"><Plus size={17} aria-hidden="true" /> Nueva asignación</button>
      </section>

      {notice && <div role="status" className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${notice.type === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-200" : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-200"}`}><p>{notice.text}</p><button type="button" onClick={() => setNotice(null)} aria-label="Cerrar aviso"><X size={16} /></button></div>}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><Metric label="Asignaciones activas" value={activeAssignments.length} icon={UserRound} /><Metric label="Activos disponibles" value={availableAssets.length} icon={Laptop} /><Metric label="Devoluciones este mes" value={returnedThisMonth} icon={ArrowDownToLine} /><Metric label="Movimientos registrados" value={assignments.length} icon={Clock3} /></section>

      {availableAssets.length === 0 && <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-200">No hay activos disponibles. Para asignar un equipo, debe estar activo y no tener una asignación vigente.</div>}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#11141b]">
        <div className="flex flex-col gap-4 border-b border-slate-200 p-4 dark:border-white/10 sm:p-5"><div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between"><div><h2 className="text-base font-semibold text-slate-950 dark:text-white">Registro de asignaciones</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Las devoluciones se conservan como historial y no eliminan el movimiento original.</p></div><div className="relative w-full md:max-w-xs"><Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar activo o persona..." className={`${inputClass} pl-9`} aria-label="Buscar asignaciones" /></div></div><div className="flex flex-wrap gap-2">{([{ value: "ACTIVE", label: "Vigentes" }, { value: "HISTORY", label: "Devueltas" }, { value: "ALL", label: "Todas" }] as const).map((option) => <button key={option.value} type="button" onClick={() => setViewFilter(option.value)} className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${viewFilter === option.value ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/[0.06] dark:text-slate-300 dark:hover:bg-white/10"}`}>{option.label}</button>)}</div></div>

        {visibleAssignments.length === 0 ? <div className="px-6 py-14 text-center"><div className="mx-auto flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-500 dark:bg-white/[0.06] dark:text-slate-400"><ClipboardCheck size={22} /></div><h3 className="mt-4 text-sm font-semibold text-slate-900 dark:text-white">No hay asignaciones para mostrar</h3><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Probá con otra búsqueda o registrá una nueva asignación.</p></div> : <div className="overflow-x-auto"><table className="w-full min-w-[920px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-white/[0.03] dark:text-slate-400"><tr><th className="px-5 py-3 font-semibold">Activo</th><th className="px-5 py-3 font-semibold">Persona asignada</th><th className="px-5 py-3 font-semibold">Entrega</th><th className="px-5 py-3 font-semibold">Condición</th><th className="px-5 py-3 font-semibold">Estado</th><th className="px-5 py-3 font-semibold">Devolución</th><th className="px-5 py-3 text-right font-semibold">Acciones</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">{visibleAssignments.map((assignment) => { const asset = assets.find((item) => item.id === assignment.assetId); const recipient = users.find((item) => item.id === assignment.userId); return <tr key={assignment.id} className="hover:bg-slate-50/80 dark:hover:bg-white/[0.025]"><td className="px-5 py-4"><p className="font-semibold text-slate-900 dark:text-white">{asset?.code ?? "Activo no disponible"}</p><p className="mt-1 text-slate-500 dark:text-slate-400">{asset ? `${asset.name} · ${asset.model}` : assignment.assetId}</p></td><td className="px-5 py-4"><p className="font-medium text-slate-800 dark:text-slate-200">{recipient?.fullName ?? "Usuario no disponible"}</p><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{recipient?.department ?? ""}</p></td><td className="px-5 py-4 text-slate-600 dark:text-slate-300">{formatDate(assignment.assignedAt)}</td><td className="px-5 py-4 text-slate-600 dark:text-slate-300">{ASSET_CONDITION_LABELS[assignment.status === "ACTIVE" ? assignment.assignedCondition : assignment.returnedCondition ?? assignment.assignedCondition]}</td><td className="px-5 py-4"><StatusBadge active={assignment.status === "ACTIVE"} /></td><td className="px-5 py-4 text-slate-600 dark:text-slate-300">{formatDate(assignment.returnedAt)}</td><td className="px-5 py-4 text-right">{assignment.status === "ACTIVE" ? <button type="button" onClick={() => { setReturnCondition(asset?.condition ?? "GOOD"); setReturnNotes(""); setModal({ mode: "return", assignment }); }} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/[0.06]"><ArrowDownToLine size={14} /> Registrar devolución</button> : <span className="text-xs text-slate-400">Historial conservado</span>}</td></tr>; })}</tbody></table></div>}
      </section>

      {modal && <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/55 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeModal(); }}><section role="dialog" aria-modal="true" aria-labelledby="assignment-modal-title" className="my-auto w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#11141b]"><div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-white/10"><div><h2 id="assignment-modal-title" className="text-lg font-semibold text-slate-950 dark:text-white">{modal.mode === "assign" ? "Nueva asignación" : "Registrar devolución"}</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{modal.mode === "assign" ? "Registrá la entrega de un activo a una persona activa." : "Confirmá la condición del equipo y dejá constancia de su devolución."}</p></div><button type="button" onClick={closeModal} aria-label="Cerrar ventana" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06]"><X size={18} /></button></div>
        {modal.mode === "assign" ? <form onSubmit={handleAssign} className="space-y-4 p-5"><div><label htmlFor="assignment-asset" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Activo *</label><select id="assignment-asset" required value={form.assetId} onChange={(event) => setForm((current) => ({ ...current, assetId: event.target.value }))} className={inputClass}><option value="">Seleccioná un activo</option>{availableAssets.map((asset) => <option key={asset.id} value={asset.id}>{asset.code} · {asset.name} · {asset.model}</option>)}</select></div><div><label htmlFor="assignment-user" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Persona destinataria *</label><select id="assignment-user" required value={form.userId} onChange={(event) => setForm((current) => ({ ...current, userId: event.target.value }))} className={inputClass}><option value="">Seleccioná una persona</option>{activeUsers.map((person) => <option key={person.id} value={person.id}>{person.fullName} · {person.department}</option>)}</select></div><div><label htmlFor="assignment-notes" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Observaciones</label><textarea id="assignment-notes" rows={3} value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} placeholder="Accesorios entregados, condición o detalles relevantes..." className={inputClass} /></div><div className="flex justify-end gap-3 border-t border-slate-100 pt-4 dark:border-white/[0.06]"><button type="button" onClick={closeModal} className="min-h-10 rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.06]">Cancelar</button><button type="submit" className="min-h-10 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Confirmar asignación</button></div></form> : <form onSubmit={handleReturn} className="space-y-4 p-5"><div className="rounded-xl bg-slate-50 p-4 dark:bg-white/[0.04]"><p className="text-sm font-semibold text-slate-900 dark:text-white">{assets.find((item) => item.id === modal.assignment.assetId)?.code ?? "Activo"}</p><p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Asignado a {users.find((item) => item.id === modal.assignment.userId)?.fullName ?? "usuario"}</p></div><div><label htmlFor="return-condition" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Condición al devolver *</label><select id="return-condition" required value={returnCondition} onChange={(event) => setReturnCondition(event.target.value as AssetCondition)} className={inputClass}>{Object.entries(ASSET_CONDITION_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div><div><label htmlFor="return-notes" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Observaciones de devolución</label><textarea id="return-notes" rows={3} value={returnNotes} onChange={(event) => setReturnNotes(event.target.value)} placeholder="Daños, accesorios faltantes o estado general..." className={inputClass} /></div><div className="flex justify-end gap-3 border-t border-slate-100 pt-4 dark:border-white/[0.06]"><button type="button" onClick={closeModal} className="min-h-10 rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.06]">Cancelar</button><button type="submit" className="min-h-10 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Confirmar devolución</button></div></form>}
      </section></div>}
    </div>
  );
}
