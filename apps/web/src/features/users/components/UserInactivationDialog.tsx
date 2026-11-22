import { useEffect, useRef, useState } from "react";
import { ApiError, errorMessage } from "../../../api/client";
import { useApi } from "../../../hooks/useApi";
import {
  ASSET_CONDITION_LABELS,
  ASSET_STATUS_LABELS,
} from "../../assets/types";
import type { UserRecord } from "../types";
import type { UserInactivationPreview, UserStatusResponse } from "../api";

export function UserInactivationDialog({
  user,
  onClose,
  onSave,
}: {
  user: UserRecord;
  onClose(): void;
  onSave(): Promise<UserStatusResponse>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const preview = useApi<UserInactivationPreview>(
    `/users/${user.id}/inactivation-preview`,
  );
  const [saved, setSaved] = useState<UserStatusResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const assets = saved?.assignedAssets ?? preview.data?.assignedAssets ?? [];
  async function confirm() {
    if (
      pending.current ||
      saved ||
      uncertain ||
      !preview.data ||
      preview.loading ||
      preview.error
    )
      return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      setSaved(await onSave());
    } catch (failure) {
      const unknown =
        !(failure instanceof ApiError) ||
        failure.status === 0 ||
        failure.status >= 500;
      setUncertain(unknown);
      setError(
        unknown
          ? "No pudimos confirmar la inactivación. Cerrá esta ventana y actualizá Usuarios antes de volver a intentarlo."
          : errorMessage(failure),
      );
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="inactivation-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      className="workspace-dialog m-auto max-h-[92vh] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 dark:border-white/10 dark:bg-[#11141b] dark:text-slate-100"
    >
      <div className="space-y-5">
        <header>
          <h2 id="inactivation-title" className="text-xl font-bold">
            {saved ? "Usuario inactivado" : "Inactivar usuario"}
          </h2>
          <p className="mt-2 text-sm">
            {user.fullName} · {user.email}
          </p>
        </header>
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          {saved
            ? "La cuenta está inactiva y sus sesiones quedaron cerradas."
            : "La cuenta quedará inactiva y se cerrarán sus sesiones."}{" "}
          Los equipos siguen asignados hasta que se registre su devolución. No
          es necesario recuperarlos ahora.
        </p>
        {!saved && preview.loading && (
          <p role="status">Consultando activos asignados…</p>
        )}
        {!saved && preview.error && (
          <p role="alert">
            {preview.error}{" "}
            <button
              type="button"
              onClick={preview.reload}
              className="underline"
            >
              Actualizar activos
            </button>
          </p>
        )}
        {(saved || preview.data) && (
          <section
            aria-label="Activos que conserva asignados"
            className="space-y-3"
          >
            <h3 className="font-semibold">
              Activos que conserva asignados · {assets.length}
            </h3>
            {assets.length === 0 ? (
              <p className="text-sm text-slate-500">
                No tiene activos asignados.
              </p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {assets.map((asset) => (
                  <article
                    key={asset.id}
                    className="space-y-2 rounded-xl border border-slate-200 p-4 text-sm dark:border-white/10"
                  >
                    <h4 className="font-semibold">
                      {asset.code} · {asset.name}
                    </h4>
                    <p>Modelo: {asset.model}</p>
                    <p>Serie: {asset.serialNumber ?? "Sin número de serie"}</p>
                    <p>Categoría: {asset.category}</p>
                    <p>
                      {ASSET_STATUS_LABELS[asset.status]} · Condición:{" "}
                      {ASSET_CONDITION_LABELS[asset.condition]}
                    </p>
                    <p>
                      Asignado desde{" "}
                      {new Date(asset.assignedAt).toLocaleString("es-AR")}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}
        {error && (
          <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">
            {error}
          </p>
        )}
        <footer className="flex flex-wrap justify-end gap-3 border-t border-slate-200 pt-4 dark:border-white/10">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-10 rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold dark:border-white/10"
          >
            {saved || uncertain ? "Cerrar" : "Cancelar"}
          </button>
          {!saved && (
            <button
              type="button"
              disabled={
                busy ||
                uncertain ||
                preview.loading ||
                !!preview.error ||
                !preview.data
              }
              onClick={() => void confirm()}
              className="min-h-10 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Inactivando…" : "Confirmar inactivación"}
            </button>
          )}
        </footer>
      </div>
    </dialog>
  );
}
