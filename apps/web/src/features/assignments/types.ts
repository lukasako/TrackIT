import type { AssetCondition } from "../assets/types";

export type AssignmentStatus = "ACTIVE" | "RETURNED";

export type AssetAssignment = {
  id: string;
  assetId: string;
  userId: string;
  assignedByUserId: string;
  assignedAt: string;
  assignedCondition: AssetCondition;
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
