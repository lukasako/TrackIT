import type { Asset } from "./types";
import { integrationPending } from "../integrationPending";
export function getAssetAssignedUserId(asset: Asset): string | null { return asset.assignedUserId ?? null; }
export function loadAssets(): Asset[] { return integrationPending(); }
export function persistAssets(_assets: Asset[]): boolean { return integrationPending(); }
