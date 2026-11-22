import type { AssetCondition } from "../assets/types";

export type AssignmentStatus = "ACTIVE" | "RETURNED" | "CLOSED";

export type AssetAssignment = {
  id: string;
  assetId: string;
  userId: string;
  assignedByUserId: string;
  assignedAt: string;
  assignedCondition: AssetCondition;
  closureReason?: "ASSET_LOST" | "ASSET_INACTIVE" | null;
  returnedAt: string | null;
  returnedCondition: AssetCondition | null;
  notes: string;
  returnNotes: string;
  status: AssignmentStatus;
};

export type AssignmentFormValues = {
  assetId: string;
  userId: string;
  notes: string;
};
