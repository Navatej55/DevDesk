"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { OrganizationSummary, User } from "@/types/api";

interface AuthState {
  token: string | null;
  user: User | null;
  activeOrgId: string | null;
  hasHydrated: boolean;
  sessionChecked: boolean;
  setSession: (token: string, user: User) => void;
  setUser: (user: User) => void;
  setActiveOrgId: (orgId: string) => void;
  setSessionChecked: (checked: boolean) => void;
  clearSession: () => void;
  setHasHydrated: (hydrated: boolean) => void;
}

function resolveActiveOrgId(
  currentOrgId: string | null,
  orgs: OrganizationSummary[],
): string | null {
  if (currentOrgId && orgs.some((org) => org.id === currentOrgId)) {
    return currentOrgId;
  }
  return orgs[0]?.id ?? null;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      token: null,
      user: null,
      activeOrgId: null,
      hasHydrated: false,
      sessionChecked: false,

      setSession: (token, user) =>
        set({
          token,
          user,
          sessionChecked: true,
          activeOrgId: resolveActiveOrgId(
            get().activeOrgId,
            user.organizations,
          ),
        }),

      setUser: (user) =>
        set({
          user,
          activeOrgId: resolveActiveOrgId(
            get().activeOrgId,
            user.organizations,
          ),
        }),

      setActiveOrgId: (orgId) => set({ activeOrgId: orgId }),

      setSessionChecked: (sessionChecked) => set({ sessionChecked }),

      clearSession: () =>
        set({
          token: null,
          user: null,
          sessionChecked: true,
        }),

      setHasHydrated: (hasHydrated) => set({ hasHydrated }),
    }),
    {
      name: "devdesk-auth",
      // Security: Keep JWT access token and user strictly in memory, never in localStorage.
      partialize: (state) => ({
        activeOrgId: state.activeOrgId,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    },
  ),
);
