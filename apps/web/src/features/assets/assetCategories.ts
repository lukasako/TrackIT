import type { AssetCategory } from "./types";
import { integrationPending } from "../integrationPending";

export type AssetCategoryRecord = {
  id: string;
  name: string;
  description: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export function loadAssetCategories(): AssetCategoryRecord[] {
  return integrationPending();
}

export function persistAssetCategories(categories: AssetCategoryRecord[]): boolean {
  void [categories];
  return integrationPending();
}

export function createAssetCategory(name: string, description: string): AssetCategoryRecord {
  void [name, description];
  return integrationPending();
}

export function renameAssetsCategory(previousName: string, nextName: AssetCategory): boolean {
  void [previousName, nextName];
  return integrationPending();
}
