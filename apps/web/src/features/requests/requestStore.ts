import type { RequestRecord } from './types';
import { integrationPending } from '../integrationPending';
export function loadRequests(): RequestRecord[] { return integrationPending(); }
