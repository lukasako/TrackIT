import type { assetView, noticeView, requestView } from "./api/presentation";
export type Tab = "home" | "assets" | "requests" | "notifications";
export type Asset = ReturnType<typeof assetView>;
export type RequestItem = ReturnType<typeof requestView>;
export type Notice = ReturnType<typeof noticeView>;
export type { RequestStatus } from "./api/contracts";
