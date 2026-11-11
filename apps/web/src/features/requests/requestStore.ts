import type { RequestFormValues, RequestRecord, RequestStatus } from "./types";
import { integrationPending } from "../integrationPending";

export function loadRequests(): RequestRecord[] {
  return integrationPending();
}

export function persistRequests(requests: RequestRecord[]): boolean {
  void [requests];
  return integrationPending();
}

export function buildRequest(values: RequestFormValues, requesterId: string, managerId: string | null, existing: RequestRecord[]): RequestRecord {
  void [values, requesterId, managerId, existing];
  return integrationPending();
}

export function changeRequestStatus(request: RequestRecord, status: RequestStatus, rejectionReason = ""): RequestRecord {
  void [request, status, rejectionReason];
  return integrationPending();
}

export function addRequestComment(request: RequestRecord, authorId: string, body: string): RequestRecord {
  void [request, authorId, body];
  return integrationPending();
}
