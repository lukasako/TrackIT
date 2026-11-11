import type { Asset } from "../assets/types";
import type { AssetAssignment, AssignmentFormValues } from "./types";
import { integrationPending } from "../integrationPending";

export function loadAssignments(): AssetAssignment[] {
  return integrationPending();
}

export function persistAssignments(assignments: AssetAssignment[]): boolean {
  void [assignments];
  return integrationPending();
}

export function createAssignment(values: AssignmentFormValues, assets: Asset[], assignedByUserId: string): AssetAssignment {
  void [values, assets, assignedByUserId];
  return integrationPending();
}

export function updateAssetAssignment(asset: Asset, userId: string | null): Asset {
  return { ...asset, assignedUserId: userId, updatedAt: new Date().toISOString() };
}

export function saveAssetChanges(assets: Asset[], nextAsset: Asset): boolean {
  void [assets, nextAsset];
  return integrationPending();
}
