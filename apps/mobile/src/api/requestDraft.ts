import type { PersonalRequest } from "./contracts.ts";
export type RequestedItemDraft = {
  categoryId: string;
  description: string;
  quantity: number;
  category: string;
};
export type RequestDraft = {
  type: PersonalRequest["type"];
  title: string;
  description: string;
  priority: PersonalRequest["priority"];
  assetIds: string[];
  requestedItems: RequestedItemDraft[];
};
export function validateRequestDraft(draft: RequestDraft): string | null {
  if (!draft.title.trim() || draft.title.trim().length > 160)
    return "Ingresá un título de hasta 160 caracteres.";
  if (!draft.description.trim() || draft.description.trim().length > 5000)
    return "Describí lo que necesitás en hasta 5000 caracteres.";
  if (
    draft.assetIds.length > 50 ||
    new Set(draft.assetIds).size !== draft.assetIds.length
  )
    return "Seleccioná hasta 50 equipos diferentes.";
  if (draft.type === "ASSET_CHANGE" && draft.assetIds.length === 0)
    return "Seleccioná el equipo que necesitás cambiar.";
  if (draft.type === "NEW_ASSET" && draft.requestedItems.length === 0)
    return "Agregá al menos un artículo de equipamiento.";
  if (
    draft.requestedItems.length > 50 ||
    draft.requestedItems.some(
      (item) =>
        !item.categoryId ||
        !item.description.trim() ||
        item.description.trim().length > 1000 ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > 20,
    )
  )
    return "Revisá los artículos: categoría, descripción y cantidad entre 1 y 20.";
  return null;
}
export function requestPayload(draft: RequestDraft) {
  return {
    type: draft.type,
    title: draft.title.trim(),
    description: draft.description.trim(),
    priority: draft.priority,
    assetIds: ["SUPPORT", "ASSET_CHANGE"].includes(draft.type)
      ? draft.assetIds
      : [],
    requestedItems:
      draft.type === "NEW_ASSET"
        ? draft.requestedItems.map(({ categoryId, description, quantity }) => ({
            categoryId,
            description: description.trim(),
            quantity,
          }))
        : [],
  };
}
