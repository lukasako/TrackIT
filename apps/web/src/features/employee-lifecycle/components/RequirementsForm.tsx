import { useState } from 'react';
import { useCatalog } from '../../../hooks/useCatalog';
import { buttonClass, fieldClass, type Requirement } from '../api';
export type RequirementInput = { categoryId: string; quantity: number; description: string | null };
export function RequirementsForm({ requirements, busy, onSave, onCancel }: { requirements: Requirement[]; busy: boolean; onSave: (items: RequirementInput[]) => Promise<boolean>; onCancel: () => void }) {
  const catalog = useCatalog<{ id: string; name: string }>('/requests/item-categories');
  const [items, setItems] = useState<RequirementInput[]>(requirements.map(item => ({ categoryId: item.categoryId, quantity: item.quantity, description: item.description })));
  const [error, setError] = useState('');
  const categories = [...new Map([...requirements.map(item => ({ id: item.categoryId, name: item.category })), ...catalog.items].map(item => [item.id, item])).values()];
  return <form className="space-y-3" onSubmit={async event => {
    event.preventDefault(); if (busy) return;
    if (items.some(item => !item.categoryId || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 100) || new Set(items.map(item => item.categoryId)).size !== items.length) { setError('Usá categorías diferentes y cantidades entre 1 y 100.'); return; }
    if (await onSave(items.map(item => ({ ...item, description: item.description?.trim() || null })))) onCancel();
  }}>
    {catalog.loading && <p role="status">Cargando categorías…</p>}{catalog.error && <p role="alert">{catalog.error} <button type="button" onClick={catalog.reload}>Actualizar categorías</button></p>}
    <fieldset disabled={busy || catalog.loading || !!catalog.error} className="space-y-3">{items.map((item, index) => <div key={index} className="space-y-3 rounded-lg border border-slate-200 p-3 dark:border-white/10">
      <label className="block text-sm font-medium">Categoría requerida {index + 1}<select aria-label={`Categoría requerida ${index + 1}`} required value={item.categoryId} onChange={event => setItems(current => current.map((row, position) => position === index ? { ...row, categoryId: event.target.value } : row))} className={fieldClass}><option value="">Seleccioná una categoría</option>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
      <label className="block text-sm font-medium">Cantidad requerida {index + 1}<input type="number" required min={1} max={100} value={item.quantity} onChange={event => setItems(current => current.map((row, position) => position === index ? { ...row, quantity: Number(event.target.value) } : row))} className={fieldClass} /></label>
      <label className="block text-sm font-medium">Descripción requerida {index + 1}<textarea maxLength={1000} rows={2} value={item.description ?? ''} onChange={event => setItems(current => current.map((row, position) => position === index ? { ...row, description: event.target.value } : row))} className={fieldClass} /></label>
      <button type="button" onClick={() => setItems(current => current.filter((_, position) => position !== index))} className={buttonClass}>Quitar necesidad {index + 1}</button>
    </div>)}<button type="button" disabled={items.length >= 50} onClick={() => setItems(current => [...current, { categoryId: '', quantity: 1, description: null }])} className={buttonClass}>Agregar necesidad</button></fieldset>
    {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
    <div className="flex flex-wrap gap-3"><button type="submit" disabled={busy || catalog.loading || !!catalog.error} className={buttonClass}>Guardar necesidades</button><button type="button" disabled={busy} onClick={onCancel} className={buttonClass}>Cancelar necesidades</button></div>
  </form>;
}
