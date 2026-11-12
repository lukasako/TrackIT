export const documentTypes = { INVOICE: 'Factura', PHOTO: 'Fotografía', WARRANTY: 'Garantía', OTHER: 'Otro' } as const;
export type DocumentType = keyof typeof documentTypes;
export type AssetReference = { id: string; assetId: string; name: string; url: string; type: DocumentType; comments: string | null; recordedByUserId: string; createdAt: string };
export type ReferenceFields = { name: string; url: string; type: DocumentType; comments: string };
export const emptyReference: ReferenceFields = { name: '', url: '', type: 'OTHER', comments: '' };
export function safeReferenceUrl(value: string): string | null {
  const text = value.trim();
  if (!/^https:\/\//i.test(text) || /[\u0000-\u0020\u007f\\]/u.test(text) || text.length > 2048) return null;
  try {
    const url = new URL(text);
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password && url.port !== '0' ? text : null;
  } catch { return null; }
}
export function referenceInput(fields: ReferenceFields) {
  return { name: fields.name.trim(), url: fields.url.trim(), type: fields.type, comments: fields.comments.trim() || null };
}
