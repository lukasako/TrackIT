import type { Asset, AssetFormValues } from './types.ts';
export type Category = { id: string; name: string; description: string | null; active: boolean; minimumStock: number; createdAt: string; updatedAt: string };
export type ApiAsset = Omit<Asset, 'serialNumber' | 'ram' | 'storage' | 'notes'> & { closedAssignment?: { userId: string; userName: string } | null; categoryId: string; locationId: string; renewalDate: string | null; serialNumber: string | null; ram: string | null; storage: string | null; notes: string | null };
export type EditorValues = AssetFormValues & { categoryId: string; locationId: string; renewalDate: string; locationMode: 'existing' | 'new'; country: string; province: string; city: string; address: string; postalCode: string; latitude: string; longitude: string; locationType: 'OFFICE' | 'WAREHOUSE' | 'HOME' };
export type LocationOption = { id: string; name: string; status: string; city: string; address: string };
export type HistoryEvent = { id: string; actorId: string; action: string; result: string; description: string | null; oldValue: string | null; newValue: string | null; createdAt: string };
export function assetRecord(value: ApiAsset): Asset { return { ...value, serialNumber: value.serialNumber ?? '', ram: value.ram ?? '', storage: value.storage ?? '', notes: value.notes ?? '' }; }
export function assetInput(values: EditorValues) {
  const optional = (value: string) => value.trim() || null;
  return {
    name: values.name.trim(), model: values.model.trim(), categoryId: values.categoryId,
    serialNumber: optional(values.serialNumber), ram: optional(values.ram), storage: optional(values.storage), notes: optional(values.notes),
    status: values.status, condition: values.condition, renewalDate: values.renewalDate || null,
    locationId: values.locationMode === 'existing' ? values.locationId : null,
    location: values.locationMode === 'new' ? { name: values.location.trim(), type: values.locationType, country: values.country.trim(), province: values.province.trim(), city: values.city.trim(), address: values.address.trim(), postalCode: optional(values.postalCode), latitude: values.latitude.trim() ? Number(values.latitude) : null, longitude: values.longitude.trim() ? Number(values.longitude) : null } : null,
  };
}
