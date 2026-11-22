import { useRef, useState, type FormEvent } from 'react';
import { api } from '../../../api';
import { ApiError, errorMessage } from '../../../api/client';
import { useCatalog } from '../../../hooks/useCatalog';
import type { ApiUser } from '../../users/api';
import type { ApiAsset } from '../../assets/api';
import type { ApiAssignment } from '../../assignments/api';
import type { RequestDetail, RequestSummary } from '../../requests/api';
import type { ProcessDetail, ProcessSummary } from '../../employee-lifecycle/api';
import type { DeliveryMethod, ShipmentDirection, ShipmentPurpose } from '../types';
import { buttonClass, fieldClass, methodLabels, purposeLabels, type ShipmentDetail, type ShipmentLocation } from '../api';
export function ShipmentForm({ request, process, onCreated, onCancel, onBusy }: { request?: RequestDetail; process?: ProcessDetail; onCreated: (id: string) => void; onCancel: () => void; onBusy: (value: boolean) => void }) {
  const [recipientId, setRecipientId] = useState(process?.userId ?? request?.requesterId ?? '');
  const [direction, setDirection] = useState<ShipmentDirection>(process?.type === 'OFFBOARDING' ? 'RETURN' : 'OUTBOUND');
  const [purpose, setPurpose] = useState<ShipmentPurpose>(process ? process.type : request ? request.type === 'ASSET_CHANGE' ? 'ASSET_CHANGE' : 'NEW_ASSET' : 'ONBOARDING');
  const [method, setMethod] = useState<DeliveryMethod>('SHIPMENT'); const [siteId, setSiteId] = useState(''); const [assetIds, setAssetIds] = useState<string[]>([]);
  const [requestId, setRequestId] = useState(request?.id ?? ''); const [processId, setProcessId] = useState(process?.id ?? '');
  const [date, setDate] = useState(''); const [tracking, setTracking] = useState(''); const [notes, setNotes] = useState(''); const [search, setSearch] = useState('');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const pending = useRef(false);
  const users = useCatalog<ApiUser>('/users?sort=fullName&direction=asc'); const sites = useCatalog<ShipmentLocation>('/shipments/sites');
  const stock = useCatalog<ApiAsset>(direction === 'OUTBOUND' ? '/assets?status=ACTIVE&assigned=false' : null);
  const returns = useCatalog<ApiAssignment>(direction === 'RETURN' && recipientId ? `/assignments?userId=${recipientId}&status=ACTIVE` : null);
  const requestPurpose = ['ASSET_CHANGE', 'NEW_ASSET', 'EXTRA_ASSET'].includes(purpose);
  const requests = useCatalog<RequestSummary>(requestPurpose && recipientId ? `/requests?requesterId=${recipientId}` : null);
  const processes = useCatalog<ProcessSummary>(!requestPurpose && recipientId ? `/employee-lifecycles?userId=${recipientId}&type=${purpose}&status=IN_PROGRESS` : null);
  const loading = users.loading || sites.loading || stock.loading || returns.loading || requests.loading || processes.loading;
  const catalogError = users.error || sites.error || stock.error || returns.error || requests.error || processes.error;
  const recipient = users.items.find(item => item.id === recipientId);
  const availableSites = sites.items.filter(item => method !== 'OFFICE_PICKUP' || item.type === 'OFFICE');
  const choices = direction === 'OUTBOUND' ? stock.items.filter(item => item.locationId === siteId) : returns.items.map(item => item.asset);
  const eligibleRequests = requests.items.filter(item => item.type === (purpose === 'ASSET_CHANGE' ? 'ASSET_CHANGE' : 'NEW_ASSET') && ['APPROVED', 'IN_PROGRESS', 'WAITING_USER'].includes(item.status));
  const term = search.trim().toLocaleLowerCase('es-AR');
  function clearLinks() { setRequestId(''); setProcessId(''); }
  async function submit(event: FormEvent) {
    event.preventDefault(); if (pending.current || loading || catalogError) return;
    if (!recipientId || !availableSites.some(item => item.id === siteId) || assetIds.length === 0 || assetIds.length > 50 || assetIds.some(id => !choices.some(item => item.id === id))) { setError('Seleccioná destinatario, sede y entre 1 y 50 activos válidos.'); return; }
    pending.current = true; setBusy(true); onBusy(true); setError('');
    try {
      const result = await api.request<ShipmentDetail>('/shipments', { method: 'POST', body: JSON.stringify({ recipientId, direction, purpose, deliveryMethod: method, siteLocationId: siteId, assetIds, requestId: requestPurpose ? requestId || null : null, lifecycleId: requestPurpose ? null : processId || null, expectedDeliveryDate: date || null, trackingNumber: method === 'SHIPMENT' ? tracking.trim() || null : null, notes: notes.trim() || null }) }); onCreated(result.id);
    } catch (failure) { setError(failure instanceof ApiError && failure.status >= 500 ? 'No pudimos confirmar la creación. Actualizá los envíos antes de volver a intentarlo.' : errorMessage(failure)); }
    finally { pending.current = false; setBusy(false); onBusy(false); }
  }
  return <form onSubmit={submit} className="space-y-4">
    <fieldset disabled={busy} className="dialog-form-grid">
      <label className="block text-sm font-medium">Dirección del movimiento<select aria-label="Dirección del movimiento" className={fieldClass} value={direction} onChange={event => { const value = event.target.value as ShipmentDirection; setDirection(value); setPurpose(value === 'RETURN' ? 'OFFBOARDING' : 'ONBOARDING'); setAssetIds([]); clearLinks(); }}><option value="OUTBOUND">Entrega</option><option value="RETURN">Devolución</option></select></label>
      <label className="block text-sm font-medium">Finalidad<select aria-label="Finalidad" className={fieldClass} value={purpose} onChange={event => { setPurpose(event.target.value as ShipmentPurpose); clearLinks(); }}>{(Object.entries(purposeLabels) as [ShipmentPurpose, string][]).filter(([value]) => direction === 'RETURN' ? ['OFFBOARDING', 'ASSET_CHANGE'].includes(value) : value !== 'OFFBOARDING').map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="block text-sm font-medium">Destinatario<select aria-label="Destinatario" required className={fieldClass} value={recipientId} onChange={event => { setRecipientId(event.target.value); setAssetIds([]); clearLinks(); }}><option value="">Seleccioná una persona</option>{users.items.filter(item => direction === 'RETURN' || item.status === 'ACTIVE').map(item => <option key={item.id} value={item.id}>{item.fullName} · {item.email}</option>)}</select></label>
      <label className="block text-sm font-medium">Modalidad<select aria-label="Modalidad" className={fieldClass} value={method} onChange={event => { setMethod(event.target.value as DeliveryMethod); setSiteId(''); setAssetIds([]); }}>{Object.entries(methodLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      {method === 'SHIPMENT' && recipient && <p className="rounded-lg border border-slate-200 p-3 text-sm dark:border-white/10">Ubicación registrada del destinatario: {recipient.location ? `${recipient.location.name} · ${recipient.location.address} · ${recipient.location.city}` : 'La persona necesita una ubicación activa y completa antes de crear el envío.'}</p>}
      <label className="block text-sm font-medium">Sede logística<select aria-label="Sede logística" required className={fieldClass} value={siteId} onChange={event => { setSiteId(event.target.value); setAssetIds([]); }}><option value="">Seleccioná una oficina o depósito</option>{availableSites.map(item => <option key={item.id} value={item.id}>{item.name} · {item.address} · {item.city}</option>)}</select></label>
      <section className="dialog-wide space-y-3"><h3 className="font-semibold">Activos del movimiento · {assetIds.length} seleccionados</h3><p className="text-xs text-slate-500">{direction === 'OUTBOUND' ? 'Se muestran equipos activos sin asignación con ubicación base en la sede seleccionada.' : 'Se muestran las asignaciones vigentes del destinatario.'}</p><label className="block text-sm">Buscar activos del movimiento<input type="search" value={search} onChange={event => setSearch(event.target.value)} className={fieldClass} /></label><div className="max-h-52 space-y-2 overflow-y-auto rounded-lg border border-slate-200 p-3 dark:border-white/10">{choices.filter(item => !term || `${item.code} ${item.name} ${item.model}`.toLocaleLowerCase('es-AR').includes(term)).map(item => <label key={item.id} className="flex items-start gap-3 text-sm"><input type="checkbox" checked={assetIds.includes(item.id)} disabled={!assetIds.includes(item.id) && assetIds.length >= 50} onChange={event => setAssetIds(current => event.target.checked ? [...current, item.id] : current.filter(id => id !== item.id))} className="mt-1 size-4 accent-indigo-600" /><span>{item.code} · {item.name} · {item.model}</span></label>)}{!choices.length && !loading && <p className="text-sm text-slate-500">No hay equipos para esta selección.</p>}</div></section>
      {requestPurpose ? <label className="block text-sm font-medium">Solicitud vinculada (opcional)<select aria-label="Solicitud vinculada" className={fieldClass} value={requestId} onChange={event => setRequestId(event.target.value)}><option value="">Sin solicitud vinculada</option>{eligibleRequests.map(item => <option key={item.id} value={item.id}>{item.code} · {item.title}</option>)}</select></label> : <label className="block text-sm font-medium">Proceso vinculado (opcional)<select aria-label="Proceso vinculado" className={fieldClass} value={processId} onChange={event => setProcessId(event.target.value)}><option value="">Sin proceso vinculado</option>{processes.items.map(item => <option key={item.id} value={item.id}>{item.userFullName} · {item.startDate} · {item.notes}</option>)}</select></label>}
      <label className="block text-sm font-medium">Fecha estimada<input type="date" className={fieldClass} value={date} onChange={event => setDate(event.target.value)} /></label>
      {method === 'SHIPMENT' && <label className="block text-sm font-medium">Número de seguimiento<input maxLength={160} className={fieldClass} value={tracking} onChange={event => setTracking(event.target.value)} /></label>}
      <label className="block text-sm font-medium">Observaciones<textarea maxLength={1000} rows={3} className={fieldClass} value={notes} onChange={event => setNotes(event.target.value)} /></label>
    </fieldset>
    {loading && <p role="status">Cargando opciones…</p>}{catalogError && <p role="alert">{catalogError} <button type="button" onClick={() => { users.reload(); sites.reload(); stock.reload(); returns.reload(); requests.reload(); processes.reload(); }}>Actualizar opciones</button></p>}{error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>}
    <div className="flex flex-wrap justify-end gap-3"><button type="button" disabled={busy} className={buttonClass} onClick={onCancel}>Cancelar creación</button><button type="submit" disabled={busy || loading || !!catalogError} className="min-h-10 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Guardando…' : 'Crear envío'}</button></div>
  </form>;
}
