import type { Role } from "../../auth/roles";

export type UserStatus = "ACTIVE" | "INACTIVE";

export type UserRecord = {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  department: string;
  position: string;
  address: string;
  city: string;
  province: string;
  managerId: string | null;
  roles: Role[];
  status: UserStatus;
  createdAt: string;
  updatedAt: string;
};

export type UserFormValues = {
  fullName: string;
  email: string;
  phone: string;
  department: string;
  position: string;
  address: string;
  city: string;
  province: string;
  managerId: string;
  roles: Role[];
};
