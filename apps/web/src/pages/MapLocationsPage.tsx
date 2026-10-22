import { useMemo, useState } from "react";
import { Building2, ExternalLink, Laptop, MapPin, MapPinned, Search, Users, type LucideIcon } from "lucide-react";

import { useAuth } from "../auth/useAuth";
import type { Role } from "../auth/roles";
import { loadMapLocationRecords, type MapLocationRecord } from "../features/locations/mapData";

const FULL_ACCESS_ROLES: Role[] = ["ADMIN", "IT_SUPPORT", "HR"];
type LocationFilter = "ALL" | "USERS" | "ASSETS" | "UNLOCATED";

function hasAnyRole(roles: Role[], allowedRoles: Role[]): boolean {
  return roles.some((role) => allowedRoles.includes(role));
}

function hasCoordinates(record: MapLocationRecord): boolean {
  return record.latitude !== null && record.longitude !== null;
}

function mapUrl(record: MapLocationRecord): string {
  const latitude = record.latitude as number;
  const longitude = record.longitude as number;
  const bbox = `${longitude - 0.06},${latitude - 0.04},${longitude + 0.06},${latitude + 0.04}`;
  return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${latitude},${longitude}`;
}

function fullMapUrl(record: MapLocationRecord): string {
  return `https://www.openstreetmap.org/?mlat=${record.latitude}&mlon=${record.longitude}#map=14/${record.latitude}/${record.longitude}`;
}

function MetricCard({ label, value, icon: Icon, detail }: { label: string; value: number; icon: LucideIcon; detail: string }) {
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#11141b]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400">{label}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-slate-950 dark:text-white">{value}</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{detail}</p>
        </div>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
          <Icon size={19} aria-hidden="true" />
        </span>
      </div>
    </article>
  );
}

function StatusPill({ status }: { status: string }) {
  const active = status === "Activo";
  const lost = status === "Perdido";
  const className = active
    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300"
    : lost
      ? "bg-rose-50 text-rose-700 dark:bg-rose-400/10 dark:text-rose-300"
      : "bg-slate-100 text-slate-600 dark:bg-white/[0.07] dark:text-slate-400";
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${className}`}>{status}</span>;
}

export default function MapLocationsPage() {
  const { user } = useAuth();
  const [records] = useState<MapLocationRecord[]>(() => loadMapLocationRecords());
  const [filter, setFilter] = useState<LocationFilter>("ALL");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const roles = user?.roles ?? [];
  const hasFullAccess = hasAnyRole(roles, FULL_ACCESS_ROLES);
  const isManager = roles.includes("MANAGER");

  const scopedRecords = useMemo(() => {
    if (hasFullAccess) return records;
    if (!isManager || !user) return [];
    const directReportIds = new Set(
      records
        .filter((record) => record.kind === "USER" && record.managerId === user.id)
        .map((record) => record.subjectUserId),
    );
    return records.filter((record) => {
      if (record.kind === "USER") return record.managerId === user.id;
      return record.assignedUserId !== null && directReportIds.has(record.assignedUserId);
    });
  }, [records, hasFullAccess, isManager, user]);

  const filteredRecords = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("es-AR");
    return scopedRecords.filter((record) => {
      if (filter === "UNLOCATED" && hasCoordinates(record)) return false;
      if (filter !== "UNLOCATED" && !hasCoordinates(record)) return false;
      if (filter === "USERS" && record.kind !== "USER") return false;
      if (filter === "ASSETS" && record.kind !== "ASSET") return false;
      const searchable = [record.title, record.subtitle, record.detail, record.city, record.province, record.status, record.assignedUserName ?? ""];
      return !normalizedQuery || searchable.some((value) => value.toLocaleLowerCase("es-AR").includes(normalizedQuery));
    });
  }, [scopedRecords, filter, query]);

  const mappedRecords = scopedRecords.filter(hasCoordinates);
  const userCount = scopedRecords.filter((record) => record.kind === "USER").length;
  const assetCount = scopedRecords.filter((record) => record.kind === "ASSET").length;
  const unlocatedCount = scopedRecords.filter((record) => !hasCoordinates(record)).length;
  const selectedRecord = filteredRecords.find((record) => record.id === selectedId) ?? filteredRecords[0] ?? null;
  const filterOptions: { value: LocationFilter; label: string; count: number }[] = [
    { value: "ALL", label: "En el mapa", count: mappedRecords.length },
    { value: "USERS", label: "Usuarios", count: scopedRecords.filter((record) => record.kind === "USER" && hasCoordinates(record)).length },
    { value: "ASSETS", label: "Activos", count: scopedRecords.filter((record) => record.kind === "ASSET" && hasCoordinates(record)).length },
    { value: "UNLOCATED", label: "Sin geolocalizar", count: unlocatedCount },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-indigo-700 dark:text-indigo-300">
            <MapPinned size={17} aria-hidden="true" />
            <span>Inventario geográfico</span>
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 dark:text-white sm:text-3xl">Mapa de ubicaciones</h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-600 dark:text-slate-400">
            Explorá las ubicaciones registradas de usuarios y activos, con el alcance correspondiente a tu perfil.
          </p>
        </div>
        <span className="inline-flex w-fit items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300">
          <MapPin size={15} aria-hidden="true" />
          Ubicación aproximada por localidad
        </span>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard label="Registros ubicados" value={mappedRecords.length} icon={MapPin} detail="Con localidad reconocida" />
        <MetricCard label="Usuarios" value={userCount} icon={Users} detail="Dentro de tu alcance" />
        <MetricCard label="Activos" value={assetCount} icon={Laptop} detail="Asignados o en inventario" />
        <MetricCard label="Sin geolocalizar" value={unlocatedCount} icon={Building2} detail="Requieren una localidad reconocible" />
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#11141b]">
        <div className="flex flex-col gap-4 border-b border-slate-200 p-4 dark:border-white/10 sm:p-5 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar ubicaciones">
            {filterOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setFilter(option.value)}
                aria-pressed={filter === option.value}
                className={[
                  "inline-flex min-h-9 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
                  filter === option.value
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/[0.06] dark:text-slate-300 dark:hover:bg-white/10",
                ].join(" ")}
              >
                {option.label}
                <span className={filter === option.value ? "rounded-md bg-white/20 px-1.5 py-0.5 text-xs" : "rounded-md bg-white/70 px-1.5 py-0.5 text-xs dark:bg-white/10"}>{option.count}</span>
              </button>
            ))}
          </div>
          <label className="relative block w-full xl:max-w-sm">
            <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar por nombre, localidad o activo..."
              aria-label="Buscar ubicaciones"
              className="min-h-10 w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15 dark:border-white/10 dark:bg-[#0b0d12] dark:text-slate-200 dark:focus:border-indigo-400"
            />
          </label>
        </div>

        <div className="grid xl:grid-cols-[minmax(0,1.55fr)_minmax(330px,1fr)]">
          <div className="min-h-[420px] border-b border-slate-200 p-3 dark:border-white/10 sm:p-4 xl:border-b-0 xl:border-r">
            {selectedRecord && hasCoordinates(selectedRecord) ? (
              <div className="flex h-full min-h-[400px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-slate-50 dark:border-white/10 dark:bg-[#0b0d12]">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 dark:border-white/10 dark:bg-[#11141b]">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">Ubicación seleccionada</p>
                    <p className="mt-1 truncate text-sm font-semibold text-slate-950 dark:text-white">{selectedRecord.title}</p>
                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{[selectedRecord.city, selectedRecord.province].filter(Boolean).join(", ")}</p>
                  </div>
                  <a
                    href={fullMapUrl(selectedRecord)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
                  >
                    Abrir mapa <ExternalLink size={13} aria-hidden="true" />
                  </a>
                </div>
                <iframe
                  key={selectedRecord.id}
                  title={`Mapa de ubicación de ${selectedRecord.title}`}
                  src={mapUrl(selectedRecord)}
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  className="min-h-[350px] w-full flex-1 border-0"
                />
                <div className="border-t border-slate-200 bg-white px-4 py-3 text-xs leading-relaxed text-slate-500 dark:border-white/10 dark:bg-[#11141b] dark:text-slate-400">
                  El marcador representa el centro aproximado de la localidad registrada, no la dirección exacta ni una ubicación en tiempo real.
                </div>
              </div>
            ) : (
              <div className="flex h-full min-h-[400px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 text-center dark:border-white/15 dark:bg-[#0b0d12]">
                <span className="flex size-14 items-center justify-center rounded-2xl bg-slate-200 text-slate-500 dark:bg-white/[0.07] dark:text-slate-300">
                  <MapPinned size={26} aria-hidden="true" />
                </span>
                <h2 className="mt-4 text-base font-semibold text-slate-900 dark:text-white">
                  {selectedRecord ? "Ubicación no disponible en el mapa" : "No hay ubicaciones para mostrar"}
                </h2>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                  {selectedRecord
                    ? "La localidad de este registro no está reconocida por la vista geográfica. Completá o normalizá la ciudad para poder ubicarla."
                    : "Probá con otro filtro o búsqueda. Las ubicaciones disponibles aparecerán acá al seleccionar un registro."}
                </p>
              </div>
            )}
          </div>

          <div className="min-w-0">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-white/10 sm:px-5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Registros de ubicación</h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Seleccioná uno para centrar el mapa.</p>
              </div>
              <span className="text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">{filteredRecords.length} resultados</span>
            </div>
            {filteredRecords.length > 0 ? (
              <div className="max-h-[560px] divide-y divide-slate-100 overflow-y-auto dark:divide-white/[0.06]">
                {filteredRecords.map((record) => {
                  const selected = selectedRecord?.id === record.id;
                  const RecordIcon = record.kind === "USER" ? Users : Laptop;
                  return (
                    <button
                      key={record.id}
                      type="button"
                      onClick={() => setSelectedId(record.id)}
                      aria-pressed={selected}
                      className={[
                        "flex w-full items-start gap-3 px-4 py-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-500 sm:px-5",
                        selected ? "bg-indigo-50/80 dark:bg-indigo-500/10" : "hover:bg-slate-50 dark:hover:bg-white/[0.03]",
                      ].join(" ")}
                    >
                      <span className={[
                        "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg",
                        record.kind === "USER"
                          ? "bg-violet-50 text-violet-700 dark:bg-violet-400/10 dark:text-violet-300"
                          : "bg-blue-50 text-blue-700 dark:bg-blue-400/10 dark:text-blue-300",
                      ].join(" ")}>
                        <RecordIcon size={17} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{record.title}</span>
                          <StatusPill status={record.status} />
                        </span>
                        <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">{record.subtitle}</span>
                        <span className="mt-2 block text-xs leading-relaxed text-slate-600 dark:text-slate-300">{record.detail}</span>
                        <span className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          <MapPin size={12} aria-hidden="true" />
                          {hasCoordinates(record) ? [record.city, record.province].filter(Boolean).join(", ") : "Sin geolocalizar"}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="px-5 py-12 text-center">
                <Search size={24} className="mx-auto text-slate-300 dark:text-slate-600" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">No encontramos resultados</p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Cambiá el filtro o probá otra búsqueda.</p>
              </div>
            )}
          </div>
        </div>
      </section>

      <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        Las coordenadas se estiman a nivel de localidad para este prototipo. Los registros que no coincidan con una localidad conocida permanecen visibles en “Sin geolocalizar”. El mapa utiliza OpenStreetMap y requiere conexión a internet.
      </p>
    </div>
  );
}
