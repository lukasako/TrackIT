import { ASSET_CATEGORIES, type AssetCategory } from "./types";
import { ASSETS_STORAGE_KEY, INITIAL_DEMO_ASSETS } from "./mockAssets";

export type AssetCategoryRecord = {
  id: string;
  name: string;
  description: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export const ASSET_CATEGORIES_STORAGE_KEY = "track-it-asset-categories-demo-v1";

const DEFAULT_DESCRIPTIONS: Record<string, string> = {
  Notebook: "Computadoras portátiles corporativas.",
  Monitor: "Monitores y pantallas de uso corporativo.",
  Periférico: "Teclados, mouse, auriculares y accesorios.",
  Celular: "Teléfonos móviles corporativos.",
  Almacenamiento: "Discos externos y medios de almacenamiento.",
  Otro: "Activos que no encajan en otra categoría disponible.",
};

function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `category-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function createDefaultCategories(): AssetCategoryRecord[] {
  const now = new Date().toISOString();
  return ASSET_CATEGORIES.map((name) => ({
    id: `default-${name.toLocaleLowerCase("es-AR").replace(/[^a-z0-9]+/g, "-")}`,
    name,
    description: DEFAULT_DESCRIPTIONS[name] ?? "Categoría de activos tecnológicos.",
    active: true,
    createdAt: now,
    updatedAt: now,
  }));
}

export function loadAssetCategories(): AssetCategoryRecord[] {
  try {
    const stored = localStorage.getItem(ASSET_CATEGORIES_STORAGE_KEY);
    if (!stored) return createDefaultCategories();
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) return createDefaultCategories();
    const valid = parsed.every(
      (item) =>
        item &&
        typeof item.id === "string" &&
        typeof item.name === "string" &&
        typeof item.description === "string" &&
        typeof item.active === "boolean" &&
        typeof item.createdAt === "string" &&
        typeof item.updatedAt === "string",
    );
    return valid ? (parsed as AssetCategoryRecord[]) : createDefaultCategories();
  } catch {
    return createDefaultCategories();
  }
}

export function persistAssetCategories(categories: AssetCategoryRecord[]): boolean {
  try {
    localStorage.setItem(ASSET_CATEGORIES_STORAGE_KEY, JSON.stringify(categories));
    return true;
  } catch {
    return false;
  }
}

export function createAssetCategory(name: string, description: string): AssetCategoryRecord {
  const now = new Date().toISOString();
  return {
    id: createId(),
    name: name.trim(),
    description: description.trim(),
    active: true,
    createdAt: now,
    updatedAt: now,
  };
}

export function renameAssetsCategory(previousName: string, nextName: AssetCategory): boolean {
  try {
    const stored = localStorage.getItem(ASSETS_STORAGE_KEY);
    const parsed: unknown = stored ? JSON.parse(stored) : INITIAL_DEMO_ASSETS;
    if (!Array.isArray(parsed)) return false;
    const updated = parsed.map((item) => {
      if (!item || typeof item !== "object") return item;
      const asset = item as Record<string, unknown>;
      return asset.category === previousName ? { ...asset, category: nextName, updatedAt: new Date().toISOString() } : asset;
    });
    localStorage.setItem(ASSETS_STORAGE_KEY, JSON.stringify(updated));
    return true;
  } catch {
    return false;
  }
}
