import { integrationPending } from "../integrationPending";

export type MapLocationKind = "USER" | "ASSET";

export type MapLocationRecord = {
  id: string;
  kind: MapLocationKind;
  title: string;
  subtitle: string;
  detail: string;
  city: string;
  province: string;
  latitude: number | null;
  longitude: number | null;
  status: string;
  subjectUserId: string;
  managerId: string | null;
  assignedUserName: string | null;
  assignedUserId: string | null;
};



export function loadMapLocationRecords(): MapLocationRecord[] {
  return integrationPending();
}
