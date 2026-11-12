import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../api';
import { ApiError, errorMessage } from '../../api/client';
import { ASSET_CONDITION_LABELS, ASSET_STATUS_LABELS } from '../assets/types';
import { batchIdValid, issueFields, validRows, type ImportPreview, type ImportResult } from './api';
const panel = 'rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#11141b]';
const button = 'min-h-10 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold disabled:opacity-50 dark:border-white/10';
export function ImportBatchView({ id, categories, locations, onBack, onChanged }: { id: string; categories: Map<string, string>; locations: Map<string, string>; onBack: () => void; onChanged: () => void }) {
  const [preview, setPreview] = useState<ImportPreview | null>(null); const [result, setResult] = useState<ImportResult | null>(null);
  const [selection, setSelection] = useState<number[]>([]); const [page, setPage] = useState(0); const [filter, setFilter] = useState('ALL');
  const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [uncertain, setUncertain] = useState(false); const [blocked, setBlocked] = useState(false);
  const flight = useRef(false); const controller = useRef<AbortController | null>(null); const frozenSelection = useRef<number[]>([]);
  useEffect(() => {
    const abort = new AbortController(); controller.current = abort;
    void (async () => {
      if (!batchIdValid(id)) throw new Error('INVALID_BATCH');
      try { const data = await api.request<ImportPreview>(`/asset-imports/${id}`, { signal: abort.signal }); if (!abort.signal.aborted) { setPreview(data); setSelection(validRows(data)); } }
      catch (failure) { if (!(failure instanceof ApiError) || failure.code !== 'IMPORT_COMPLETED') throw failure; const data = await api.request<ImportResult>(`/asset-imports/${id}/result`, { signal: abort.signal }); if (!abort.signal.aborted) setResult(data); }
    })().catch(failure => { if (!abort.signal.aborted) setError(batchIdValid(id) ? errorMessage(failure) : 'El vínculo de importación no es válido.'); }).finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [id]);
  async function recover() {
    if (flight.current) return; flight.current = true; setBusy(true); setError('');
    try { const data = await api.request<ImportResult>(`/asset-imports/${id}/result`, { signal: controller.current?.signal }); if (!controller.current?.signal.aborted) { setResult(data); setUncertain(false); onChanged(); } }
    catch (failure) { if (!controller.current?.signal.aborted) setError(errorMessage(failure)); }
    finally { flight.current = false; if (!controller.current?.signal.aborted) setBusy(false); }
  }
  async function confirm(retry = false) {
    if (flight.current || blocked) return;
    const rows = retry ? frozenSelection.current : [...selection]; if (!rows.length) return;
    frozenSelection.current = rows; flight.current = true; setBusy(true); setError('');
    try { const data = await api.request<ImportResult>(`/asset-imports/${id}/confirm`, { method: 'POST', body: JSON.stringify({ selectedRows: rows }), signal: controller.current?.signal }); if (!controller.current?.signal.aborted) { setResult(data); setUncertain(false); onChanged(); } }
    catch (failure) {
      if (!controller.current?.signal.aborted) {
        const unknown = !(failure instanceof ApiError) || failure.status >= 500;
        setUncertain(unknown); setBlocked(failure instanceof ApiError && ['IMPORT_STALE', 'IMPORT_EXPIRED', 'IMPORT_ALREADY_CONFIRMED'].includes(failure.code));
        setError(unknown ? 'No pudimos confirmar el resultado. Consultá el resultado guardado o reintentá la misma selección; el lote impide crear duplicados.' : errorMessage(failure));
      }
    } finally { flight.current = false; if (!controller.current?.signal.aborted) setBusy(false); }
  }
  async function discard() {
    if (flight.current) return; flight.current = true; setBusy(true); setError('');
    try { await api.request(`/asset-imports/${id}`, { method: 'DELETE', signal: controller.current?.signal }); if (!controller.current?.signal.aborted) { onChanged(); onBack(); } }
    catch (failure) { if (!controller.current?.signal.aborted) setError(errorMessage(failure)); }
    finally { flight.current = false; if (!controller.current?.signal.aborted) setBusy(false); }
  }
  const rows = preview?.rows.filter(row => filter === 'ALL' || (filter === 'VALID' ? row.errors.length === 0 : row.errors.length > 0)) ?? [];
  const pages = Math.max(1, Math.ceil(rows.length / 20)); const expired = preview ? Date.now() >= new Date(preview.expiresAt).getTime() : false;
  return <section className={`${panel} space-y-5`} aria-label="Revisión de importación">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-bold">{result ? 'Resultado de la importación' : 'Revisar archivo'}</h2><button disabled={busy} onClick={onBack} className={button}>Volver a mis lotes</button></div>
    {loading && <p role="status">Cargando lote…</p>}{error && <p role="alert" className="rounded-lg border border-rose-300 p-3 text-sm">{error}</p>}
    {result ? <><p role="status">{result.importedCount} activos importados · {result.skippedCount} filas omitidas.</p><ul className="max-h-80 space-y-2 overflow-y-auto">{result.assets.map(asset => <li key={asset.rowNumber} className="text-sm">Fila {asset.rowNumber}: <Link className="font-semibold text-indigo-600 dark:text-indigo-300" to={`/activos?assetId=${asset.assetId}`}>{asset.code}</Link></li>)}</ul>{result.rejectedRows.length > 0 && <details><summary className="cursor-pointer font-semibold">Ver filas omitidas</summary><ul className="mt-3 max-h-80 space-y-3 overflow-y-auto">{result.rejectedRows.map(row => <li key={row.rowNumber} className="text-sm">Fila {row.rowNumber}: {row.errors.map(issue => `${issueFields[issue.field] ?? issue.field}: ${issue.message}`).join(' · ')}</li>)}</ul></details>}</> : preview && <>
      <p>{preview.totalRows} filas · {preview.validRows} válidas · {preview.invalidRows} con errores.</p><p className="text-sm text-slate-500">Vence: {new Date(preview.expiresAt).toLocaleString('es-AR')}. La vista previa todavía no crea activos. Las filas con errores no pueden confirmarse.</p>
      {expired && <p role="alert">La vista previa venció. Descartá el lote y volvé a cargar el archivo.</p>}
      <fieldset disabled={busy || uncertain || blocked || expired} className="space-y-4"><div className="flex flex-wrap items-end gap-3"><label className="text-sm">Mostrar filas<select className={`${button} ml-2 bg-white dark:bg-[#11141b]`} value={filter} onChange={event => { setFilter(event.target.value); setPage(0); }}><option value="ALL">Todas</option><option value="VALID">Válidas</option><option value="INVALID">Con errores</option></select></label><button type="button" className={button} onClick={() => setSelection(validRows(preview))}>Seleccionar todas las válidas</button><button type="button" className={button} onClick={() => setSelection([])}>Quitar selección</button></div>
      <div className="space-y-3">{rows.slice(page * 20, page * 20 + 20).map(row => <article key={row.rowNumber} aria-label={`Fila ${row.rowNumber}`} className="rounded-lg border border-slate-200 p-4 dark:border-white/10"><label className="flex items-center gap-3 font-semibold"><input type="checkbox" disabled={row.errors.length > 0 || !row.data} checked={selection.includes(row.rowNumber)} onChange={event => setSelection(current => event.target.checked ? [...current, row.rowNumber] : current.filter(number => number !== row.rowNumber))} />Seleccionar fila {row.rowNumber}</label><dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-3">{Object.entries(row.values).map(([field, value]) => <div key={field}><dt className="text-xs text-slate-500">{issueFields[field] ?? field}</dt><dd className="break-words">{value || 'Sin valor en archivo'}</dd></div>)}</dl>{row.data && <p className="mt-3 text-xs text-slate-500">Se guardará: {ASSET_CONDITION_LABELS[row.data.condition]} · {ASSET_STATUS_LABELS[row.data.status]} · {categories.get(row.data.categoryId) ?? row.data.categoryId} · {locations.get(row.data.locationId) ?? row.data.locationId}</p>}{row.errors.length > 0 && <ul className="mt-3 space-y-1 text-sm text-rose-600 dark:text-rose-300">{row.errors.map((issue, index) => <li key={index}>{issueFields[issue.field] ?? issue.field}: {issue.message}</li>)}</ul>}</article>)}</div>
      <div className="flex items-center justify-between gap-3 text-sm"><button disabled={page === 0} onClick={() => setPage(value => value - 1)}>Filas anteriores</button><span>Página {page + 1} de {pages}</span><button disabled={page + 1 >= pages} onClick={() => setPage(value => value + 1)}>Más filas</button></div></fieldset>
      <p className="font-semibold">{selection.length} filas seleccionadas · {preview.totalRows - selection.length} se omitirán.</p>
      <div className="flex flex-wrap gap-3">{!uncertain && <button disabled={busy || blocked || expired || selection.length === 0} className={`${button} bg-indigo-600 text-white`} onClick={() => void confirm()}>Confirmar importación</button>}{uncertain && <button disabled={busy} className={button} onClick={() => void confirm(true)}>Reintentar la misma selección</button>}<button disabled={busy} className={button} onClick={() => void recover()}>Consultar resultado guardado</button><button disabled={busy || uncertain} className={button} onClick={() => void discard()}>Descartar lote</button></div>
    </>}
    {!preview && !result && !loading && batchIdValid(id) && <button disabled={busy} onClick={() => void recover()} className={button}>Consultar resultado guardado</button>}
    {busy && <p role="status">Procesando operación…</p>}
  </section>;
}
