import type {
  Notification,
  PersonalAsset,
  PersonalRequest,
  RequestStatus,
  Role,
} from "./contracts.ts";
export const requestStatuses: Record<RequestStatus, string> = {
  SUBMITTED: "Presentada",
  PENDING_APPROVAL: "Pendiente de aprobación",
  APPROVED: "Aprobada",
  REJECTED: "Rechazada",
  IN_PROGRESS: "En curso",
  WAITING_USER: "Esperando tu respuesta",
  RESOLVED: "Resuelta",
  CLOSED: "Cerrada",
  CANCELLED: "Cancelada",
};
export const requestTypes = {
  SUPPORT: "Soporte",
  ASSET_CHANGE: "Cambio de activo",
  NEW_ASSET: "Nuevo activo",
  ACCESS_REQUEST: "Acceso",
};
export const roles: Record<Role, string> = {
  ADMIN: "Administrador",
  IT_SUPPORT: "Soporte IT",
  HR: "Recursos Humanos",
  MANAGER: "Manager",
  EMPLOYEE: "Empleado",
};
export const dateLabel = (value: string) =>
  new Date(value).toLocaleString("es-AR");
export const initials = (first: string, last: string) =>
  `${first.slice(0, 1)}${last.slice(0, 1)}`.toUpperCase();
export const assetView = (asset: PersonalAsset) => ({
  ...asset,
  detail: [
    asset.model,
    asset.serialNumber ? `Serie ${asset.serialNumber}` : null,
    asset.ram,
    asset.storage,
  ]
    .filter(Boolean)
    .join(" · "),
  icon: "▣",
});
export const requestView = (item: PersonalRequest) => ({
  ...item,
  category: requestTypes[item.type],
  date: dateLabel(item.createdAt),
  icon: "☷",
});
export const noticeView = (item: Notification) => ({
  ...item,
  description: item.message,
  time: dateLabel(item.createdAt),
  icon: "♧",
  read: item.readAt !== null,
});
