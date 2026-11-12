import { useEffect, useState } from 'react';
import { ExternalLink, MapPinned, RefreshCw } from 'lucide-react';
import { useAuth } from '../auth/useAuth';
import { useApi } from '../hooks/useApi';
import type { Page } from '../features/users/api';
import { mapUrls, type MapLocationRecord, type MapSummary } from '../features/locations/mapData';

const panel = 'rounded-xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#11141b]';
const field = 'mt-1 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm dark:border-white/10 dark:bg-[#11141b]';
const button = 'min-h-10 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold disabled:opacity-50 dark:border-white/10';
const statusLabels: Record<string, string> = { ACTIVE: 'Activo', INACTIVE: 'Inactivo', LOST: 'Perdido' };
function UserAssets({ userId }: { userId: string }) {
  const [page, setPage] = useState(0);
  const result = useApi<Page<MapLocationRecord>>(`/map/users/${userId}/assets?page=${page}&size=10`);
  return <section aria-label="Activos del usuario" className="mt-5 border-t border-slate-200 pt-4 dark:border-white/10">
    <h3 className="font-semibold">Activos actualmente asignados</h3>
    {result.loading && <p role="status" className="mt-3 text-sm">Cargando activos…</p>}
    {result.error && <div role="alert"><p>{result.error}</p><button className={button} onClick={result.reload}>Reintentar activos</button></div>}
    {result.data && <><p className="mt-2 text-xs text-slate-500">{result.data.totalElements} activos asociados</p><ul className="mt-3 space-y-3">{result.data.items.map(item => <li key={item.id} className="text-sm"><p className="font-semibold">{item.title}</p><p className="text-slate-500">{item.subtitle}</p></li>)}</ul>{result.data.totalElements === 0 && <p className="mt-3 text-sm text-slate-500">Sin activos asignados.</p>}<div className="mt-4 flex justify-between gap-3 text-sm"><button disabled={page === 0 || result.loading} onClick={() => setPage(value => value - 1)}>Activos anteriores</button><span>{page + 1} / {Math.max(1, result.data.totalPages)}</span><button disabled={result.loading || page + 1 >= result.data.totalPages} onClick={() => setPage(value => value + 1)}>Más activos</button></div></>}
  </section>;
}
function RecordDetail({ record }: { record: MapLocationRecord }) {
  const result = useApi<MapLocationRecord>(`/map/records/${record.kind}/${record.resourceId}`);
  const [showMap, setShowMap] = useState(false);
  const data = result.data; const urls = data?.hasCoordinates ? mapUrls(data) : null;
  return <section aria-label="Ubicación seleccionada" className={panel}>
    <h2 className="font-semibold">Ubicación seleccionada</h2>
    {result.loading && <p role="status" className="mt-4">Cargando ubicación…</p>}
    {result.error && <div role="alert" className="mt-4"><p>{result.error}</p><button onClick={result.reload} className={button}>Reintentar ubicación</button></div>}
    {data && <><h3 className="mt-4 text-lg font-bold break-words">{data.title}</h3><p className="mt-1 text-sm text-slate-500">{data.subtitle}</p><p className="mt-3 text-sm break-words">{data.detail ?? 'Sin dirección registrada'}</p><p className="mt-1 text-sm">{[data.city, data.province].filter(Boolean).join(', ') || 'Sin localidad registrada'}</p><p className="mt-3 text-xs text-slate-500">{data.locationSource === 'ASSET_BASE' ? 'Ubicación base del activo' : 'Ubicación registrada del usuario'} · {statusLabels[data.status] ?? data.status}</p>
      {data.kind === 'ASSET' && <p className="mt-2 text-sm">{data.assignedUserName ? `Asignado a ${data.assignedUserName}` : 'Sin asignación activa'}</p>}
      {urls ? <><p className="mt-4 text-xs text-slate-500">Coordenadas registradas: {data.latitude}, {data.longitude}. Mostrar el mapa comparte estas coordenadas con OpenStreetMap.</p><div className="mt-3 flex flex-wrap gap-3"><button className={button} onClick={() => setShowMap(value => !value)}>{showMap ? 'Ocultar mapa' : 'Mostrar mapa'}</button><a href={urls.external} target="_blank" rel="noreferrer" className={`${button} inline-flex items-center gap-2`}>Abrir mapa externo <ExternalLink size={14} aria-hidden="true" /></a></div>{showMap && <iframe title="Mapa de la ubicación registrada" src={urls.embed} loading="lazy" referrerPolicy="no-referrer" className="mt-4 h-80 w-full rounded-lg border-0" />}</> : <p className="mt-5 rounded-lg bg-slate-50 p-4 text-sm text-slate-500 dark:bg-white/5">Sin coordenadas válidas registradas. Completá latitud y longitud al editar el usuario o registrá una ubicación base con coordenadas para el activo.</p>}
      {data.kind === 'USER' && <UserAssets key={data.resourceId} userId={data.resourceId} />}
    </>}
  </section>;
}
export default function MapLocationsPage() {
  const { user } = useAuth();
  const [query, setQuery] = useState(''); const [search, setSearch] = useState('');
  const [kind, setKind] = useState('ALL'); const [located, setLocated] = useState('ALL');
  const [page, setPage] = useState(0); const [selectedId, setSelectedId] = useState<string | null>(null);
  useEffect(() => { const timer = window.setTimeout(() => { setSearch(query.trim()); setPage(0); setSelectedId(null); }, 300); return () => window.clearTimeout(timer); }, [query]);
  const params = new URLSearchParams(); if (search) params.set('q', search); if (kind !== 'ALL') params.set('kind', kind); if (located !== 'ALL') params.set('located', located);
  const summary = useApi<MapSummary>(`/map/summary?${params}`);
  const result = useApi<Page<MapLocationRecord>>(`/map/records?${params}&page=${page}&size=20`);
  const selected = result.data?.items.find(item => item.id === selectedId) ?? result.data?.items[0];
  const pendingSearch = query.trim() !== search;
  function refresh() { summary.reload(); result.reload(); }
  function filter(set: (value: string) => void, value: string) { set(value); setPage(0); setSelectedId(null); }
  return <div className="space-y-6">
    <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><h1 className="flex items-center gap-2 text-2xl font-bold"><MapPinned size={25} aria-hidden="true" />Mapa de ubicaciones</h1><p className="mt-2 max-w-3xl text-sm text-slate-500">Ubicaciones registradas de usuarios y activos. Sin seguimiento GPS en tiempo real.</p><p className="mt-2 text-xs text-indigo-600 dark:text-indigo-300">{user?.roles.includes('MANAGER') ? 'Solo usuarios y activos de tu equipo directo.' : 'Consulta global de ubicaciones autorizada para tu rol.'} Los activos asignados usan la ubicación de su usuario; los demás, su ubicación base.</p></div><button disabled={summary.loading || result.loading} onClick={refresh} className={`${button} inline-flex items-center justify-center gap-2`}><RefreshCw size={16} aria-hidden="true" />Actualizar ubicaciones</button></header>
    <section aria-label="Filtrar ubicaciones" className={`${panel} grid gap-4 sm:grid-cols-3`}>
      <label className="text-sm">Buscar ubicaciones<input type="search" maxLength={160} value={query} onChange={event => setQuery(event.target.value)} className={field} placeholder="Nombre, código o dirección" /></label>
      <label className="text-sm">Tipo de registro<select value={kind} onChange={event => filter(setKind, event.target.value)} className={field}><option value="ALL">Usuarios y activos</option><option value="USER">Usuarios</option><option value="ASSET">Activos</option></select></label>
      <label className="text-sm">Coordenadas<select value={located} onChange={event => filter(setLocated, event.target.value)} className={field}><option value="ALL">Todos los registros</option><option value="true">Con coordenadas</option><option value="false">Sin coordenadas</option></select></label>
    </section>
    {summary.loading && <p role="status">Cargando totales…</p>}
    {summary.error && <div role="alert" className={panel}><p>{summary.error}</p><button className={button} onClick={summary.reload}>Reintentar totales</button></div>}
    {summary.data && <section aria-label="Totales del filtro" className="grid grid-cols-2 gap-3 xl:grid-cols-4">{([['Usuarios', summary.data.users], ['Activos', summary.data.assets], ['Con coordenadas', summary.data.located], ['Sin coordenadas', summary.data.unlocated]] as const).map(([label, value]) => <article key={label} className={panel}><h2 className="text-sm text-slate-500">{label}</h2><p className="mt-2 text-2xl font-bold">{value.toLocaleString('es-AR')}</p></article>)}</section>}
    <div className="grid items-start gap-5 xl:grid-cols-2"><section className={panel} aria-label="Registros de ubicación"><h2 className="font-semibold">Registros de ubicación</h2>
      {result.loading && <p role="status" className="mt-4">Cargando registros…</p>}
      {result.error && <div role="alert" className="mt-4"><p>{result.error}</p><button className={button} onClick={result.reload}>Reintentar registros</button></div>}
      {result.data && <><p className="mt-2 text-xs text-slate-500">{result.data.totalElements} registros encontrados</p>{result.data.items.length === 0 && <p className="py-8 text-sm text-slate-500">No encontramos resultados para este filtro.</p>}<div className="mt-4 max-h-[640px] space-y-2 overflow-y-auto">{result.data.items.map(item => <button key={item.id} aria-pressed={selected?.id === item.id} onClick={() => setSelectedId(item.id)} className={`w-full rounded-lg border p-4 text-left ${selected?.id === item.id ? 'border-indigo-400 bg-indigo-50 dark:bg-indigo-500/10' : 'border-slate-200 dark:border-white/10'}`}><span className="block text-xs text-slate-500">{item.kind === 'USER' ? 'Usuario' : 'Activo'} · {statusLabels[item.status] ?? item.status}</span><span className="mt-1 block font-semibold break-words">{item.title}</span><span className="mt-1 block text-xs text-slate-500">{item.subtitle}</span><span className="mt-2 block text-xs">{[item.city, item.province].filter(Boolean).join(', ') || 'Sin localidad'} · {item.hasCoordinates ? 'Con coordenadas' : 'Sin coordenadas'}</span></button>)}</div><footer className="mt-5 flex items-center justify-between gap-3 text-sm"><button disabled={pendingSearch || result.loading || page === 0} onClick={() => { setPage(value => value - 1); setSelectedId(null); }}>Anterior</button><span>Página {page + 1} de {Math.max(1, result.data.totalPages)}</span><button disabled={pendingSearch || result.loading || page + 1 >= result.data.totalPages} onClick={() => { setPage(value => value + 1); setSelectedId(null); }}>Siguiente</button></footer></>}
    </section>{selected && <RecordDetail key={selected.id} record={selected} />}</div>
    <p className="text-xs text-slate-500">Los totales corresponden al filtro completo, no solo a esta página. El mapa externo requiere conexión a internet y muestra las coordenadas guardadas, sin estimarlas por localidad.</p>
  </div>;
}
