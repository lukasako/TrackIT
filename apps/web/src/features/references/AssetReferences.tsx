import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ExternalLink, Link2 } from 'lucide-react';
import { api } from '../../api';
import { ApiError, errorMessage } from '../../api/client';
import { useApi } from '../../hooks/useApi';
import type { ApiUser, Page } from '../users/api';
import { documentTypes, emptyReference, referenceInput, safeReferenceUrl, type AssetReference, type DocumentType, type ReferenceFields } from './api';
const button = 'min-h-10 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold disabled:opacity-50 dark:border-white/10';
const field = 'mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-[#11141b]';
function Actor({ id }: { id: string }) {
  const result = useApi<ApiUser>(`/users/${id}`);
  return <span>{result.data?.fullName ?? (result.loading ? 'Consultando usuario…' : 'Usuario no disponible')}</span>;
}
export function AssetReferences({ assetId, onBusy, onChanged }: { assetId: string; onBusy: (value: boolean) => void; onChanged: () => void }) {
  const [page, setPage] = useState(0); const result = useApi<Page<AssetReference>>(`/assets/${assetId}/references?page=${page}&size=10`);
  const [editor, setEditor] = useState<{ id: string | null; fields: ReferenceFields } | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [uncertain, setUncertain] = useState(false);
  const flight = useRef(false); const controller = useRef<AbortController | null>(null);
  useEffect(() => () => { controller.current?.abort(); }, []);
  async function edit(id: string) {
    if (flight.current) return; const abort = new AbortController(); controller.current = abort; flight.current = true; setBusy(true); onBusy(true); setError(''); setNotice('');
    try { const data = await api.request<AssetReference>(`/assets/${assetId}/references/${id}`, { signal: abort.signal }); if (!abort.signal.aborted) { setEditor({ id: data.id, fields: { name: data.name, url: data.url, type: data.type, comments: data.comments ?? '' } }); setUncertain(false); } }
    catch (failure) { if (!abort.signal.aborted) setError(errorMessage(failure)); }
    finally { flight.current = false; if (!abort.signal.aborted) { setBusy(false); onBusy(false); } }
  }
  async function save(event: FormEvent) {
    event.preventDefault(); if (flight.current || !editor || uncertain) return;
    const input = referenceInput(editor.fields);
    if (!input.name || !safeReferenceUrl(input.url)) { setError('Ingresá un nombre y una URL HTTPS válida sin usuario ni contraseña.'); return; }
    const abort = new AbortController(); controller.current = abort; flight.current = true; setBusy(true); onBusy(true); setError(''); setNotice('');
    try {
      await api.request<AssetReference>(`/assets/${assetId}/references${editor.id ? `/${editor.id}` : ''}`, { method: editor.id ? 'PUT' : 'POST', body: JSON.stringify(input), signal: abort.signal });
      if (!abort.signal.aborted) { if (!editor.id) setPage(Math.floor((result.data?.totalElements ?? 0) / 10)); setEditor(null); result.reload(); onChanged(); setNotice('Referencia guardada.'); }
    } catch (failure) { if (!abort.signal.aborted) { const unknown = !(failure instanceof ApiError) || failure.status >= 500; setUncertain(unknown); setError(unknown ? 'No pudimos confirmar el guardado. Actualizá las referencias y revisá el registro antes de volver a editar o agregarlo.' : errorMessage(failure)); } }
    finally { flight.current = false; if (!abort.signal.aborted) { setBusy(false); onBusy(false); } }
  }
  function update<K extends keyof ReferenceFields>(key: K, value: ReferenceFields[K]) { setEditor(current => current ? { ...current, fields: { ...current.fields, [key]: value } } : current); }
  function refresh() { setEditor(null); setUncertain(false); setError(''); setNotice(''); result.reload(); onChanged(); }
  return <section aria-label="Referencias y comentarios del activo" className="space-y-4 border-t border-slate-200 pt-5 dark:border-white/10">
    <h3 className="flex items-center gap-2 font-semibold"><Link2 size={17} aria-hidden="true" />Referencias y comentarios</h3><p className="text-sm text-slate-500">Facturas, garantías, fotografías u otros documentos mediante un enlace HTTPS. El comentario pertenece a esa referencia.</p>
    <div className="flex flex-wrap gap-3"><button disabled={busy} className={button} onClick={refresh}>Actualizar referencias</button><button disabled={busy || uncertain || !!editor || result.loading || !result.data} className={button} onClick={() => { setEditor({ id: null, fields: { ...emptyReference } }); setError(''); setNotice(''); }}>Agregar referencia</button></div>
    {error && <p role="alert" className="rounded-lg border border-rose-300 p-3 text-sm">{error}</p>}{notice && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{notice}</p>}
    {editor && <form onSubmit={event => void save(event)} aria-label={editor.id ? 'Editar referencia' : 'Nueva referencia'} className="rounded-lg border border-indigo-200 p-4 dark:border-indigo-400/20"><fieldset disabled={busy || uncertain} className="space-y-4"><h4 className="font-semibold">{editor.id ? 'Editar referencia' : 'Nueva referencia'}</h4>
      <label className="block text-sm">Nombre de referencia<input required maxLength={255} value={editor.fields.name} onChange={event => update('name', event.target.value)} className={field} /></label>
      <label className="block text-sm">Enlace HTTPS<input required type="url" maxLength={2048} value={editor.fields.url} onChange={event => update('url', event.target.value)} className={field} placeholder="https://…" /></label>
      <label className="block text-sm">Tipo de documento<select value={editor.fields.type} onChange={event => update('type', event.target.value as DocumentType)} className={field}>{Object.entries(documentTypes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="block text-sm">Comentario de referencia<textarea maxLength={1000} rows={3} value={editor.fields.comments} onChange={event => update('comments', event.target.value)} className={field} /></label>
      <div className="flex flex-wrap gap-3"><button type="submit" className={`${button} bg-indigo-600 text-white`}>Guardar referencia</button><button type="button" className={button} onClick={() => setEditor(null)}>Cancelar edición de referencia</button></div>
    </fieldset></form>}
    {busy && <p role="status">Procesando referencia…</p>}{result.loading && <p role="status">Cargando referencias…</p>}{result.error && <div role="alert"><p>{result.error}</p><button disabled={busy} onClick={refresh} className={`${button} mt-3`}>Reintentar referencias</button></div>}
    {result.data && <><p className="text-xs text-slate-500">{result.data.totalElements} referencias registradas</p>{result.data.items.length === 0 && <p className="text-sm text-slate-500">No hay referencias registradas para este activo.</p>}{result.data.items.map(item => { const href = safeReferenceUrl(item.url); return <article key={item.id} aria-label={item.name} className="space-y-3 rounded-lg border border-slate-200 p-4 dark:border-white/10"><h4 className="break-words font-semibold">{item.name}</h4><p className="text-xs text-slate-500">{documentTypes[item.type] ?? item.type} · <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('es-AR')}</time></p><p className="text-xs text-slate-500">Registrada por <Actor id={item.recordedByUserId} /></p><p className="break-all text-sm text-slate-500">{item.url}</p>{href ? <a href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-indigo-600 dark:text-indigo-300">Abrir documento externo <ExternalLink size={14} aria-hidden="true" /></a> : <p className="text-sm text-amber-700 dark:text-amber-300">El enlace no tiene un formato seguro para abrirlo.</p>}<p className="whitespace-pre-wrap break-words text-sm">{item.comments || 'Sin comentario'}</p><button disabled={busy || uncertain || !!editor} className={button} onClick={() => void edit(item.id)}>Editar referencia</button></article>; })}<footer className="flex items-center justify-between gap-3 text-sm"><button disabled={busy || !!editor || result.loading || page === 0} onClick={() => { setPage(value => value - 1); setError(''); setNotice(''); }}>Referencias anteriores</button><span>Página {page + 1} de {Math.max(1, result.data.totalPages)}</span><button disabled={busy || !!editor || result.loading || page + 1 >= result.data.totalPages} onClick={() => { setPage(value => value + 1); setError(''); setNotice(''); }}>Más referencias</button></footer></>}
    <p className="text-xs text-slate-500">El enlace se abre en un servicio externo, que puede solicitar acceso. Track IT no verifica su disponibilidad. Los cambios quedan registrados en el historial del activo.</p>
  </section>;
}
