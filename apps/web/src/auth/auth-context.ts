import { createContext } from "react";

import type { AuthenticatedUser } from "./roles";

export type AuthContextValue = {
  user: AuthenticatedUser | null;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<AuthenticatedUser>;
  logout: () => void;
};

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

