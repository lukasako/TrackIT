import { useRef, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { api } from '../../../api';
import { ApiError, errorMessage } from '../../../api/client';
import { useCatalog } from '../../../hooks/useCatalog';
import type { ApiAsset, LocationOption } from '../../assets/api';
import { ASSET_CONDITION_LABELS, type AssetCondition } from '../../assets/types';
import type { ApiUser } from '../../users/api';
import { assignmentDate, assignmentStatusLabel, type AssignmentDialogState } from '../api';

const inputClass = 'mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-white/10 dark:bg-[#0b0d12] dark:text-slate-100';
const secondaryClass = 'min-h-10 rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:hover:bg-white/[0.06]';

type Props = { state: AssignmentDialogState; onClose: () => void; onSaved: (message: string) => void; onRefresh: () => void };
export function AssignmentDialog({ state, onClose, onSaved, onRefresh }: Props) {
  const [assetIds, setAssetIds] = useState<string[]>([]);
  const [assetSearch, setAssetSearch] = useState('');
  const [userId, setUserId] = useState('');
  const [notes, setNotes] = useState('');
  const [returnNotes, setReturnNotes] = useState('');
  const [condition, setCondition] = useState<AssetCondition | ''>('');
  const [locationId, setLocationId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const editing = state.mode !== 'detail';
  const assets = useCatalog<ApiAsset>(state.mode === 'assign' ? '/assets?status=ACTIVE&assigned=false' : null);
  const users = useCatalog<ApiUser>(state.mode === 'assign' || state.mode === 'reassign' ? '/users?status=ACTIVE&sort=fullName&direction=asc' : null);
  const locations = useCatalog<LocationOption>(state.mode === 'return' || state.mode === 'reassign' ? '/map/locations' : null);
  const loading = assets.loading || users.loading || locations.loading;
  const catalogError = assets.error || users.error || locations.error;
  const assignment = state.mode === 'assign' ? null : state.assignment;
  const title = { assign: 'Nueva asignación', return: 'Registrar devolución', reassign: 'Reasignar activo', detail: 'Detalle de asignación' }[state.mode];
  const term = assetSearch.trim().toLocaleLowerCase('es-AR');
  const visibleAssets = assets.items.filter(asset => !term || `${asset.code} ${asset.name} ${asset.model}`.toLocaleLowerCase('es-AR').includes(term));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || loading || catalogError || !editing) return;
    if (state.mode === 'assign' && (assetIds.length < 1 || assetIds.length > 50 || assetIds.some(id => !assets.items.some(asset => asset.id === id)))) {
      setError('Seleccioná entre 1 y 50 activos disponibles.'); return;
    }
    if ((state.mode === 'assign' || state.mode === 'reassign') && !users.items.some(user => user.id === userId && user.id !== assignment?.userId)) {
      setError('Seleccioná una persona activa diferente de la destinataria actual.'); return;
    }
    if (state.mode !== 'assign' && !condition) { setError('Indicá la condición observada al recibir el equipo.'); return; }
    pending.current = true; setBusy(true); setError('');
    const optional = (value: string) => value.trim() || null;
    try {
      if (state.mode === 'assign') {
        await api.request(assetIds.length === 1 ? '/assignments' : '/assignments/batch', {
          method: 'POST', body: JSON.stringify({ ...(assetIds.length === 1 ? { assetId: assetIds[0] } : { assetIds }), userId, notes: optional(notes) }),
        });
        onSaved(assetIds.length === 1 ? 'Asignación registrada.' : `Se registraron ${assetIds.length} asignaciones.`);
      } else {
        await api.request(`/assignments/${state.assignment.id}/${state.mode}`, {
          method: 'POST', body: JSON.stringify({ returnedCondition: condition, returnNotes: optional(returnNotes), locationId: locationId || null, ...(state.mode === 'reassign' ? { userId, notes: optional(notes) } : {}) }),
        });
        onSaved(state.mode === 'return' ? 'Devolución registrada. Se conservaron el historial y el estado operativo del equipo.' : 'Reasignación registrada. La devolución anterior y la nueva entrega quedaron vinculadas al historial del activo.');
      }
    } catch (failure) { setError(failure instanceof ApiError && failure.status >= 500 ? 'No pudimos confirmar la operación. Actualizá los registros antes de volver a intentarlo.' : errorMessage(failure)); }
    finally { pending.current = false; setBusy(false); }
  }

  return <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-sm sm:items-center sm:p-5" onMouseDown={event => { if (!busy && event.target === event.currentTarget) onClose(); }}>
    <section role="dialog" aria-modal="true" aria-labelledby="assignment-modal-title" className="workspace-dialog flex max-h-[94vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#11141b] sm:rounded-2xl">
      <header className="flex items-start justify-between gap-4 border-b border-slate-200 p-5 dark:border-white/10"><div><h2 id="assignment-modal-title" className="text-lg font-semibold">{title}</h2><p className="mt-1 text-sm text-slate-500">{state.mode === 'assign' ? 'Seleccioná los equipos y la persona que los recibe.' : 'Consultá y conservá el registro de cada entrega y devolución.'}</p></div><button disabled={busy} type="button" onClick={onClose} aria-label="Cerrar ventana" className="rounded-lg p-2 hover:bg-slate-100 dark:hover:bg-white/10"><X size={18} /></button></header>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <div className="dialog-content-grid overflow-y-auto p-5">
          {assignment && <section aria-label="Datos de la asignación" className={`${state.mode === "detail" ? "dialog-wide dialog-summary-grid" : "space-y-2"} rounded-xl bg-slate-50 p-4 text-sm dark:bg-white/[0.04]`}>
            <p className="font-semibold">{assignment.asset.code} · {assignment.asset.name}</p><p>{assignment.asset.model}</p>
            <p>Persona destinataria: {assignment.recipient.fullName} · {assignment.recipient.email}</p>
            <p>Entregado por {assignment.assignedByName} · {assignmentDate(assignment.assignedAt)}</p>
            <p>Condición al entregar: {ASSET_CONDITION_LABELS[assignment.assignedCondition]}</p>
            <p className="whitespace-pre-wrap break-words">Observaciones de entrega: {assignment.notes || 'Sin observaciones'}</p>
            {assignment.returnedAt && <><p>{assignmentStatusLabel(assignment.status)} · Registrado por {assignment.returnedByName ?? 'Usuario registrado'} · {assignmentDate(assignment.returnedAt)}</p>{assignment.status === 'RETURNED' && <p>Condición al devolver: {assignment.returnedCondition ? ASSET_CONDITION_LABELS[assignment.returnedCondition] : 'Sin datos'}</p>}<p className="whitespace-pre-wrap break-words">Motivo del cierre: {assignment.returnNotes || 'Sin observaciones'}</p></>}
          </section>}
          {loading && <p role="status">Cargando opciones actualizadas…</p>}
          {catalogError && <div role="alert"><p>{catalogError}</p><button type="button" className={secondaryClass} onClick={() => { assets.reload(); users.reload(); locations.reload(); }}>Actualizar opciones</button></div>}
          {editing && <fieldset disabled={busy || loading || !!catalogError} className={assignment ? "space-y-4 disabled:opacity-60" : "dialog-form-grid dialog-wide disabled:opacity-60"}>
            {state.mode === 'assign' && <>
              <label className="block text-sm font-medium">Buscar activos disponibles<input type="search" value={assetSearch} onChange={event => setAssetSearch(event.target.value)} className={inputClass} /></label>
              <fieldset className="space-y-2"><legend className="mb-2 text-sm font-semibold">Activos a entregar · {assetIds.length} seleccionados (máximo 50)</legend>
                <div className="max-h-52 space-y-2 overflow-y-auto rounded-lg border border-slate-200 p-3 dark:border-white/10">{visibleAssets.map(asset => <label key={asset.id} className="flex items-start gap-3 rounded-lg p-2 hover:bg-slate-50 dark:hover:bg-white/5"><input type="checkbox" checked={assetIds.includes(asset.id)} disabled={!assetIds.includes(asset.id) && assetIds.length >= 50} onChange={event => setAssetIds(current => event.target.checked ? [...current, asset.id] : current.filter(id => id !== asset.id))} className="mt-1 size-4 accent-indigo-600" /><span className="min-w-0 break-words text-sm">{asset.code} · {asset.name} · {asset.model}</span></label>)}{!visibleAssets.length && <p className="text-sm">No hay activos disponibles para esta búsqueda.</p>}</div>
              </fieldset>
            </>}
            {(state.mode === 'assign' || state.mode === 'reassign') && <label className="block text-sm font-medium">Persona destinataria<select required value={userId} onChange={event => setUserId(event.target.value)} className={inputClass}><option value="">Seleccioná una persona activa</option>{users.items.filter(user => user.id !== assignment?.userId).map(user => <option key={user.id} value={user.id}>{user.fullName} · {user.email}</option>)}</select></label>}
            {state.mode !== 'assign' && <>
              <label className="block text-sm font-medium">Condición al devolver<select required value={condition} onChange={event => setCondition(event.target.value as AssetCondition)} className={inputClass}><option value="">Seleccioná la condición observada</option>{Object.entries(ASSET_CONDITION_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <label className="block text-sm font-medium">Ubicación de recepción<select value={locationId} onChange={event => setLocationId(event.target.value)} className={inputClass}><option value="">Conservar ubicación base registrada</option>{locations.items.filter(location => location.status === 'ACTIVE').map(location => <option key={location.id} value={location.id}>{location.name} · {location.city} · {location.address}</option>)}</select></label>
              <label className="block text-sm font-medium">Observaciones de devolución<textarea maxLength={1000} rows={3} value={returnNotes} onChange={event => setReturnNotes(event.target.value)} className={inputClass} /></label>
              <p className="text-xs text-slate-500">La condición física se actualizará con lo observado. El estado operativo del activo se conserva.</p>
            </>}
            {(state.mode === 'assign' || state.mode === 'reassign') && <label className="block text-sm font-medium">Observaciones de entrega<textarea maxLength={1000} rows={3} value={notes} onChange={event => setNotes(event.target.value)} className={inputClass} /></label>}
          </fieldset>}
          {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700 dark:border-rose-400/20 dark:bg-rose-400/10 dark:text-rose-300"><p>{error}</p><button type="button" disabled={busy} onClick={onRefresh} className="mt-2 underline">Cerrar y actualizar registros</button></div>}
        </div>
        <footer className="flex flex-wrap justify-end gap-3 border-t border-slate-200 p-4 dark:border-white/10"><button type="button" disabled={busy} onClick={onClose} className={secondaryClass}>{editing ? 'Cancelar' : 'Cerrar'}</button>{editing && <button type="submit" disabled={busy || loading || !!catalogError} className="min-h-10 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">{busy ? 'Guardando…' : state.mode === 'assign' ? 'Confirmar asignación' : state.mode === 'return' ? 'Confirmar devolución' : 'Confirmar reasignación'}</button>}</footer>
      </form>
    </section>
  </div>;
}
