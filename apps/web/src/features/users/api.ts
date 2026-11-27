import type { Role } from "../../auth/roles.ts";
import type { UserRecord } from "./types.ts";
export type Page<T> = {
  items: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
};
export type UserLocation = {
  id: string;
  name: string;
  type: "HOME" | "OFFICE" | "WAREHOUSE";
  country: string;
  province: string;
  city: string;
  address: string;
  postalCode: string | null;
  latitude: number | null;
  longitude: number | null;
};
export type ApiUser = {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  phone: string | null;
  employeeId: string | null;
  department: string | null;
  position: string | null;
  managerId: string | null;
  role: Role;
  roles: Role[];
  status: "ACTIVE" | "INACTIVE";
  location: UserLocation | null;
  createdAt: string;
  updatedAt: string;
};
export function userRecord(user: ApiUser): UserRecord {
  return {
    ...user,
    phone: user.phone ?? "",
    department: user.department ?? "",
    position: user.position ?? "",
    address: user.location?.address ?? "",
    city: user.location?.city ?? "",
    province: user.location?.province ?? "",
  };
}
export function assignableRoles(actor: Role): Role[] {
  return actor === "ADMIN"
    ? ["ADMIN", "IT_SUPPORT", "HR", "MANAGER", "EMPLOYEE"]
    : ["IT_SUPPORT", "HR"].includes(actor)
      ? ["HR", "MANAGER", "EMPLOYEE"]
      : [];
}
export function canEditUser(actor: Role, target: Role): boolean {
  return (
    actor === "ADMIN" ||
    (["IT_SUPPORT", "HR"].includes(actor) && !["ADMIN", "IT_SUPPORT"].includes(target))
  );
}
export function canResetPassword(
  actor: Role,
  actorId: string,
  target: Role,
  targetId: string,
): boolean {
  if (actorId === targetId) return false;
  return actor === "ADMIN"
    ? target !== "ADMIN"
    : actor === "IT_SUPPORT" && ["HR", "MANAGER", "EMPLOYEE"].includes(target);
}
export const normalizePersonName = (value: string) =>
  value.replace(/^ +| +$/g, "").normalize("NFC");

export const personNameValid = (value: string) => {
  const name = normalizePersonName(value);
  return name.length >= 1 && name.length <= 100 &&
    /^(?:\p{L}\p{M}*)+(?: +(?:\p{L}\p{M}*)+)*(?![\s\S])/u.test(name);
};

export const personNameMessage = "Solo se permiten letras y espacios, sin números ni símbolos. Se admiten tildes y letras de otros idiomas.";

export const passwordValid = (value: string) =>
  value.length >= 8 &&
  new TextEncoder().encode(value).length <= 72 &&
  /\p{Lu}/u.test(value) &&
  /\p{Ll}/u.test(value) &&
  /\p{Nd}/u.test(value) &&
  /[^\p{L}\p{N}\s]/u.test(value) &&
  !Array.from(value).some((char) => {
    const code = char.codePointAt(0)!;
    return code < 32 || (code >= 127 && code <= 159);
  });

export function userInput(
  values: import("./types.ts").UserFormValues,
  current: ApiUser | null,
) {
  const previous = current?.location;
  const fields = {
    country: values.country.trim(),
    province: values.province.trim(),
    city: values.city.trim(),
    address: values.address.trim(),
    postalCode: values.postalCode.trim() || null,
  };
  return {
    firstName: normalizePersonName(values.firstName),
    lastName: normalizePersonName(values.lastName),
    email: values.email.trim().toLowerCase(),
    phone: values.phone.trim() || null,
    employeeId: values.employeeId.trim() || null,
    department: values.department.trim() || null,
    position: values.position.trim() || null,
    managerId: values.managerId || null,
    location: fields.address
      ? {
          ...fields,
          name: previous?.name ?? "Domicilio registrado",
          type: previous?.type ?? "HOME",
          latitude: values.latitude.trim() ? Number(values.latitude) : null,
          longitude: values.longitude.trim() ? Number(values.longitude) : null,
        }
      : null,
  };
}

export type UserAssignedAsset = {
  id: string;
  code: string;
  name: string;
  model: string;
  serialNumber: string | null;
  category: string;
  status: 'ACTIVE' | 'INACTIVE' | 'LOST';
  condition: 'NEW' | 'GOOD' | 'FAIR' | 'POOR';
  assignedAt: string;
};
export type UserInactivationPreview = { userId: string; assignedAssets: UserAssignedAsset[] };
export type UserStatusResponse = ApiUser & { assignedAssets: UserAssignedAsset[] };
