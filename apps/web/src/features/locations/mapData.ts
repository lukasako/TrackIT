import { loadAssignments } from "../assignments/assignmentStore";
import { getAssetAssignedUserId, loadDemoAssets } from "../assets/mockAssets";
import { ASSET_STATUS_LABELS, type AssetStatus } from "../assets/types";
import { loadUsers } from "../users/userStore";
import type { UserRecord } from "../users/types";

export type MapLocationKind = "USER" | "ASSET";

export type MapLocationRecord = {
  id: string;
  kind: MapLocationKind;
  title: string;
  subtitle: string;
  detail: string;
  city: string;
  province: string;
  latitude: number | null;
  longitude: number | null;
  status: string;
  subjectUserId: string;
  managerId: string | null;
  assignedUserName: string | null;
  assignedUserId: string | null;
};

type CityCoordinate = {
  city: string;
  province: string;
  latitude: number;
  longitude: number;
};

const CITY_COORDINATES: Record<string, CityCoordinate> = {
  "san isidro": { city: "San Isidro", province: "Buenos Aires", latitude: -34.4708, longitude: -58.5273 },
  "vicente lopez": { city: "Vicente López", province: "Buenos Aires", latitude: -34.5265, longitude: -58.4732 },
  olivos: { city: "Olivos", province: "Buenos Aires", latitude: -34.5073, longitude: -58.4872 },
  martinez: { city: "Martínez", province: "Buenos Aires", latitude: -34.4952, longitude: -58.5046 },
  acassuso: { city: "Acassuso", province: "Buenos Aires", latitude: -34.4795, longitude: -58.5038 },
  beccar: { city: "Beccar", province: "Buenos Aires", latitude: -34.4632, longitude: -58.5151 },
  tigre: { city: "Tigre", province: "Buenos Aires", latitude: -34.4251, longitude: -58.5797 },
  "san fernando": { city: "San Fernando", province: "Buenos Aires", latitude: -34.4446, longitude: -58.558 },
  "buenos aires": { city: "Buenos Aires", province: "Buenos Aires", latitude: -34.6037, longitude: -58.3816 },
  "la plata": { city: "La Plata", province: "Buenos Aires", latitude: -34.9205, longitude: -57.9536 },
};

function normalize(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-AR").trim();
}

function coordinatesForUser(user: UserRecord): CityCoordinate | null {
  return CITY_COORDINATES[normalize(user.city)] ?? null;
}

function coordinatesFromText(value: string): CityCoordinate | null {
  const normalized = normalize(value);
  const match = Object.entries(CITY_COORDINATES)
    .sort(([left], [right]) => right.length - left.length)
    .find(([city]) => normalized.includes(city));
  return match?.[1] ?? null;
}

export function loadMapLocationRecords(): MapLocationRecord[] {
  const users = loadUsers();
  const assets = loadDemoAssets();
  const assignments = loadAssignments();
  const activeAssignments = assignments.filter((assignment) => assignment.status === "ACTIVE");
  const usersById = new Map(users.map((user) => [user.id, user] as const));

  const userRecords: MapLocationRecord[] = users.map((user) => {
    const coordinates = coordinatesForUser(user);
    return {
      id: `user:${user.id}`,
      kind: "USER",
      title: user.fullName,
      subtitle: `${user.department} · ${user.position}`,
      detail: [user.address, user.city, user.province].filter(Boolean).join(", "),
      city: user.city,
      province: user.province,
      latitude: coordinates?.latitude ?? null,
      longitude: coordinates?.longitude ?? null,
      status: user.status === "ACTIVE" ? "Activo" : "Inactivo",
      subjectUserId: user.id,
      managerId: user.managerId,
      assignedUserName: null,
      assignedUserId: null,
    };
  });

  const assetRecords: MapLocationRecord[] = assets.map((asset) => {
    const activeAssignment = activeAssignments.find((assignment) => assignment.assetId === asset.id);
    const hasAssignmentHistory = assignments.some((assignment) => assignment.assetId === asset.id);
    const assignedUserId = activeAssignment?.userId ?? (hasAssignmentHistory ? null : getAssetAssignedUserId(asset));
    const assignedUser = assignedUserId ? usersById.get(assignedUserId) : undefined;
    const coordinates = assignedUser ? coordinatesForUser(assignedUser) : coordinatesFromText(asset.location);
    const locationText = assignedUser
      ? [assignedUser.address, assignedUser.city, assignedUser.province].filter(Boolean).join(", ")
      : asset.location || "Sin ubicación registrada";
    const city = assignedUser?.city ?? coordinates?.city ?? "";
    const province = assignedUser?.province ?? coordinates?.province ?? "";

    return {
      id: `asset:${asset.id}`,
      kind: "ASSET",
      title: asset.name,
      subtitle: `${asset.code} · ${asset.category}`,
      detail: assignedUser
        ? `${locationText} · Asignado a ${assignedUser.fullName}`
        : locationText,
      city,
      province,
      latitude: coordinates?.latitude ?? null,
      longitude: coordinates?.longitude ?? null,
      status: ASSET_STATUS_LABELS[asset.status as AssetStatus] ?? asset.status,
      subjectUserId: assignedUserId ?? "",
      managerId: assignedUser?.managerId ?? null,
      assignedUserName: assignedUser?.fullName ?? null,
      assignedUserId: assignedUserId ?? null,
    };
  });

  return [...userRecords, ...assetRecords].sort((left, right) => left.title.localeCompare(right.title, "es-AR"));
}
