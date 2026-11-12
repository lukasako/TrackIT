import type { AssetCondition, AssetStatus } from '../assets/types.ts';
export type ImportIssue = { field: string; code: string; message: string };
export type ImportRow = { rowNumber: number; values: Record<string, string>; data: { name: string; model: string; condition: AssetCondition; status: AssetStatus; categoryId: string; locationId: string; serialNumber: string | null; ram: string | null; storage: string | null; notes: string | null } | null; errors: ImportIssue[] };
export type ImportPreview = { id: string; status: 'PREVIEW'; createdAt: string; expiresAt: string; totalRows: number; validRows: number; invalidRows: number; rows: ImportRow[] };
export type ImportResult = { id: string; importedCount: number; skippedCount: number; assets: { rowNumber: number; assetId: string; code: string }[]; rejectedRows: { rowNumber: number; errors: ImportIssue[] }[] };
export type ImportBatch = { id: string; status: 'PREVIEW' | 'COMPLETED'; createdAt: string; expiresAt: string; totalRows: number; validRows: number; importedCount: number | null };
export const issueFields: Record<string, string> = { nombre: 'Nombre', modelo: 'Modelo', condicion: 'Condición', categoria: 'Categoría', sede: 'Sede', serie: 'Serie', ram: 'RAM', almacenamiento: 'Almacenamiento', estado: 'Estado', comentarios: 'Comentarios', fila: 'Fila' };
export const batchIdValid = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export function fileIssue(file: Pick<File, 'name' | 'size'> | null): string {
  if (!file) return 'Seleccioná un archivo Excel.';
  if (!file.name.toLowerCase().endsWith('.xlsx')) return 'Usá un archivo .xlsx.';
  if (file.size === 0) return 'El archivo está vacío.';
  if (file.size > 5 * 1024 * 1024) return 'El archivo no puede superar 5 MiB.';
  return '';
}
export const validRows = (preview: ImportPreview) => preview.rows.filter(row => row.data !== null && row.errors.length === 0).map(row => row.rowNumber);
