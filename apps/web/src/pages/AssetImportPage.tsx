import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Download, Upload } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../api';
import { ApiError, errorMessage } from '../api/client';
import { useAuth } from '../auth/useAuth';
import { useApi } from '../hooks/useApi';
import { useCatalog } from '../hooks/useCatalog';
import type { Page } from '../features/users/api';
import type { Category } from '../features/assets/api';
import type { ShipmentLocation } from '../features/shipments/api';
import { ImportBatchView } from '../features/imports/ImportBatchView';
import { fileIssue, type ImportBatch, type ImportPreview } from '../features/imports/api';
const panel = 'rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#11141b]';
const button = 'min-h-10 rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold disabled:opacity-50 dark:border-white/10';
const field = 'mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-[#11141b]';
export default function AssetImportPage() {
  const { user } = useAuth(); const [params, setParams] = useSearchParams(); const batchId = params.get('batch');
  const categories = useCatalog<Category>('/asset-categories?active=true'); const locations = useCatalog<ShipmentLocation>('/shipments/sites');
  const [page, setPage] = useState(0); const history = useApi<Page<ImportBatch>>(`/asset-imports?page=${page}&size=10`);
  const [categoryId, setCategoryId] = useState(''); const [locationId, setLocationId] = useState(''); const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const request = useRef<AbortController | null>(null); const fileInput = useRef<HTMLInputElement | null>(null);
  useEffect(() => () => { request.current?.abort(); }, []);
  const sites = locations.items.filter(item => ['OFFICE', 'WAREHOUSE'].includes(item.type));
  async function template() {
    if (request.current) return; const controller = new AbortController(); request.current = controller; setBusy(true); setError('');
    try { const blob = await api.downloadWorkbook('/asset-imports/template', { signal: controller.signal }); if (controller.signal.aborted) return; const url = URL.createObjectURL(blob); try { const link = document.createElement('a'); link.href = url; link.download = 'track-it-importacion-activos.xlsx'; document.body.appendChild(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); } catch (failure) { URL.revokeObjectURL(url); throw failure; } }
    catch (failure) { if (!controller.signal.aborted) setError(errorMessage(failure)); }
    finally { request.current = null; if (!controller.signal.aborted) setBusy(false); }
  }
  async function preview(event: FormEvent) {
    event.preventDefault(); if (request.current) return; const issue = fileIssue(file); if (issue) { setError(issue); return; }
    const controller = new AbortController(); request.current = controller; setBusy(true); setError('');
    try {
      const form = new FormData(); form.append('file', file!); if (categoryId) form.append('categoryId', categoryId); if (locationId) form.append('locationId', locationId);
      const data = await api.request<ImportPreview>('/asset-imports/preview', { method: 'POST', body: form, signal: controller.signal });
      if (!controller.signal.aborted) { history.reload(); setFile(null); if (fileInput.current) fileInput.current.value = ''; setParams({ batch: data.id }); }
    } catch (failure) { if (!controller.signal.aborted) { setError(!(failure instanceof ApiError) || failure.status >= 500 ? 'No pudimos confirmar la vista previa. Actualizá mis lotes para recuperar la carga antes de subirla otra vez. Todavía no se crean activos.' : errorMessage(failure)); history.reload(); } }
    finally { request.current = null; if (!controller.signal.aborted) setBusy(false); }
  }
  async function discard(id: string) {
    if (request.current) return; const controller = new AbortController(); request.current = controller; setBusy(true); setError('');
    try { await api.request(`/asset-imports/${id}`, { method: 'DELETE', signal: controller.signal }); if (!controller.signal.aborted) history.reload(); }
    catch (failure) { if (!controller.signal.aborted) { setError(errorMessage(failure)); history.reload(); } }
    finally { request.current = null; if (!controller.signal.aborted) setBusy(false); }
  }
  return <div className="space-y-6">
    <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><h1 className="flex items-center gap-2 text-2xl font-bold"><Upload size={25} aria-hidden="true" />Importar activos desde Excel</h1><p className="mt-2 text-sm text-slate-500">Una fila por equipo. Revisá los datos y confirmá las filas que querés registrar.</p><Link className="mt-3 inline-block text-sm font-semibold text-indigo-600 dark:text-indigo-300" to="/activos">Volver al inventario</Link></div><button disabled={busy} className={`${button} inline-flex items-center justify-center gap-2`} onClick={() => void template()}><Download size={16} aria-hidden="true" />Descargar plantilla Excel</button></header>
    {error && <p role="alert" className="rounded-lg border border-rose-300 p-4 text-sm">{error}</p>}
    {(categories.error || locations.error) && <div role="alert" className={panel}><p>{categories.error || locations.error}</p><button className={`${button} mt-3`} onClick={() => { categories.reload(); locations.reload(); }}>Reintentar categorías y sedes</button></div>}
    {batchId ? <ImportBatchView key={`${user!.id}:${batchId}`} id={batchId} categories={new Map(categories.items.map(item => [item.id, item.name]))} locations={new Map(sites.map(item => [item.id, `${item.name} · ${item.city} · ${item.address}`]))} onBack={() => { setParams({}); setError(''); history.reload(); }} onChanged={history.reload} /> : <>
      <section className={`${panel} space-y-4`}><h2 className="font-semibold">Preparar archivo</h2><p className="text-sm text-slate-500">Obligatorios por fila: nombre, modelo y condición física (NEW, GOOD, FAIR o POOR). Categoría y sede pueden elegirse para el archivo o completarse por fila; el valor de la celda tiene prioridad. La sede debe ser una oficina o depósito activo.</p><p className="text-sm text-slate-500">Opcionales: serie como texto, RAM, almacenamiento, estado y comentarios. El estado por defecto es ACTIVE y el código se genera al importar. Hasta 1.000 activos y 5 MiB, formato .xlsx, sin fórmulas, macros ni vínculos externos.</p>
      <form onSubmit={event => void preview(event)}><fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2"><label className="text-sm">Categoría para el archivo<select disabled={categories.loading || !!categories.error} value={categoryId} onChange={event => setCategoryId(event.target.value)} className={field}><option value="">Usar categoría de cada fila</option>{categories.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label className="text-sm">Sede para el archivo<select disabled={locations.loading || !!locations.error} value={locationId} onChange={event => setLocationId(event.target.value)} className={field}><option value="">Usar sede de cada fila</option>{sites.map(item => <option key={item.id} value={item.id}>{item.name} · {item.city} · {item.address}</option>)}</select></label><label className="text-sm sm:col-span-2">Archivo Excel<input ref={fileInput} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={event => { setFile(event.target.files?.[0] ?? null); setError(''); }} className={field} /></label><button className={`${button} bg-indigo-600 text-white sm:col-span-2`} type="submit">Revisar archivo</button></fieldset></form>{busy && <p role="status">Procesando archivo…</p>}</section>
      <section className={`${panel} space-y-4`} aria-label="Mis lotes de importación"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">Mis lotes de importación</h2><button disabled={busy || history.loading} className={button} onClick={history.reload}>Actualizar mis lotes</button></div><p className="text-sm text-slate-500">Solo se muestran tus cargas. Las revisiones vencen a las 24 horas; los lotes confirmados permiten consultar su resultado sin volver a importar.</p>
        {history.loading && <p role="status">Cargando lotes…</p>}{history.error && <div role="alert"><p>{history.error}</p><button className={button} onClick={history.reload}>Reintentar mis lotes</button></div>}{history.data && <><p className="text-xs text-slate-500">{history.data.totalElements} lotes encontrados</p>{history.data.items.length === 0 && <p className="text-sm text-slate-500">Todavía no tenés lotes de importación.</p>}<div className="space-y-3">{history.data.items.map(batch => <article key={batch.id} className="rounded-lg border border-slate-200 p-4 dark:border-white/10"><p className="font-semibold">{batch.status === 'COMPLETED' ? 'Importación completada' : new Date(batch.expiresAt).getTime() <= Date.now() ? 'Revisión vencida' : 'Pendiente de revisión'}</p><p className="mt-2 text-sm text-slate-500">{new Date(batch.createdAt).toLocaleString('es-AR')} · {batch.totalRows} filas · {batch.importedCount === null ? `${batch.validRows} válidas` : `${batch.importedCount} importadas`}</p><div className="mt-3 flex flex-wrap gap-3"><button disabled={busy} className={button} onClick={() => { setParams({ batch: batch.id }); setError(''); }}>{batch.status === 'COMPLETED' ? 'Ver resultado' : 'Revisar lote'}</button>{batch.status === 'PREVIEW' && <button disabled={busy} className={button} onClick={() => void discard(batch.id)}>Descartar lote</button>}</div></article>)}</div><footer className="flex items-center justify-between gap-3 text-sm"><button disabled={busy || history.loading || page === 0} onClick={() => setPage(value => value - 1)}>Lotes anteriores</button><span>Página {page + 1} de {Math.max(1, history.data.totalPages)}</span><button disabled={busy || history.loading || page + 1 >= history.data.totalPages} onClick={() => setPage(value => value + 1)}>Más lotes</button></footer></>}
      </section>
    </>}
  </div>;
}
