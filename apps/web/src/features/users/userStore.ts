import type { UserRecord, UserFormValues } from "./types";
import { integrationPending } from "../integrationPending";

export function loadUsers(): UserRecord[] {
  return integrationPending();
}

export function persistUsers(users: UserRecord[]): boolean {
  void [users];
  return integrationPending();
}

export function buildUserRecord(values: UserFormValues, current?: UserRecord): UserRecord {
  void [values, current];
  return integrationPending();
}

export function getInitialUserRecords(): UserRecord[] {
  return integrationPending();
}
