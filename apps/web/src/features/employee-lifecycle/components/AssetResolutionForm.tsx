import { useRef, useState, type FormEvent } from "react";
import { api } from "../../../api";
import { ApiError, errorMessage } from "../../../api/client";
import { useCatalog } from "../../../hooks/useCatalog";
import type { LocationOption } from "../../assets/api";
import {
  ASSET_CONDITION_LABELS,
  type AssetCondition,
} from "../../assets/types";
import { buttonClass, fieldClass, type ProcessAssignment } from "../api";

export function AssetResolutionForm({
  processId,
  item,
  outcome,
  onCancel,
  onSaved,
  onBusy,
}: {
  processId: string;
  item: ProcessAssignment;
  outcome: "RECEIVED" | "LOSS_ACCEPTED";
  onCancel(): void;
  onSaved(): void;
  onBusy(value: boolean): void;
}) {
  const loss = outcome === "LOSS_ACCEPTED";
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [condition, setCondition] = useState<AssetCondition | "">("");
  const [locationId, setLocationId] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const locations = useCatalog<LocationOption>(loss ? null : "/map/locations");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending.current || uncertain) return;
    if (!reason.trim() || !confirmed || (!loss && !condition)) {
      setError("Completá los datos y la confirmación para continuar.");
      return;
    }
    pending.current = true;
    setBusy(true);
    onBusy(true);
    setError("");
    try {
      await api.request(
        `/employee-lifecycles/${processId}/assignments/${item.assignmentId}/resolution`,
        {
          method: "POST",
          body: JSON.stringify({
            outcome,
            reason: reason.trim(),
            confirmed,
            ...(loss
              ? {}
              : {
                  receivedCondition: condition,
                  locationId: locationId || null,
                }),
          }),
        },
      );
      onSaved();
    } catch (failure) {
      const unknown =
        !(failure instanceof ApiError) ||
        failure.status === 0 ||
        failure.status >= 500;
      setUncertain(unknown);
      setError(
        unknown
          ? "No pudimos confirmar el resultado. Volvé al proceso y actualizalo antes de reintentar."
          : errorMessage(failure),
      );
    } finally {
      pending.current = false;
      setBusy(false);
      onBusy(false);
    }
  }
  return (
    <form
      aria-label={loss ? "Documentar pérdida" : "Registrar recepción física"}
      onSubmit={(event) => void submit(event)}
      className="space-y-4 rounded-xl border border-amber-300 bg-amber-50/50 p-4 dark:border-amber-500/30 dark:bg-amber-500/5"
    >
      <h4 className="font-semibold">
        {loss ? "Documentar pérdida" : "Registrar recepción física"} ·{" "}
        {item.code}
      </h4>
      <p className="text-sm">
        {loss
          ? "El equipo no fue recuperado. Esta confirmación permite continuar el egreso y conserva el activo como perdido y fuera de los disponibles."
          : "Confirmá únicamente si recibiste el equipo. Se conservará el cierre anterior de su asignación y quedarán registrados esta recepción, su condición y ubicación. Su estado operativo se administra desde Activos."}
      </p>
      {!loss && (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm">
            Condición recibida
            <select
              required
              disabled={busy || uncertain}
              value={condition}
              onChange={(event) =>
                setCondition(event.target.value as AssetCondition)
              }
              className={fieldClass}
            >
              <option value="">Seleccionar condición</option>
              {Object.entries(ASSET_CONDITION_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Ubicación de recepción
            <select
              disabled={busy || uncertain || locations.loading}
              value={locationId}
              onChange={(event) => setLocationId(event.target.value)}
              className={fieldClass}
            >
              <option value="">Conservar ubicación base registrada</option>
              {locations.items
                .filter((row) => row.status === "ACTIVE")
                .map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name} · {row.city}
                  </option>
                ))}
            </select>
          </label>
        </div>
      )}
      {locations.error && <p role="alert">{locations.error}</p>}
      <label className="block text-sm font-medium">
        {loss ? "Motivo de la pérdida" : "Observaciones de recepción"}
        <textarea
          required
          maxLength={1000}
          disabled={busy || uncertain}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          className={`${fieldClass} min-h-24`}
        />
      </label>
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          required
          disabled={busy || uncertain}
          checked={confirmed}
          onChange={(event) => setConfirmed(event.target.checked)}
          className="mt-1 size-4"
        />
        <span>
          {loss
            ? "Confirmo que el equipo no fue recuperado y autorizo continuar el egreso con esta pérdida documentada."
            : "Confirmo que recibí físicamente este equipo."}
        </span>
      </label>
      {error && (
        <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className={buttonClass}
        >
          {uncertain ? "Volver al proceso" : "Cancelar confirmación"}
        </button>
        <button
          type="submit"
          disabled={
            busy ||
            uncertain ||
            (!loss && (locations.loading || !!locations.error))
          }
          className="min-h-10 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy
            ? "Guardando…"
            : loss
              ? "Confirmar pérdida documentada"
              : "Confirmar recepción física"}
        </button>
      </div>
    </form>
  );
}
