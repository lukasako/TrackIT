import type { AssetAssignment } from './types';
import { integrationPending } from '../integrationPending';
export function loadAssignments(): AssetAssignment[] {
  return integrationPending();
}
