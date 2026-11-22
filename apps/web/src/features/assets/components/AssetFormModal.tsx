import { useState, type FormEvent } from "react";
import { Check, Package, X } from "lucide-react";

import { coordinateInputValid } from "../../locations/mapData";
import { useCatalog } from "../../../hooks/useCatalog";
import type { Category, EditorValues, LocationOption } from "../api";
import {
  ASSET_CONDITIONS,
  ASSET_CONDITION_LABELS,
  ASSET_STATUS_LABELS,
  EMPTY_ASSET_FORM,
  type Asset,

  type AssetCondition,

  type AssetStatus,
} from "../types";

type AssetFormModalProps = {
  asset: Asset | null;
  nextCode: string;
  onClose: () => void;
  onSave: (values: EditorValues) => Promise<string | void>;
  existingSerialNumbers: string[];
};

const fieldClassName =
  "mt-1.5 block min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 disabled:cursor-not-allowed disabled:bg-slate-50 dark:border-white/10 dark:bg-[#0b0d12] dark:text-slate-100 dark:placeholder:text-slate-600 dark:focus:border-indigo-400 dark:disabled:bg-white/[0.03]";

const labelClassName = "text-sm font-medium text-slate-700 dark:text-slate-300";

export function AssetFormModal({ asset, nextCode, onClose, onSave, existingSerialNumbers }: AssetFormModalProps) {
  const [form, setForm] = useState<EditorValues>(() => ({
    categoryId: asset?.categoryId ?? "", locationId: asset?.locationId ?? "",
    locationMode: asset ? "existing" : "new", locationType: "OFFICE", country: "", province: "", city: "", address: "", postalCode: "", latitude: "", longitude: "",
    ...(asset
      ? {
          name: asset.name,
          model: asset.model,
          category: asset.category,
          serialNumber: asset.serialNumber,
          ram: asset.ram,
          storage: asset.storage,
          condition: asset.condition,
          status: asset.status,
          location: asset.location,
          notes: asset.notes,
        }
      : { ...EMPTY_ASSET_FORM }),
    renewalDate: asset?.renewalDate ?? "",
  }));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const categories = useCatalog<Category>("/asset-categories?active=true");
  const locations = useCatalog<LocationOption>("/map/locations");
  const activeCategories = categories.items;

  function updateField<K extends keyof EditorValues>(key: K, value: EditorValues[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const cleanedName = form.name.trim();
    const cleanedModel = form.model.trim();
    const cleanedLocation = form.location.trim();

    if (busy) return;
    if (!cleanedName || !cleanedModel || !form.categoryId || (form.locationMode === "new" && (!cleanedLocation || !form.country.trim() || !form.province.trim() || !form.city.trim() || !form.address.trim())) || (form.locationMode === "existing" && !form.locationId)) {
      setError("Completá el nombre, el modelo y la ubicación base para continuar.");
      return;
    }

    if (form.locationMode === "new" && !coordinateInputValid(form.latitude, form.longitude)) {
      setError("Ingresá ambas coordenadas válidas: latitud entre -90 y 90 y longitud entre -180 y 180.");
      return;
    }
    if (form.serialNumber.trim().length > 100) {
      setError("El número de serie no puede superar los 100 caracteres.");
      return;
    }

    const normalizedSerial = form.serialNumber.trim().toLocaleLowerCase("es-AR");
    if (normalizedSerial && existingSerialNumbers.some((serial) => serial.trim().toLocaleLowerCase("es-AR") === normalizedSerial)) {
      setError("Ese número de serie ya está registrado. Verificá el dato antes de continuar.");
      return;
    }

    setBusy(true);
    const failure = await onSave({
      ...form,
      name: cleanedName,
      model: cleanedModel,
      location: cleanedLocation,
      serialNumber: form.serialNumber.trim(),
      ram: form.ram.trim(),
      storage: form.storage.trim(),
      notes: form.notes.trim(),
    });
    setBusy(false);
    if (failure) setError(failure);
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-5"
      onMouseDown={(event) => {
        if (!busy && event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="asset-form-title"
        className="workspace-dialog flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#11141b] sm:rounded-2xl"
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6 dark:border-white/10">
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
              <Package size={19} aria-hidden="true" />
            </div>
            <div>
              <h2 id="asset-form-title" className="text-lg font-semibold text-slate-950 dark:text-white">
                {asset ? "Editar activo" : "Registrar activo"}
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {asset ? `Actualizá los datos de ${asset.code}.` : `El identificador ${nextCode.toLowerCase()}.`}
              </p>
            </div>
          </div>
          <button type="button" disabled={busy} onClick={onClose} aria-label="Cerrar formulario" className="flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white">
            <X size={19} aria-hidden="true" />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="dialog-form-grid overflow-y-auto px-5 py-5 sm:px-6">
            <section><h3 className="font-semibold">Identificación del activo</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className={labelClassName}>
                Nombre <span className="text-rose-600">*</span>
                <input className={fieldClassName} value={form.name} onChange={(event) => updateField("name", event.target.value)} maxLength={120} required placeholder="Ej. Notebook corporativa" autoFocus />
              </label>

              <label className={labelClassName}>
                Modelo <span className="text-rose-600">*</span>
                <input className={fieldClassName} value={form.model} onChange={(event) => updateField("model", event.target.value)} maxLength={120} required placeholder="Ej. ThinkPad T14" />
              </label>

              <label className={labelClassName}>
                Categoría <span className="text-rose-600">*</span>
                <select className={fieldClassName} value={form.categoryId} onChange={(event) => updateField("categoryId", event.target.value)} required>
                  <option value="">Seleccioná una categoría</option>
                  {asset?.categoryId && !activeCategories.some(item => item.id === asset.categoryId) && <option value={asset.categoryId}>{asset.category} (actual)</option>}
                  {activeCategories.map((category) => <option value={category.id} key={category.id}>{category.name}{category.active ? "" : " (inactiva)"}</option>)}
                </select>
              </label>

              <label className={labelClassName}>
                Número de serie <span className="font-normal text-slate-400">(opcional)</span>
                <input className={fieldClassName} value={form.serialNumber} onChange={(event) => updateField("serialNumber", event.target.value)} maxLength={100} placeholder="Ingresá el número de serie" />
              </label>
            </div>

            </section><section><h3 className="font-semibold">Características y estado</h3>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className={labelClassName}>
                Memoria RAM <span className="font-normal text-slate-400">(opcional)</span>
                <input className={fieldClassName} value={form.ram} onChange={(event) => updateField("ram", event.target.value)} maxLength={40} placeholder="Ej. 16 GB" />
              </label>

              <label className={labelClassName}>
                Almacenamiento <span className="font-normal text-slate-400">(opcional)</span>
                <input className={fieldClassName} value={form.storage} onChange={(event) => updateField("storage", event.target.value)} maxLength={60} placeholder="Ej. SSD 512 GB" />
              </label>

              <label className={labelClassName}>
                Condición física <span className="text-rose-600">*</span>
                <select className={fieldClassName} value={form.condition} onChange={(event) => updateField("condition", event.target.value as AssetCondition)} required>
                  {ASSET_CONDITIONS.map((condition) => <option value={condition} key={condition}>{ASSET_CONDITION_LABELS[condition]}</option>)}
                </select>
              </label>

              <label className={labelClassName}>
                Estado operativo <span className="text-rose-600">*</span>
                <select className={fieldClassName} value={form.status} onChange={(event) => updateField("status", event.target.value as AssetStatus)} required>
                  {Object.entries(ASSET_STATUS_LABELS).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                </select>
              </label>

              <label className={labelClassName}>Fecha de renovación (opcional)
                <input type="date" className={fieldClassName} value={form.renewalDate} onChange={event => updateField("renewalDate", event.target.value)} />
              </label>
            </div></section><section className="dialog-wide"><h3 className="font-semibold">Ubicación y observaciones</h3><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <label className={labelClassName}>Ubicación base
                <select className={fieldClassName} value={form.locationMode} onChange={event => updateField("locationMode", event.target.value as "existing" | "new")}><option value="new">Registrar nueva ubicación</option><option value="existing">Usar ubicación registrada</option></select>
              </label>
              {form.locationMode === "existing" ? <label className={`${labelClassName} sm:col-span-2`}>Ubicación registrada
                <select className={fieldClassName} required value={form.locationId} onChange={event => updateField("locationId", event.target.value)}><option value="">Seleccioná una ubicación</option>
                  {asset?.locationId && !locations.items.some(item => item.id === asset.locationId) && <option value={asset.locationId}>{asset.location} (actual)</option>}
                  {locations.items.filter(item => item.status === "ACTIVE" || item.id === asset?.locationId).map(item => <option key={item.id} value={item.id}>{item.name} · {item.city} · {item.address}</option>)}
                </select>
              </label> : <>
                <label className={labelClassName}>Nombre de ubicación<input required maxLength={160} className={fieldClassName} value={form.location} onChange={event => updateField("location", event.target.value)} /></label>
                <label className={labelClassName}>Tipo de ubicación<select className={fieldClassName} value={form.locationType} onChange={event => updateField("locationType", event.target.value as EditorValues["locationType"])}><option value="OFFICE">Oficina</option><option value="WAREHOUSE">Depósito</option><option value="HOME">Domicilio</option></select></label>
                {([['country', 'País', 80], ['province', 'Provincia', 80], ['city', 'Ciudad', 80], ['address', 'Dirección', 160], ['postalCode', 'Código postal (opcional)', 20]] as const).map(([key, label, max]) => <label key={key} className={labelClassName}>{label}<input required={key !== "postalCode"} maxLength={max} className={fieldClassName} value={form[key]} onChange={event => updateField(key, event.target.value)} /></label>)}
                {(['latitude', 'longitude'] as const).map(key => <label key={key} className={labelClassName}>{key === 'latitude' ? 'Latitud (opcional)' : 'Longitud (opcional)'}<input type="number" step="any" min={key === 'latitude' ? -90 : -180} max={key === 'latitude' ? 90 : 180} className={fieldClassName} value={form[key]} onChange={event => updateField(key, event.target.value)} /></label>)}
                <p className="text-xs text-slate-500 sm:col-span-2">Coordenadas de la ubicación base. Podés dejar ambas vacías; no se calcula una posición por localidad.</p>
              </>}
              <p className="text-xs text-slate-500 sm:col-span-2">La ubicación base no modifica el domicilio del usuario ni realiza seguimiento GPS.</p>

              <label className={`${labelClassName} sm:col-span-2`}>
                Observaciones <span className="font-normal text-slate-400">(opcional)</span>
                <textarea className={`${fieldClassName} min-h-24 resize-y`} value={form.notes} onChange={(event) => updateField("notes", event.target.value)} maxLength={1000} rows={3} placeholder="Información útil para el equipo de soporte..." />
              </label>
            </div>

            </section>
            {asset?.assignedUserId && form.status !== "ACTIVE" && <p role="note" className="dialog-wide rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">Al guardar, se cerrará la asignación actual y se avisará al usuario. Esto no registra una devolución física.</p>}
            {(categories.loading || locations.loading) && <p role="status">Cargando categorías y ubicaciones…</p>}
            {(categories.error || locations.error) && <p role="alert">{categories.error || locations.error}</p>}
            {error && (
              <p role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-300">
                {error}
              </p>
            )}
          </div>

          <footer className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50 px-5 py-4 sm:flex-row sm:justify-end sm:px-6 dark:border-white/10 dark:bg-white/[0.02]">
            <button type="button" disabled={busy} onClick={onClose} className="min-h-10 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:bg-white/[0.08]">
              Cancelar
            </button>
            <button disabled={busy || categories.loading || !!categories.error || (form.locationMode === "existing" && (locations.loading || !!locations.error))} type="submit" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#11141b]">
              <Check size={16} aria-hidden="true" />
              {busy ? "Guardando…" : asset ? "Guardar cambios" : "Registrar activo"}
            </button>
          </footer>
        </form>
      </section>
    </div>
  );
}
