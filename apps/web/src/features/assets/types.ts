export const ASSET_CATEGORIES = [
  "Notebook",
  "Monitor",
  "Periférico",
  "Celular",
  "Almacenamiento",
  "Otro",
] as const;

export type AssetCategory = string;

export const ASSET_STATUSES = ["ACTIVE", "INACTIVE", "LOST"] as const;
export type AssetStatus = (typeof ASSET_STATUSES)[number];

export const ASSET_CONDITIONS = ["NEW", "GOOD", "FAIR", "POOR"] as const;
export type AssetCondition = (typeof ASSET_CONDITIONS)[number];

export type Asset = {
  id: string;
  code: string;
  name: string;
  model: string;
  category: AssetCategory;
  serialNumber: string;
  ram: string;
  storage: string;
  condition: AssetCondition;
  status: AssetStatus;
  assignedUserId?: string | null;
  location: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
};

export type AssetFormValues = Omit<Asset, "id" | "code" | "createdAt" | "updatedAt">;

export const ASSET_STATUS_LABELS: Record<AssetStatus, string> = {
  ACTIVE: "Activo",
  INACTIVE: "Inactivo",
  LOST: "Perdido",
};

export const ASSET_CONDITION_LABELS: Record<AssetCondition, string> = {
  NEW: "Nuevo",
  GOOD: "Bueno",
  FAIR: "Regular",
  POOR: "Malo",
};

export const EMPTY_ASSET_FORM: AssetFormValues = {
  name: "",
  model: "",
  category: "Notebook",
  serialNumber: "",
  ram: "",
  storage: "",
  condition: "GOOD",
  status: "ACTIVE",
  location: "",
  notes: "",
};
