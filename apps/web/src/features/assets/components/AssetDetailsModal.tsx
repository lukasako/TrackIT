import { useEffect, useState } from "react";
import { Cpu, HardDrive, MapPin, Pencil, X } from "lucide-react";

import { AssetReferences } from "../../references/AssetReferences";
import { AssetRenewals } from "../../alerts/components/AssetRenewals";
import { AssetAssignmentHistory } from "../../assignments/components/AssetAssignmentHistory";
import { AssetHistory } from "./AssetHistory";
import type { Asset } from "../types";
import { ASSET_CONDITION_LABELS } from "../types";
import { AssetConditionBadge, AssetStatusBadge } from "./AssetStatusBadge";

type AssetDetailsModalProps = {
  asset: Asset;
  assignedUserName?: string;
  readOnly?: boolean;
  onClose: () => void;
  onEdit: (asset: Asset) => void;
  onChanged: () => void;
};

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-slate-200 px-3 py-3 dark:border-white/10">
      <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium text-slate-900 dark:text-slate-100">{value || "Sin datos"}</dd>
    </div>
  );
}

export function AssetDetailsModal({ asset, assignedUserName, readOnly = false, onClose, onEdit, onChanged }: AssetDetailsModalProps) {
  const [renewalBusy, setRenewalBusy] = useState(false);
  const [referenceBusy, setReferenceBusy] = useState(false);
  const [historyRevision, setHistoryRevision] = useState(0);
  const busy = renewalBusy || referenceBusy;
  function changed() { setHistoryRevision(value => value + 1); onChanged(); }
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, busy]);

  const dateFormatter = new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  return (
    <div className="fixed inset-0 z-[65] flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-5" onMouseDown={(event) => { if (!busy && event.target === event.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="asset-details-title" className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#11141b] sm:rounded-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 sm:px-6 dark:border-white/10">
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-semibold text-slate-600 dark:bg-white/[0.06] dark:text-slate-300">{asset.code}</span>
              <AssetStatusBadge status={asset.status} />
            </div>
            <h2 id="asset-details-title" className="text-xl font-bold tracking-tight text-slate-950 dark:text-white">{asset.name}</h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{asset.model}</p>
          </div>
          <button type="button" disabled={busy} onClick={onClose} aria-label="Cerrar detalle" className="flex size-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10"><X size={19} aria-hidden="true" /></button>
        </header>

        <div className="space-y-6 px-5 py-5 sm:px-6">
          <div className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-4 dark:bg-white/[0.03]">
            <div className="flex size-11 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
              <HardDrive size={21} aria-hidden="true" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">{asset.category}</p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Condición física: {ASSET_CONDITION_LABELS[asset.condition]}</p>
            </div>
            <AssetConditionBadge condition={asset.condition} />
          </div>

          <section>
            <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">Información del activo</h3>
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Detail label="Número de serie" value={asset.serialNumber} />
              <Detail label="Categoría" value={asset.category} />
              <Detail label="Usuario asignado" value={assignedUserName ?? "Sin asignar"} />
              <Detail label="Memoria RAM" value={asset.ram} />
              <Detail label="Almacenamiento" value={asset.storage} />
              <Detail label="Fecha de renovación" value={asset.renewalDate ?? "Sin fecha prevista"} />
              <div className="sm:col-span-2">
                <div className="flex items-start gap-3 rounded-lg border border-slate-200 px-3 py-3 dark:border-white/10">
                  <MapPin size={17} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
                  <div className="min-w-0">
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Ubicación base registrada</dt>
                    <dd className="mt-1 break-words text-sm font-medium text-slate-900 dark:text-slate-100">{asset.location || "Sin datos"}</dd>
                  </div>
                </div>
              </div>
              <div className="sm:col-span-2">
                <div className="rounded-lg border border-slate-200 px-3 py-3 dark:border-white/10">
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Observaciones</dt>
                  <dd className="mt-1 whitespace-pre-wrap break-words text-sm text-slate-800 dark:text-slate-200">{asset.notes || "Sin observaciones"}</dd>
                </div>
              </div>
            </dl>
          </section>

          <section>
            <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">Registro</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Detail label="Fecha de alta" value={dateFormatter.format(new Date(asset.createdAt))} />
              <Detail label="Última modificación" value={dateFormatter.format(new Date(asset.updatedAt))} />
            </div>
          </section>

          <fieldset disabled={referenceBusy}><AssetRenewals assetId={asset.id} canManage={!readOnly} hasPending={!!asset.renewalDate} onChanged={changed} onBusy={setRenewalBusy} /></fieldset>
          {!readOnly && <fieldset disabled={renewalBusy}><AssetReferences key={asset.id} assetId={asset.id} onBusy={setReferenceBusy} onChanged={() => setHistoryRevision(value => value + 1)} /></fieldset>}
          {!readOnly && <AssetAssignmentHistory key={`assignments-${asset.id}`} assetId={asset.id} />}
          {!readOnly && <AssetHistory key={`${asset.id}:${historyRevision}`} id={asset.id} />}

          {asset.status === "LOST" && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-3 text-sm text-rose-800 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-200">
              Este activo figura como perdido. Antes de volver a utilizarlo, verificá la situación y registrá el cambio de estado correspondiente.
            </div>
          )}

          <div className="flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-3 text-xs leading-5 text-slate-500 dark:border-white/10 dark:text-slate-400">
            <Cpu size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
            El estado operativo y la condición física son datos diferentes. Los cambios autorizados conservan la trazabilidad del activo.
          </div>
        </div>

        <footer className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4 sm:flex-row sm:justify-between sm:px-6 dark:border-white/10 dark:bg-white/[0.02]">
          <button type="button" disabled={busy} onClick={onClose} className="min-h-10 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:bg-white/[0.08]">Cerrar</button>
          {!readOnly && <button type="button" disabled={busy} onClick={() => onEdit(asset)} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#11141b]"><Pencil size={16} aria-hidden="true" /> Editar activo</button>}
        </footer>
      </section>
    </div>
  );
}
