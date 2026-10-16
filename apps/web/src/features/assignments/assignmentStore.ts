import type { Asset } from "../assets/types";
import { getAssetAssignedUserId, loadDemoAssets, persistDemoAssets } from "../assets/mockAssets";
import { loadUsers } from "../users/userStore";
import type { AssetAssignment, AssignmentFormValues } from "./types";

export const ASSIGNMENTS_STORAGE_KEY = "track-it-assignments-demo-v1";

function createId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `assignment-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function isAssignment(value: unknown): value is AssetAssignment {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === "string" && typeof item.assetId === "string" && typeof item.userId === "string" && typeof item.assignedByUserId === "string" && typeof item.assignedAt === "string" && typeof item.assignedCondition === "string" && (item.returnedAt === null || typeof item.returnedAt === "string") && (item.returnedCondition === null || typeof item.returnedCondition === "string") && typeof item.notes === "string" && typeof item.returnNotes === "string" && (item.status === "ACTIVE" || item.status === "RETURNED");
}

function buildInitialAssignments(): AssetAssignment[] {
  const users = loadUsers();
  const assets = loadDemoAssets();
  return assets.flatMap((asset) => {
    const userId = getAssetAssignedUserId(asset);
    if (!userId || !users.some((user) => user.id === userId)) return [];
    return [{
      id: `demo-assignment-${asset.id}`,
      assetId: asset.id,
      userId,
      assignedByUserId: "demo-support",
      assignedAt: asset.updatedAt || asset.createdAt,
      assignedCondition: asset.condition,
      returnedAt: null,
      returnedCondition: null,
      notes: "Asignación inicial de demostración.",
      returnNotes: "",
      status: "ACTIVE" as const,
    }];
  });
}

export function loadAssignments(): AssetAssignment[] {
  try {
    const stored = localStorage.getItem(ASSIGNMENTS_STORAGE_KEY);
    if (!stored) {
      const initial = buildInitialAssignments();
      persistAssignments(initial);
      return initial;
    }
    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed) || !parsed.every(isAssignment)) return buildInitialAssignments();
    return parsed as AssetAssignment[];
  } catch {
    return buildInitialAssignments();
  }
}

export function persistAssignments(assignments: AssetAssignment[]): boolean {
  try {
    localStorage.setItem(ASSIGNMENTS_STORAGE_KEY, JSON.stringify(assignments));
    return true;
  } catch {
    return false;
  }
}

export function createAssignment(values: AssignmentFormValues, assets: Asset[], assignedByUserId: string): AssetAssignment {
  const asset = assets.find((item) => item.id === values.assetId);
  if (!asset) throw new Error("No se encontró el activo seleccionado.");
  return {
    id: createId(),
    assetId: values.assetId,
    userId: values.userId,
    assignedByUserId,
    assignedAt: new Date().toISOString(),
    assignedCondition: asset.condition,
    returnedAt: null,
    returnedCondition: null,
    notes: values.notes.trim(),
    returnNotes: "",
    status: "ACTIVE",
  };
}

export function updateAssetAssignment(asset: Asset, userId: string | null): Asset {
  return { ...asset, assignedUserId: userId, updatedAt: new Date().toISOString() };
}

export function saveAssetChanges(assets: Asset[], nextAsset: Asset): boolean {
  return persistDemoAssets(assets.map((asset) => asset.id === nextAsset.id ? nextAsset : asset));
}
