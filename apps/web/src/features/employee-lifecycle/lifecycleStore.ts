import type { EmployeeLifecycle, LifecycleFormValues, LifecycleTask, LifecycleType } from "./types";
import { integrationPending } from "../integrationPending";

export function createLifecycleTasks(type: LifecycleType): LifecycleTask[] {
  void [type];
  return integrationPending();
}

export function loadLifecycles(): EmployeeLifecycle[] {
  return integrationPending();
}

export function persistLifecycles(items: EmployeeLifecycle[]): boolean {
  void [items];
  return integrationPending();
}

export function buildLifecycle(values: LifecycleFormValues): EmployeeLifecycle {
  void [values];
  return integrationPending();
}
