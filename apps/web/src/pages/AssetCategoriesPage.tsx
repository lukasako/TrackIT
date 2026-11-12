import { useEffect, useState, type FormEvent } from "react";
import {
  Archive,
  Check,
  CircleCheck,
  FolderCog,
  Pencil,
  Plus,
  Search,
  Tag,
  X,
} from "lucide-react";

import { MinimumStockDialog } from "../features/alerts/components/MinimumStockDialog";
import { api } from "../api";
import { errorMessage } from "../api/client";
import { useApi } from "../hooks/useApi";
import type { Page } from "../features/users/api";
import type { ApiAsset, Category } from "../features/assets/api";

const inputClass = "mt-1.5 block min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-white/10 dark:bg-[#0b0d12] dark:text-slate-100 dark:placeholder:text-slate-600 dark:focus:border-indigo-400";
const labelClass = "text-sm font-medium text-slate-700 dark:text-slate-300";

type CategoryForm = {
  name: string;
  description: string;
};

const emptyForm: CategoryForm = { name: "", description: "" };

export default function AssetCategoriesPage() {
  const [stockTarget, setStockTarget] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [form, setForm] = useState<CategoryForm>(emptyForm);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState<{ type: "success" | "warning"; text: string } | null>(null);
  const [showInactive, setShowInactive] = useState(true);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { const timer = setTimeout(() => { setSearch(query.trim()); setPage(0); }, 300); return () => clearTimeout(timer); }, [query]);
  const params = new URLSearchParams({ page: String(page), size: "20" });
  if (search) params.set("q", search);
  if (!showInactive) params.set("active", "true");
  const result = useApi<Page<Category>>(`/asset-categories?${params}`);
  const total = useApi<Page<Category>>("/asset-categories?size=1");
  const active = useApi<Page<Category>>("/asset-categories?size=1&active=true");
  const inventory = useApi<Page<ApiAsset>>("/assets?size=1");
  const filteredCategories = result.data?.items ?? [];
  const [counts, setCounts] = useState<{ key: string; values: Record<string, number> }>({ key: "", values: {} });
  const ids = filteredCategories.map(item => item.id).join(",");
  useEffect(() => {
    let mounted = true;
    const controller = new AbortController();
    void Promise.all(ids.split(",").filter(Boolean).map(async id => {
      const value = await api.request<Page<ApiAsset>>(`/assets?size=1&categoryId=${id}`, { signal: controller.signal });
      return [id, value.totalElements] as const;
    })).then(values => { if (mounted) setCounts({ key: ids, values: Object.fromEntries(values) }); }).catch(() => { if (mounted) setCounts({ key: ids, values: {} }); });
    return () => { mounted = false; controller.abort(); };
  }, [ids, result.data]);
  const activeCount = active.data?.totalElements;
  const assignedCount = inventory.data?.totalElements;
  function reload() { result.reload(); total.reload(); active.reload(); inventory.reload(); }

  function openCreateForm() {
    setEditingCategory(null);
    setForm(emptyForm);
    setFormError("");
    setFormOpen(true);
  }

  function openEditForm(category: Category) {
    setEditingCategory(category);
    setForm({ name: category.name, description: category.description ?? "" });
    setFormError("");
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditingCategory(null);
    setForm(emptyForm);
    setFormError("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const name = form.name.trim();
    const description = form.description.trim();
    if (name.length < 2 || name.length > 60) { setFormError("El nombre debe tener entre 2 y 60 caracteres."); return; }
    if (description.length > 240) { setFormError("La descripción no puede superar los 240 caracteres."); return; }
    setBusy(true); setFormError("");
    try {
      await api.request(editingCategory ? `/asset-categories/${editingCategory.id}` : "/asset-categories", { method: editingCategory ? "PUT" : "POST", body: JSON.stringify({ name, description: description || null }) });
      closeForm(); reload(); setNotice({ type: "success", text: editingCategory ? "Categoría actualizada." : "Categoría creada." });
    } catch (error) { setFormError(errorMessage(error)); }
    finally { setBusy(false); }
  }

  async function toggleCategory(category: Category) {
    if (busy) return;
    setBusy(true);
    try {
      await api.request(`/asset-categories/${category.id}/status`, { method: "PUT", body: JSON.stringify({ active: !category.active }) });
      reload(); setNotice({ type: "success", text: category.active ? "Categoría desactivada. Se conservan las referencias existentes." : "Categoría reactivada." });
    } catch (error) { setNotice({ type: "warning", text: errorMessage(error) }); }
    finally { setBusy(false); }
  }

  return (
    <div className="space-y-8">
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 dark:border-indigo-400/20 dark:bg-indigo-500/10 dark:text-indigo-300">
            <FolderCog size={14} aria-hidden="true" />
            Configuración de inventario
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">Categorías de activos</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-400">
            Organizá el inventario con categorías claras y reutilizables. Las categorías activas estarán disponibles al registrar nuevos activos.
          </p>
        </div>
        <button
          type="button"
          disabled={busy} onClick={openCreateForm}
          className="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0b0d12] sm:self-auto"
        >
          <Plus size={17} aria-hidden="true" />
          Nueva categoría
        </button>
      </section>



      {notice && (
        <div role="status" className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${notice.type === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-300" : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-300"}`}>
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Cerrar aviso" className="shrink-0 rounded p-0.5 opacity-75 hover:opacity-100"><X size={16} aria-hidden="true" /></button>
        </div>
      )}

      <section aria-label="Resumen de categorías" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#11141b]">
          <div className="flex items-center justify-between gap-3"><p className="text-sm font-medium text-slate-600 dark:text-slate-400">Categorías totales</p><Tag size={18} className="text-indigo-600 dark:text-indigo-300" aria-hidden="true" /></div>
          <p className="mt-3 text-3xl font-bold text-slate-950 dark:text-white">{total.data?.totalElements ?? "—"}</p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-500">Clasificaciones registradas</p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#11141b]">
          <div className="flex items-center justify-between gap-3"><p className="text-sm font-medium text-slate-600 dark:text-slate-400">Activas</p><CircleCheck size={18} className="text-emerald-600 dark:text-emerald-300" aria-hidden="true" /></div>
          <p className="mt-3 text-3xl font-bold text-slate-950 dark:text-white">{activeCount ?? "—"}</p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-500">Disponibles para nuevos activos</p>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#11141b]">
          <div className="flex items-center justify-between gap-3"><p className="text-sm font-medium text-slate-600 dark:text-slate-400">Activos inventariados</p><Archive size={18} className="text-slate-500 dark:text-slate-400" aria-hidden="true" /></div>
          <p className="mt-3 text-3xl font-bold text-slate-950 dark:text-white">{assignedCount ?? "—"}</p>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-500">Registros de activos en el sistema</p>
        </article>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#11141b]">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 dark:border-white/10 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="relative w-full sm:max-w-md">
            <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} className="min-h-10 w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-white/10 dark:bg-[#0b0d12] dark:text-slate-100" placeholder="Buscar categorías..." aria-label="Buscar categorías" />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
            <input type="checkbox" checked={showInactive} onChange={(event) => (setShowInactive(event.target.checked), setPage(0))} className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500" />
            Mostrar categorías inactivas
          </label>
        </div>

        {(result.error || total.error || active.error || inventory.error) && <p role="alert" className="p-5 text-rose-600">{result.error || total.error || active.error || inventory.error} <button onClick={reload}>Actualizar</button></p>}
        {result.loading && <p role="status" className="p-5">Cargando categorías…</p>}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-white/[0.03] dark:text-slate-400">
              <tr>
                <th className="px-5 py-3 font-semibold">Categoría</th>
                <th className="px-5 py-3 font-semibold">Descripción</th>
                <th className="px-5 py-3 font-semibold">Activos asociados</th>
                <th className="px-5 py-3 font-semibold">Estado</th>
                <th className="px-5 py-3 text-right font-semibold">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {filteredCategories.map((category) => (
                <tr key={category.id} className="transition-colors hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                  <td className="px-5 py-4"><div className="flex items-center gap-3"><span className="flex size-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"><Tag size={17} aria-hidden="true" /></span><span className="font-semibold text-slate-900 dark:text-white">{category.name}<span className="mt-1 block text-xs font-normal text-slate-500">Stock mínimo: {category.minimumStock}</span></span></div></td>
                  <td className="max-w-sm px-5 py-4 text-slate-600 dark:text-slate-400">{category.description || "Sin descripción"}</td>
                  <td className="px-5 py-4 tabular-nums text-slate-700 dark:text-slate-300">{counts.key === ids ? counts.values[category.id] ?? "—" : "—"}</td>
                  <td className="px-5 py-4"><span className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs font-medium ${category.active ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300" : "bg-slate-100 text-slate-600 dark:bg-white/[0.07] dark:text-slate-400"}`}><span className={`size-1.5 rounded-full ${category.active ? "bg-emerald-500" : "bg-slate-400"}`} />{category.active ? "Activa" : "Inactiva"}</span></td>
                  <td className="px-5 py-4"><div className="flex justify-end gap-2"><button type="button" disabled={busy} onClick={() => setStockTarget(category.id)} className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold dark:border-white/10">Stock mínimo</button><button type="button" disabled={busy} onClick={() => openEditForm(category)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"><Pencil size={14} aria-hidden="true" />Editar</button><button type="button" disabled={busy} onClick={() => void toggleCategory(category)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]">{category.active ? "Desactivar" : "Reactivar"}</button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="space-y-3 p-3 md:hidden">
          {filteredCategories.map((category) => (
            <article key={category.id} className="rounded-lg border border-slate-200 p-4 dark:border-white/10">
              <div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"><Tag size={17} aria-hidden="true" /></span><div className="min-w-0"><h2 className="font-semibold text-slate-900 dark:text-white">{category.name}</h2><p className="mt-1 text-xs text-slate-500">Stock mínimo: {category.minimumStock}</p><p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{counts.key === ids ? counts.values[category.id] ?? "—" : "—"} activos asociados</p></div></div><span className={`shrink-0 rounded-full px-2 py-1 text-xs font-medium ${category.active ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300" : "bg-slate-100 text-slate-600 dark:bg-white/[0.07] dark:text-slate-400"}`}>{category.active ? "Activa" : "Inactiva"}</span></div>
              <p className="mt-3 text-sm leading-5 text-slate-600 dark:text-slate-400">{category.description || "Sin descripción"}</p>
              <div className="mt-4 flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={() => setStockTarget(category.id)} className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-semibold dark:border-white/10">Stock mínimo</button><button type="button" disabled={busy} onClick={() => openEditForm(category)} className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"><Pencil size={14} aria-hidden="true" />Editar</button><button type="button" disabled={busy} onClick={() => void toggleCategory(category)} className="min-h-9 flex-1 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]">{category.active ? "Desactivar" : "Reactivar"}</button></div>
            </article>
          ))}
        </div>

        {!result.loading && !result.error && filteredCategories.length === 0 && <div className="px-5 py-12 text-center"><p className="font-medium text-slate-800 dark:text-slate-200">No se encontraron categorías</p><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Probá con otro término o cambiá el filtro de estado.</p></div>}
        <footer className="flex items-center justify-between gap-3 border-t border-slate-200 p-4 dark:border-white/10">
          <button type="button" disabled={result.loading || page === 0} onClick={() => setPage(value => value - 1)}>Anterior</button>
          <span>Página {page + 1} de {Math.max(1, result.data?.totalPages ?? 1)}</span>
          <button type="button" disabled={result.loading || page + 1 >= (result.data?.totalPages ?? 0)} onClick={() => setPage(value => value + 1)}>Siguiente</button>
        </footer>
      </section>

      {stockTarget && <MinimumStockDialog id={stockTarget} onClose={() => setStockTarget(null)} onSaved={() => { setStockTarget(null); reload(); setNotice({ type: "success", text: "Stock mínimo actualizado." }); }} />}
      {formOpen && (
        <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-5" onMouseDown={(event) => { if (!busy && event.target === event.currentTarget) closeForm(); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="category-form-title" className="w-full max-w-xl overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#11141b] sm:rounded-2xl">
            <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-white/10 sm:px-6"><div className="flex items-start gap-3"><div className="flex size-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"><Tag size={19} aria-hidden="true" /></div><div><h2 id="category-form-title" className="text-lg font-semibold text-slate-950 dark:text-white">{editingCategory ? "Editar categoría" : "Nueva categoría"}</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Definí un nombre claro para clasificar los activos.</p></div></div><button type="button" disabled={busy} onClick={closeForm} aria-label="Cerrar formulario" className="flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10"><X size={19} aria-hidden="true" /></button></header>
            <form onSubmit={handleSubmit}>
              <div className="space-y-4 px-5 py-5 sm:px-6">
                <label className={labelClass}>Nombre de la categoría<input autoFocus required maxLength={60} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} className={inputClass} placeholder="Ej. Impresoras" /></label>
                <label className={labelClass}>Descripción <span className="font-normal text-slate-400">(opcional)</span><textarea maxLength={240} rows={3} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} className={`${inputClass} min-h-24 resize-y`} placeholder="Qué tipos de activos incluye esta categoría" /></label>
                {formError && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-300">{formError}</p>}
              </div>
              <footer className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4 dark:border-white/10 dark:bg-white/[0.02] sm:flex-row sm:justify-end sm:px-6"><button type="button" disabled={busy} onClick={closeForm} className="min-h-10 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:bg-white/[0.08]">Cancelar</button><button disabled={busy} type="submit" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"><Check size={16} aria-hidden="true" />{editingCategory ? "Guardar cambios" : "Crear categoría"}</button></footer>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
