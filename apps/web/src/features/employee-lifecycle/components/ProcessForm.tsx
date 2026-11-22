import { useRef, useState, type FormEvent } from 'react';
import { api } from '../../../api';
import { ApiError, errorMessage } from '../../../api/client';
import { useCatalog } from '../../../hooks/useCatalog';
import type { ApiUser } from '../../users/api';
import type { LifecycleType } from '../types';
import { buttonClass, fieldClass, type ProcessDetail } from '../api';
export function ProcessForm({ process, onSaved, onCancel, onBusy }: { process?: ProcessDetail; onSaved: (id: string) => void; onCancel: () => void; onBusy: (value: boolean) => void }) {
  const users = useCatalog<ApiUser>(process ? null : '/users?sort=fullName&direction=asc');
  const [userId, setUserId] = useState(process?.userId ?? '');
  const [type, setType] = useState<LifecycleType>(process?.type ?? 'ONBOARDING');
  const [startDate, setStartDate] = useState(process?.startDate ?? '');
  const [targetDate, setTargetDate] = useState(process?.targetDate ?? '');
  const [notes, setNotes] = useState(process?.notes ?? '');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const pending = useRef(false);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (pending.current) return;
    if (!startDate || !targetDate || targetDate < startDate) { setError('La fecha objetivo debe ser igual o posterior al inicio.'); return; }
    pending.current = true; setBusy(true); onBusy(true); setError('');
    try {
      const result = await api.request<ProcessDetail>(process ? `/employee-lifecycles/${process.id}` : '/employee-lifecycles', { method: process ? 'PUT' : 'POST', body: JSON.stringify({ startDate, targetDate, notes: notes.trim() || null, ...(process ? {} : { userId, type }) }) });
      onSaved(result.id);
    } catch (failure) { setError(failure instanceof ApiError && failure.status >= 500 ? 'No pudimos confirmar el guardado. Actualizá los procesos antes de volver a intentarlo.' : errorMessage(failure)); }
    finally { pending.current = false; setBusy(false); onBusy(false); }
  }
  return <form onSubmit={submit} className="space-y-4">
    {users.loading && <p role="status">Cargando personas…</p>}{users.error && <p role="alert">{users.error} <button type="button" onClick={users.reload}>Actualizar personas</button></p>}
    <fieldset disabled={busy || users.loading || !!users.error} className="dialog-form-grid">
      {!process && <><label className="block text-sm font-medium">Tipo de proceso<select aria-label="Tipo de proceso" value={type} onChange={event => setType(event.target.value as LifecycleType)} className={fieldClass}><option value="ONBOARDING">Ingreso / onboarding</option><option value="OFFBOARDING">Egreso / offboarding</option></select></label><label className="block text-sm font-medium">Persona<select aria-label="Persona" required value={userId} onChange={event => setUserId(event.target.value)} className={fieldClass}><option value="">Seleccioná una persona</option>{users.items.filter(item => type === 'OFFBOARDING' || item.status === 'ACTIVE').map(item => <option key={item.id} value={item.id}>{item.fullName} · {item.email}{item.status === 'INACTIVE' ? ' (inactiva)' : ''}</option>)}</select></label></>}
      <div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-medium">Fecha de inicio<input type="date" required value={startDate} onChange={event => setStartDate(event.target.value)} className={fieldClass} /></label><label className="block text-sm font-medium">Fecha objetivo<input type="date" required min={startDate} value={targetDate} onChange={event => setTargetDate(event.target.value)} className={fieldClass} /></label></div>
      <label className="block text-sm font-medium">Observaciones<textarea rows={3} maxLength={1000} value={notes} onChange={event => setNotes(event.target.value)} className={fieldClass} /></label>
    </fieldset>
    {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>}
    <div className="flex flex-wrap justify-end gap-3"><button type="button" disabled={busy} onClick={onCancel} className={buttonClass}>Cancelar edición</button><button type="submit" disabled={busy || users.loading || !!users.error} className="min-h-10 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Guardando…' : process ? 'Guardar fechas y observaciones' : 'Crear proceso'}</button></div>
  </form>;
}
