export type ShipmentType = "ONBOARDING" | "EQUIPMENT_CHANGE" | "NEW_EQUIPMENT" | "OFFBOARDING";
export type DeliveryMethod = "SHIPMENT" | "OFFICE_PICKUP";
export type ShipmentStatus = "PENDING" | "APPROVED" | "PREPARING" | "IN_TRANSIT" | "DELIVERED" | "CANCELLED";

export type ShipmentRecord = {
  id: string;
  code: string;
  type: ShipmentType;
  recipientId: string;
  createdByUserId: string;
  assetIds: string[];
  deliveryMethod: DeliveryMethod;
  destination: string;
  estimatedDeliveryDate: string;
  trackingNumber: string;
  status: ShipmentStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
  deliveredAt: string | null;
};

export type ShipmentFormValues = {
  type: ShipmentType;
  recipientId: string;
  assetIds: string[];
  deliveryMethod: DeliveryMethod;
  estimatedDeliveryDate: string;
  trackingNumber: string;
  notes: string;
};
