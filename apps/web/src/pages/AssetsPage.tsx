import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Filter,
  HardDrive,
  MapPin,
  Monitor,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";

import { useAuth } from "../auth/useAuth";
import { hasAnyRole } from "../auth/roles";
import { loadUsers } from "../features/users/userStore";
import { AssetDetailsModal } from "../features/assets/components/AssetDetailsModal";
import { loadAssetCategories } from "../features/assets/assetCategories";
import { AssetFormModal } from "../features/assets/components/AssetFormModal";
import { AssetConditionBadge, AssetStatusBadge } from "../features/assets/components/AssetStatusBadge";
import { INITIAL_DEMO_ASSETS, getAssetAssignedUserId, loadDemoAssets, persistDemoAssets } from "../features/assets/mockAssets";
import {
  ASSET_CONDITIONS,
  ASSET_CONDITION_LABELS,
  ASSET_STATUS_LABELS,
  ASSET_STATUSES,
  type Asset,
  type AssetCategory,
  type AssetCondition,
  type AssetFormValues,
  type AssetStatus,
} from "../features/assets/types";

function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `asset-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function nextAssetCode(assets: Asset[]): string {
  const highestNumber = assets.reduce((highest, asset) => {
    const match = asset.code.match(/^AST-(\d+)$/);
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, 0);
  return `AST-${String(highestNumber + 1).padStart(4, "0")}`;
}

function MetricCard({
  label,
  value,
  caption,
  icon: Icon,
  accent = "indigo",
}: {
  label: string;
  value: number;
  caption: string;
  icon: typeof Package;
  accent?: "indigo" | "emerald" | "amber";
}) {
  const accentStyles = {
    indigo: "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300",
    emerald: "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300",
    amber: "bg-amber-50 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300",
  };

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-950/[0.02] sm:p-5 dark:border-white/10 dark:bg-[#11141b]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400">{label}</p>
          <p className="mt-3 text-3xl font-bold tracking-tight text-slate-950 dark:text-white">{value}</p>
        </div>
        <div className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${accentStyles[accent]}`}>
          <Icon size={19} aria-hidden="true" />
        </div>
      </div>
      <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-white/[0.07] dark:text-slate-500">{caption}</p>
    </article>
  );
}

const selectClass = "min-h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-white/10 dark:bg-[#11141b] dark:text-slate-200 dark:focus:border-indigo-400";

export default function AssetsPage() {
  const { user: authenticatedUser } = useAuth();
  const [assets, setAssets] = useState<Asset[]>(() => loadDemoAssets());
  const [directoryUsers] = useState(() => loadUsers());
  const [assetCategories] = useState(() => loadAssetCategories().filter((category) => category.active).map((category) => category.name));
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<AssetCategory | "ALL">("ALL");
  const [statusFilter, setStatusFilter] = useState<AssetStatus | "ALL">("ALL");
  const [conditionFilter, setConditionFilter] = useState<AssetCondition | "ALL">("ALL");
  const [showFilters, setShowFilters] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [detailsAsset, setDetailsAsset] = useState<Asset | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "warning"; text: string } | null>(null);
  const userRoles = authenticatedUser?.roles ?? [];
  const canManageAssets = hasAnyRole(userRoles, ["ADMIN", "IT_SUPPORT"]);
  const isHrReadOnly = !canManageAssets && userRoles.includes("HR");
  const isManagerScoped = !canManageAssets && !isHrReadOnly && userRoles.includes("MANAGER");
  const subordinateIds = useMemo(
    () => new Set(directoryUsers.filter((item) => item.managerId === authenticatedUser?.id).map((item) => item.id)),
    [directoryUsers, authenticatedUser?.id],
  );
  const userNamesById = useMemo(
    () => new Map<string, string>(directoryUsers.map((item) => [item.id, item.fullName] as const)),
    [directoryUsers],
  );
  const accessibleAssets = useMemo(() => {
    if (canManageAssets || isHrReadOnly) return assets;
    if (isManagerScoped) {
      return assets.filter((asset) => {
        const assignedUserId = getAssetAssignedUserId(asset);
        return assignedUserId !== null && subordinateIds.has(assignedUserId);
      });
    }
    return [];
  }, [assets, canManageAssets, isHrReadOnly, isManagerScoped, subordinateIds]);

  const counts = useMemo(() => ({
    total: accessibleAssets.length,
    active: accessibleAssets.filter((asset) => asset.status === "ACTIVE").length,
    review: accessibleAssets.filter((asset) => asset.condition === "FAIR" || asset.condition === "POOR" || asset.status === "LOST").length,
  }), [accessibleAssets]);

  const filteredAssets = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("es-AR");

    return accessibleAssets.filter((asset) => {
      const matchesQuery = !normalizedQuery || [
        asset.code,
        asset.name,
        asset.model,
        asset.serialNumber,
        asset.location,
        asset.category,
      ].some((value) => value.toLocaleLowerCase("es-AR").includes(normalizedQuery));

      const matchesCategory = categoryFilter === "ALL" || asset.category === categoryFilter;
      const matchesStatus = statusFilter === "ALL" || asset.status === statusFilter;
      const matchesCondition = conditionFilter === "ALL" || asset.condition === conditionFilter;
      return matchesQuery && matchesCategory && matchesStatus && matchesCondition;
    }).sort((a, b) => a.code.localeCompare(b.code, "es", { numeric: true }));
  }, [accessibleAssets, categoryFilter, conditionFilter, query, statusFilter]);

  const hasActiveFilters = Boolean(query.trim()) || categoryFilter !== "ALL" || statusFilter !== "ALL" || conditionFilter !== "ALL";
  const newCode = useMemo(() => nextAssetCode(assets), [assets]);

  function commitAssets(nextAssets: Asset[], message: string) {
    setAssets(nextAssets);
    const persisted = persistDemoAssets(nextAssets);
    setNotice({
      type: persisted ? "success" : "warning",
      text: persisted
        ? `${message} Los cambios se guardaron en este navegador.`
        : `${message} No se pudo guardar la copia local; mantené esta pestaña abierta para conservar los cambios durante la sesión.`,
    });
  }

  function handleSave(values: AssetFormValues) {
    if (!canManageAssets) return;
    const now = new Date().toISOString();

    if (editingAsset) {
      const updatedAssets = assets.map((asset) =>
        asset.id === editingAsset.id ? { ...asset, ...values, updatedAt: now } : asset,
      );
      commitAssets(updatedAssets, `Se actualizaron los datos de ${editingAsset.code}.`);
    } else {
      const newAsset: Asset = {
        ...values,
        id: createId(),
        code: newCode,
        createdAt: now,
        updatedAt: now,
      };
      commitAssets([newAsset, ...assets], `Se registró el activo ${newAsset.code}.`);
    }

    setFormOpen(false);
    setEditingAsset(null);
    setDetailsAsset(null);
  }

  function openCreateForm() {
    if (!canManageAssets) return;
    setEditingAsset(null);
    setFormOpen(true);
  }

  function openEditForm(asset: Asset) {
    if (!canManageAssets) return;
    setDetailsAsset(null);
    setEditingAsset(asset);
    setFormOpen(true);
  }

  function resetFilters() {
    setQuery("");
    setCategoryFilter("ALL");
    setStatusFilter("ALL");
    setConditionFilter("ALL");
  }

  function resetDemoData() {
    if (!canManageAssets) return;
    const confirmed = window.confirm("¿Querés restaurar el inventario de demostración? Se perderán las altas y modificaciones locales de este prototipo.");
    if (!confirmed) return;
    const restored = INITIAL_DEMO_ASSETS;
    commitAssets(restored, "Se restauraron los datos iniciales de demostración.");
    resetFilters();
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 dark:border-indigo-400/20 dark:bg-indigo-500/10 dark:text-indigo-300">
            <Package size={14} aria-hidden="true" /> Inventario corporativo
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">Gestión de activos</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 dark:text-slate-400">Registrá y consultá los equipos de la organización, su ubicación base, condición física y estado operativo.</p>
        </div>
        {canManageAssets && <button type="button" onClick={openCreateForm} className="inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0b0d12] sm:self-auto">
          <Plus size={17} aria-hidden="true" /> Registrar activo
        </button>}
      </section>

      <div role="note" className="flex items-start gap-3 rounded-lg border border-indigo-200 bg-indigo-50/70 px-4 py-3 dark:border-indigo-400/20 dark:bg-indigo-500/[0.07]">
        <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-indigo-700 dark:text-indigo-300" aria-hidden="true" />
        <div className="text-sm leading-5 text-indigo-950 dark:text-indigo-100">
          <p className="font-semibold">Modo de demostración local</p>
          <p className="mt-0.5 text-indigo-800/90 dark:text-indigo-200/80">Los datos son ilustrativos y se guardan solo en este navegador. Todavía no se sincronizan con el backend ni generan auditoría real.</p>
        </div>
      </div>

      {!canManageAssets && (
        <div role="note" className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
          <Eye size={17} className="mt-0.5 shrink-0 text-slate-500" aria-hidden="true" />
          <div>
            <p className="font-semibold text-slate-800 dark:text-slate-100">Vista de solo lectura</p>
            <p className="mt-0.5">{isManagerScoped ? "Se muestran únicamente los activos asignados a tus subordinados directos." : "Podés consultar todos los activos de la organización, sin modificarlos."}</p>
          </div>
        </div>
      )}

      {notice && (
        <div role={notice.type === "warning" ? "alert" : "status"} className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${notice.type === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-200" : "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-200"}`}>
          <span>{notice.text}</span>
          <button type="button" aria-label="Cerrar mensaje" onClick={() => setNotice(null)} className="shrink-0 rounded p-0.5 opacity-70 hover:opacity-100"><X size={16} aria-hidden="true" /></button>
        </div>
      )}

      <section aria-label="Resumen del inventario" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <MetricCard label="Activos registrados" value={counts.total} caption="Equipos y periféricos en el inventario" icon={Package} />
        <MetricCard label="En estado activo" value={counts.active} caption="Registros con estado operativo activo" icon={CheckCircle2} accent="emerald" />
        <MetricCard label="Para revisar" value={counts.review} caption="Condición regular/mala o estado perdido" icon={AlertTriangle} accent="amber" />
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm shadow-slate-950/[0.02] dark:border-white/10 dark:bg-[#11141b]">
        <div className="border-b border-slate-200 p-4 sm:p-5 dark:border-white/10">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-950 dark:text-white">Inventario</h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{filteredAssets.length} {filteredAssets.length === 1 ? "resultado" : "resultados"} de {assets.length} activos</p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <label className="relative block min-w-0 sm:min-w-[280px]">
                <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                <span className="sr-only">Buscar en inventario</span>
                <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por nombre, modelo, serie..." className="min-h-10 w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-white/10 dark:bg-[#0b0d12] dark:text-slate-100 dark:placeholder:text-slate-600 dark:focus:border-indigo-400" />
              </label>
              <button type="button" onClick={() => setShowFilters((current) => !current)} aria-expanded={showFilters} className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${showFilters || hasActiveFilters ? "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-400/20 dark:bg-indigo-500/10 dark:text-indigo-300" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-[#0b0d12] dark:text-slate-300 dark:hover:bg-white/[0.05]"}`}>
                <SlidersHorizontal size={16} aria-hidden="true" /> Filtros
                {hasActiveFilters && <span className="size-1.5 rounded-full bg-current" aria-label="Hay filtros activos" />}
              </button>
            </div>
          </div>

          {showFilters && (
            <div className="mt-4 grid grid-cols-1 gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-3 sm:p-4 dark:bg-white/[0.03]">
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">Categoría
                <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value as AssetCategory | "ALL")} className={`${selectClass} mt-1.5`}>
                  <option value="ALL">Todas las categorías</option>
                  {assetCategories.map((category) => <option value={category} key={category}>{category}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">Estado operativo
                <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as AssetStatus | "ALL")} className={`${selectClass} mt-1.5`}>
                  <option value="ALL">Todos los estados</option>
                  {ASSET_STATUSES.map((status) => <option value={status} key={status}>{ASSET_STATUS_LABELS[status]}</option>)}
                </select>
              </label>
              <label className="text-xs font-semibold text-slate-500 dark:text-slate-400">Condición física
                <select value={conditionFilter} onChange={(event) => setConditionFilter(event.target.value as AssetCondition | "ALL")} className={`${selectClass} mt-1.5`}>
                  <option value="ALL">Todas las condiciones</option>
                  {ASSET_CONDITIONS.map((condition) => <option value={condition} key={condition}>{ASSET_CONDITION_LABELS[condition]}</option>)}
                </select>
              </label>
              {hasActiveFilters && (
                <div className="sm:col-span-3">
                  <button type="button" onClick={resetFilters} className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700 hover:text-indigo-800 dark:text-indigo-300 dark:hover:text-indigo-200"><RotateCcw size={14} aria-hidden="true" /> Limpiar filtros</button>
                </div>
              )}
            </div>
          )}
        </div>

        {filteredAssets.length === 0 ? (
          <div className="flex flex-col items-center px-5 py-16 text-center">
            <div className="mb-4 flex size-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-white/[0.06] dark:text-slate-400"><Search size={21} aria-hidden="true" /></div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">No encontramos activos</h3>
            <p className="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">Probá con otro término o quitá alguno de los filtros para ampliar los resultados.</p>
            {hasActiveFilters && <button type="button" onClick={resetFilters} className="mt-4 text-sm font-semibold text-indigo-700 hover:text-indigo-800 dark:text-indigo-300">Limpiar búsqueda y filtros</button>}
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[900px] border-collapse text-left">
                <thead className="bg-slate-50 dark:bg-white/[0.025]">
                  <tr className="border-b border-slate-200 dark:border-white/10">
                    { ["Activo", "Modelo / serie", "Ubicación base", "Asignado a", "Condición", "Estado", canManageAssets ? "Acciones" : "Detalle"].map((heading) => <th key={heading} scope="col" className="px-5 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{heading}</th>) }
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {filteredAssets.map((asset) => (
                    <tr key={asset.id} className="transition-colors hover:bg-slate-50/70 dark:hover:bg-white/[0.025]">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300"><HardDrive size={18} aria-hidden="true" /></div>
                          <div className="min-w-0">
                            <button type="button" onClick={() => setDetailsAsset(asset)} className="block max-w-[220px] truncate text-left text-sm font-semibold text-slate-900 hover:text-indigo-700 focus-visible:outline-none focus-visible:underline dark:text-slate-100 dark:hover:text-indigo-300">{asset.name}</button>
                            <p className="mt-1 text-xs text-slate-500 dark:text-slate-500">{asset.code} · {asset.category}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4">
                        <p className="max-w-[220px] truncate text-sm text-slate-800 dark:text-slate-200">{asset.model}</p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-500">{asset.serialNumber || "Sin número de serie"}</p>
                      </td>
                      <td className="px-5 py-4">
                        <span className="inline-flex max-w-[190px] items-center gap-1.5 text-sm text-slate-600 dark:text-slate-300"><MapPin size={14} className="shrink-0 text-slate-400" aria-hidden="true" /><span className="truncate">{asset.location}</span></span>
                      </td>
                      <td className="px-5 py-4 text-sm text-slate-600 dark:text-slate-300">{userNamesById.get(getAssetAssignedUserId(asset) ?? "") ?? "Sin asignar"}</td>
                      <td className="px-5 py-4"><AssetConditionBadge condition={asset.condition} /></td>
                      <td className="px-5 py-4"><AssetStatusBadge status={asset.status} /></td>
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => setDetailsAsset(asset)} aria-label={`Ver detalle de ${asset.code}`} title="Ver detalle" className="flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"><Eye size={17} aria-hidden="true" /></button>
                          {canManageAssets && <button type="button" onClick={() => openEditForm(asset)} aria-label={`Editar ${asset.code}`} title="Editar activo" className="flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-indigo-300"><Pencil size={16} aria-hidden="true" /></button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-slate-100 md:hidden dark:divide-white/[0.06]">
              {filteredAssets.map((asset) => (
                <article key={asset.id} className="p-4">
                  <div className="flex items-start gap-3">
                    <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300"><Monitor size={18} aria-hidden="true" /></div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs font-medium text-slate-500 dark:text-slate-400">{asset.code}</span><AssetStatusBadge status={asset.status} /></div>
                      <h3 className="mt-2 break-words text-sm font-semibold text-slate-950 dark:text-white">{asset.name}</h3>
                      <p className="mt-1 break-words text-sm text-slate-600 dark:text-slate-400">{asset.model}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-2"><AssetConditionBadge condition={asset.condition} /><span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400"><MapPin size={13} aria-hidden="true" />{asset.location}</span></div>
                      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Asignado a: {userNamesById.get(getAssetAssignedUserId(asset) ?? "") ?? "Sin asignar"}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex justify-end gap-2">
                    <button type="button" onClick={() => setDetailsAsset(asset)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.05]"><Eye size={14} aria-hidden="true" /> Ver detalle</button>
                    {canManageAssets && <button type="button" onClick={() => openEditForm(asset)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.05]"><Pencil size={14} aria-hidden="true" /> Editar</button>}
                  </div>
                </article>
              ))}
            </div>
          </>
        )}

        <footer className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5 dark:border-white/10 dark:bg-white/[0.02]">
          <p className="text-xs text-slate-500 dark:text-slate-500">Mostrando {filteredAssets.length} de {accessibleAssets.length} activos · Ordenados por identificador</p>
          <div className="flex flex-wrap items-center gap-3">
            {canManageAssets && <>
              <button type="button" onClick={resetDemoData} className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white"><RotateCcw size={13} aria-hidden="true" /> Restaurar datos demo</button>
              <span className="hidden text-slate-300 dark:text-slate-700 sm:inline">|</span>
            </>}
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-500"><Filter size={13} aria-hidden="true" /> Filtros locales</span>
          </div>
        </footer>
      </section>

      {canManageAssets && <div className="flex items-start gap-2 text-xs leading-5 text-slate-500 dark:text-slate-500">
        <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
        No se ofrece eliminación física de activos: los registros deberán conservarse para mantener la trazabilidad.
      </div>}

      {canManageAssets && formOpen && <AssetFormModal key={editingAsset?.id ?? "new-asset"} asset={editingAsset} nextCode={newCode} existingSerialNumbers={assets.filter((item) => item.id !== editingAsset?.id).map((item) => item.serialNumber).filter(Boolean)} onClose={() => { setFormOpen(false); setEditingAsset(null); }} onSave={handleSave} />}
      {detailsAsset && <AssetDetailsModal asset={detailsAsset} assignedUserName={userNamesById.get(getAssetAssignedUserId(detailsAsset) ?? "") ?? "Sin asignar"} readOnly={!canManageAssets} onClose={() => setDetailsAsset(null)} onEdit={openEditForm} />}
    </div>
  );
}
