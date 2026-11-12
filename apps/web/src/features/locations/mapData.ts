export type MapLocationKind = 'USER' | 'ASSET';
export type MapLocationRecord = {
  id: string;
  resourceId: string;
  kind: MapLocationKind;
  title: string;
  subtitle: string | null;
  detail: string | null;
  city: string | null;
  province: string | null;
  latitude: number | null;
  longitude: number | null;
  status: string;
  subjectUserId: string | null;
  managerId: string | null;
  assignedUserName: string | null;
  assignedUserId: string | null;
  locationId: string | null;
  locationType: string | null;
  locationSource: 'USER_REGISTERED' | 'ASSET_BASE';
  hasCoordinates: boolean;
};
export type MapSummary = { total: number; users: number; assets: number; located: number; unlocated: number };
export function coordinatesValid(latitude: number | null, longitude: number | null): boolean {
  return latitude !== null && longitude !== null && Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
}
export function coordinateInputValid(latitude: string, longitude: string): boolean {
  if (!latitude.trim() && !longitude.trim()) return true;
  return !!latitude.trim() && !!longitude.trim() && coordinatesValid(Number(latitude), Number(longitude));
}
export function mapUrls(record: Pick<MapLocationRecord, 'latitude' | 'longitude'>): { embed: string; external: string } | null {
  if (!coordinatesValid(record.latitude, record.longitude)) return null;
  const latitude = record.latitude!; const longitude = record.longitude!;
  const bbox = [Math.max(-180, longitude - 0.03), Math.max(-90, latitude - 0.02), Math.min(180, longitude + 0.03), Math.min(90, latitude + 0.02)].join(',');
  return {
    embed: `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${latitude},${longitude}`,
    external: `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=14/${latitude}/${longitude}`,
  };
}
