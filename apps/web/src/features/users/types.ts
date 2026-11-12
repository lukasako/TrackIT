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
  firstName: string;
  lastName: string;
  password: string;
  country: string;
  postalCode: string;
  latitude: string;
  longitude: string;
  employeeId: string;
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
