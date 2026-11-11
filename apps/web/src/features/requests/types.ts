export type RequestType = "SUPPORT" | "ASSET_CHANGE" | "NEW_ASSET" | "ACCESS_REQUEST";
export type RequestPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";
export type RequestStatus = "SUBMITTED" | "PENDING_APPROVAL" | "APPROVED" | "IN_PROGRESS" | "WAITING_USER" | "RESOLVED" | "CLOSED" | "REJECTED" | "CANCELLED";

export type RequestedItem = {
  id: string;
  category: string;
  description: string;
  quantity: number;
};

export type RequestComment = {
  id: string;
  authorId: string;
  body: string;
  createdAt: string;
};

export type RequestRecord = {
  id: string;
  code: string;
  type: RequestType;
  title: string;
  description: string;
  priority: RequestPriority;
  status: RequestStatus;
  requesterId: string;
  managerId: string | null;
  assignedToId: string | null;
  requestedItems: RequestedItem[];
  comments: RequestComment[];
  rejectionReason: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
};

export type RequestedItemForm = {
  category: string;
  description: string;
  quantity: number;
};

export type RequestFormValues = {
  type: RequestType;
  title: string;
  description: string;
  priority: RequestPriority;
  requestedItems: RequestedItemForm[];
};
