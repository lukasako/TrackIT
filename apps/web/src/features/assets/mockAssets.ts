import type { Asset } from "./types";

/** Datos ficticios para desarrollar y probar la interfaz antes de integrar la API. */
export const INITIAL_DEMO_ASSETS: Asset[] = [
  {
    id: "demo-asset-001",
    assignedUserId: "demo-employee",
    code: "AST-0001",
    name: "Notebook corporativa",
    model: "ThinkPad T14 Gen 4",
    category: "Notebook",
    serialNumber: "PF4K2X1A",
    ram: "16 GB",
    storage: "SSD 512 GB",
    condition: "GOOD",
    status: "ACTIVE",
    location: "Depósito central",
    notes: "Equipo preparado para asignación.",
    createdAt: "2026-09-10T12:00:00.000Z",
    updatedAt: "2026-10-02T12:00:00.000Z",
  },
  {
    id: "demo-asset-002",
    assignedUserId: "demo-support",
    code: "AST-0002",
    name: "Notebook corporativa",
    model: "Dell Latitude 5440",
    category: "Notebook",
    serialNumber: "DL5440-AR0821",
    ram: "16 GB",
    storage: "SSD 512 GB",
    condition: "FAIR",
    status: "ACTIVE",
    location: "Oficina Buenos Aires",
    notes: "Revisar estado de la carcasa antes de una nueva asignación.",
    createdAt: "2026-08-18T12:00:00.000Z",
    updatedAt: "2026-10-04T12:00:00.000Z",
  },
  {
    id: "demo-asset-003",
    assignedUserId: "demo-employee",
    code: "AST-0003",
    name: "Monitor",
    model: "Dell P2422H 24 pulgadas",
    category: "Monitor",
    serialNumber: "CN0P2422H07",
    ram: "",
    storage: "",
    condition: "GOOD",
    status: "ACTIVE",
    location: "Depósito central",
    notes: "Incluye cable de alimentación.",
    createdAt: "2026-07-22T12:00:00.000Z",
    updatedAt: "2026-09-26T12:00:00.000Z",
  },
  {
    id: "demo-asset-004",
    assignedUserId: "demo-employee",
    code: "AST-0004",
    name: "Teclado y mouse",
    model: "Logitech MK540",
    category: "Periférico",
    serialNumber: "",
    ram: "",
    storage: "",
    condition: "NEW",
    status: "ACTIVE",
    location: "Depósito central",
    notes: "Kit de periféricos nuevo.",
    createdAt: "2026-10-01T12:00:00.000Z",
    updatedAt: "2026-10-01T12:00:00.000Z",
  },
  {
    id: "demo-asset-005",
    assignedUserId: "demo-support",
    code: "AST-0005",
    name: "Celular corporativo",
    model: "Samsung Galaxy A54",
    category: "Celular",
    serialNumber: "R58W31S7Q",
    ram: "8 GB",
    storage: "128 GB",
    condition: "GOOD",
    status: "INACTIVE",
    location: "Gabinete de equipos",
    notes: "Pendiente de revisión antes de volver al inventario operativo.",
    createdAt: "2026-05-12T12:00:00.000Z",
    updatedAt: "2026-09-20T12:00:00.000Z",
  },
  {
    id: "demo-asset-006",
    code: "AST-0006",
    name: "Disco externo",
    model: "WD Elements 2 TB",
    category: "Almacenamiento",
    serialNumber: "WX32ELEM109",
    ram: "",
    storage: "2 TB",
    condition: "POOR",
    status: "INACTIVE",
    location: "Soporte IT",
    notes: "No asignar hasta completar diagnóstico.",
    createdAt: "2026-04-05T12:00:00.000Z",
    updatedAt: "2026-10-05T12:00:00.000Z",
  },
  {
    id: "demo-asset-007",
    assignedUserId: "demo-employee",
    code: "AST-0007",
    name: "Notebook corporativa",
    model: "HP ProBook 440 G9",
    category: "Notebook",
    serialNumber: "HP440G9-1102",
    ram: "8 GB",
    storage: "SSD 256 GB",
    condition: "FAIR",
    status: "LOST",
    location: "Última ubicación registrada: oficina",
    notes: "Registro de demostración para revisar el estado Perdido.",
    createdAt: "2026-03-15T12:00:00.000Z",
    updatedAt: "2026-10-06T12:00:00.000Z",
  },
  {
    id: "demo-asset-008",
    code: "AST-0008",
    name: "Monitor",
    model: "Samsung F24T350",
    category: "Monitor",
    serialNumber: "SMF24T350-55",
    ram: "",
    storage: "",
    condition: "NEW",
    status: "ACTIVE",
    location: "Depósito central",
    notes: "Sin observaciones.",
    createdAt: "2026-09-29T12:00:00.000Z",
    updatedAt: "2026-09-29T12:00:00.000Z",
  },
];


const DEMO_ASSET_ASSIGNEES: Record<string, string> = {
  "demo-asset-001": "demo-employee",
  "demo-asset-002": "demo-support",
  "demo-asset-003": "demo-employee",
  "demo-asset-004": "demo-employee",
  "demo-asset-005": "demo-support",
  "demo-asset-007": "demo-employee",
};

export function getAssetAssignedUserId(asset: Asset): string | null {
  if (typeof asset.assignedUserId === "string" && asset.assignedUserId.length > 0) {
    return asset.assignedUserId;
  }
  return DEMO_ASSET_ASSIGNEES[asset.id] ?? null;
}

export const ASSETS_STORAGE_KEY = "track-it-assets-demo-v1";

export function loadDemoAssets(): Asset[] {
  try {
    const stored = localStorage.getItem(ASSETS_STORAGE_KEY);
    if (!stored) return INITIAL_DEMO_ASSETS;

    const parsed: unknown = JSON.parse(stored);
    if (!Array.isArray(parsed)) return INITIAL_DEMO_ASSETS;

    // Validación defensiva básica del almacenamiento local del prototipo.
    if (parsed.some((item) => !item || typeof item.id !== "string" || typeof item.code !== "string")) {
      return INITIAL_DEMO_ASSETS;
    }

    return parsed as Asset[];
  } catch {
    return INITIAL_DEMO_ASSETS;
  }
}

export function persistDemoAssets(assets: Asset[]): boolean {
  try {
    localStorage.setItem(ASSETS_STORAGE_KEY, JSON.stringify(assets));
    return true;
  } catch {
    return false;
  }
}
