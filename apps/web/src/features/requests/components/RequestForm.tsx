import { useRef, useState, type FormEvent } from 'react';
import { api } from '../../../api';
import { ApiError, errorMessage } from '../../../api/client';
import { useAuth } from '../../../auth/useAuth';
import { useCatalog } from '../../../hooks/useCatalog';
import type { RequestPriority, RequestType } from '../types';
import { buttonClass, fieldClass, priorityLabels, typeLabels, type ItemInput, type RequestAsset, type RequestDetail } from '../api';
export function RequestForm({ onCreated, onCancel, onBusy }: { onCreated: (id: string) => void; onCancel: () => void; onBusy: (busy: boolean) => void }) {
  const { user } = useAuth(); const role = user!.roles[0];
  const [type, setType] = useState<RequestType>('SUPPORT'); const [title, setTitle] = useState(''); const [description, setDescription] = useState(''); const [priority, setPriority] = useState<RequestPriority>('MEDIUM');
  const [assetIds, setAssetIds] = useState<string[]>([]); const [search, setSearch] = useState(''); const [items, setItems] = useState<ItemInput[]>([]); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const pending = useRef(false);
  const equipment = type === 'ASSET_CHANGE' || type === 'NEW_ASSET'; const references = type === 'ASSET_CHANGE' || type === 'SUPPORT';
  const categories = useCatalog<{ id: string; name: string }>(equipment ? '/requests/item-categories' : null);
  const ownAssets = useCatalog<RequestAsset>(references && (role === 'EMPLOYEE' || role === 'MANAGER') ? '/me/assets' : null);
  const inventory = useCatalog<RequestAsset>(references && role !== 'EMPLOYEE' ? '/assets' : null);
  const assets = [...new Map([...ownAssets.items, ...inventory.items].map(item => [item.id, item])).values()];
  const loading = categories.loading || ownAssets.loading || inventory.loading; const catalogError = categories.error || ownAssets.error || inventory.error;
  const term = search.trim().toLocaleLowerCase('es-AR');
  async function submit(event: FormEvent) {
    event.preventDefault(); if (pending.current || loading || catalogError) return;
    if (!title.trim() || !description.trim()) { setError('Completá el título y la descripción.'); return; }
    if (type === 'ASSET_CHANGE' && assetIds.length === 0) { setError('Seleccioná al menos un activo para cambiar.'); return; }
    if (equipment && (type === 'NEW_ASSET' && items.length === 0 || items.some(item => !item.categoryId || !item.description.trim() || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20))) { setError('Completá cada artículo con categoría, descripción y cantidad entre 1 y 20.'); return; }
    pending.current = true; setBusy(true); onBusy(true); setError('');
    try {
      const result = await api.request<RequestDetail>('/requests', { method: 'POST', body: JSON.stringify({ type, title: title.trim(), description: description.trim(), priority, assetIds: references ? assetIds : [], requestedItems: equipment ? items.map(item => ({ ...item, description: item.description.trim() })) : [] }) });
      onCreated(result.id);
    } catch (failure) { setError(failure instanceof ApiError && failure.status >= 500 ? 'No pudimos confirmar la creación. Actualizá las solicitudes antes de volver a intentarlo.' : errorMessage(failure)); }
    finally { pending.current = false; setBusy(false); onBusy(false); }
  }
  return <form onSubmit={submit} className="space-y-4">
    <fieldset disabled={busy} className="dialog-form-grid">
      <label className="block text-sm font-medium">Tipo de solicitud<select aria-label="Tipo de solicitud" value={type} onChange={event => { const next = event.target.value as RequestType; setType(next); if (next === 'NEW_ASSET' && items.length === 0) setItems([{ categoryId: '', description: '', quantity: 1 }]); }} className={fieldClass}>{Object.entries(typeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="block text-sm font-medium">Título<input required maxLength={160} value={title} onChange={event => setTitle(event.target.value)} className={fieldClass} /></label>
      <label className="block text-sm font-medium">Descripción<textarea required maxLength={5000} rows={4} value={description} onChange={event => setDescription(event.target.value)} className={fieldClass} /></label>
      <label className="block text-sm font-medium">Prioridad<select aria-label="Prioridad" value={priority} onChange={event => setPriority(event.target.value as RequestPriority)} className={fieldClass}>{Object.entries(priorityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      {equipment && <section className="space-y-3"><p className="text-sm text-slate-500">Esta solicitud requiere la aprobación de tu Manager antes de que Soporte la gestione.</p><h3 className="font-semibold">Artículos solicitados</h3>{items.map((item, index) => <div key={index} className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-white/10"><label className="block text-sm">Categoría del artículo {index + 1}<select aria-label={`Categoría del artículo ${index + 1}`} required value={item.categoryId} onChange={event => setItems(current => current.map((row, position) => position === index ? { ...row, categoryId: event.target.value } : row))} className={fieldClass}><option value="">Seleccioná una categoría</option>{categories.items.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label className="block text-sm">Descripción del artículo {index + 1}<textarea required maxLength={1000} value={item.description} onChange={event => setItems(current => current.map((row, position) => position === index ? { ...row, description: event.target.value } : row))} className={fieldClass} /></label><label className="block text-sm">Cantidad del artículo {index + 1}<input required type="number" min={1} max={20} value={item.quantity} onChange={event => setItems(current => current.map((row, position) => position === index ? { ...row, quantity: Number(event.target.value) } : row))} className={fieldClass} /></label><button type="button" className={buttonClass} onClick={() => setItems(current => current.filter((_, position) => position !== index))}>Quitar artículo {index + 1}</button></div>)}<button type="button" disabled={items.length >= 50} className={buttonClass} onClick={() => setItems(current => [...current, { categoryId: '', description: '', quantity: 1 }])}>Agregar artículo</button></section>}
      {references && <section className="dialog-wide space-y-3"><h3 className="font-semibold">Activos relacionados · {assetIds.length} seleccionados</h3><label className="block text-sm">Buscar activos relacionados<input type="search" value={search} onChange={event => setSearch(event.target.value)} className={fieldClass} /></label><div className="max-h-52 space-y-2 overflow-y-auto rounded-lg border border-slate-200 p-3 dark:border-white/10">{assets.filter(item => !term || `${item.code} ${item.name} ${item.model}`.toLocaleLowerCase('es-AR').includes(term)).map(item => <label key={item.id} className="flex items-start gap-3 text-sm"><input type="checkbox" checked={assetIds.includes(item.id)} disabled={!assetIds.includes(item.id) && assetIds.length >= 50} onChange={event => setAssetIds(current => event.target.checked ? [...current, item.id] : current.filter(id => id !== item.id))} className="mt-1 size-4 accent-indigo-600" /><span>{item.code} · {item.name} · {item.model}</span></label>)}{!assets.length && !loading && <p className="text-sm text-slate-500">No hay activos disponibles.</p>}</div></section>}
    </fieldset>
    {loading && <p role="status">Cargando opciones…</p>}{catalogError && <p role="alert">{catalogError} <button type="button" disabled={busy} onClick={() => { ownAssets.reload(); inventory.reload(); categories.reload(); }}>Actualizar opciones</button></p>}{error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>}
    <div className="flex flex-wrap justify-end gap-3"><button type="button" disabled={busy} onClick={onCancel} className={buttonClass}>Cancelar creación</button><button type="submit" disabled={busy || loading || !!catalogError} className="min-h-10 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Guardando…' : 'Crear solicitud'}</button></div>
  </form>;
}
