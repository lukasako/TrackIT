export type Role = "ADMIN" | "IT_SUPPORT" | "HR" | "MANAGER" | "EMPLOYEE";
export interface Profile {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  phone: string | null;
  employeeId: string | null;
  department: string | null;
  position: string | null;
  roles: Role[];
}
export interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: Profile;
}
export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}
export interface PersonalAsset {
  id: string;
  code: string;
  name: string;
  model: string;
  category: string;
  serialNumber: string | null;
  ram: string | null;
  storage: string | null;
  status: "ACTIVE" | "INACTIVE" | "LOST";
  condition: "NEW" | "GOOD" | "FAIR" | "POOR";
  assignedAt: string;
}
export type RequestStatus =
  | "SUBMITTED"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "REJECTED"
  | "IN_PROGRESS"
  | "WAITING_USER"
  | "RESOLVED"
  | "CLOSED"
  | "CANCELLED";
export interface PersonalRequest {
  id: string;
  code: string;
  title: string;
  description: string;
  type: "SUPPORT" | "ASSET_CHANGE" | "NEW_ASSET" | "ACCESS_REQUEST";
  status: RequestStatus;
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  createdAt: string;
  updatedAt: string;
  rejectionReason: string | null;
}
export interface RequestDetail extends PersonalRequest {
  requestedItems: {
    id: string;
    category: string;
    description: string;
    quantity: number;
  }[];
  assets: { id: string; code: string; name: string; model: string }[];
  commentCount: number;
}
export interface RequestComment {
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: string;
}
export interface Notification {
  id: string;
  type: "REQUEST" | "SHIPMENT" | "ASSET" | "SYSTEM";
  title: string;
  message: string;
  createdAt: string;
  readAt: string | null;
  resourceType: string | null;
  resourceId: string | null;
  relatedCode: string | null;
}
