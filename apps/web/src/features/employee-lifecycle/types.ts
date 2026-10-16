export type LifecycleType = "ONBOARDING" | "OFFBOARDING";
export type LifecycleStatus = "IN_PROGRESS" | "COMPLETED" | "CANCELLED";

export type LifecycleTask = {
  id: string;
  title: string;
  description: string;
  required: boolean;
  completed: boolean;
  completedAt: string | null;
};

export type EmployeeLifecycle = {
  id: string;
  userId: string;
  type: LifecycleType;
  startDate: string;
  targetDate: string;
  status: LifecycleStatus;
  notes: string;
  tasks: LifecycleTask[];
  createdAt: string;
  updatedAt: string;
};

export type LifecycleFormValues = {
  userId: string;
  type: LifecycleType;
  startDate: string;
  targetDate: string;
  notes: string;
};
