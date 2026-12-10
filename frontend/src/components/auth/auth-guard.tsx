"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";

import {
  api,
  ApiRequestError,
  restoreSessionIfHinted,
} from "@/lib/api-client";
import { useAuthStore } from "@/stores/auth-store";

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { token, hasHydrated, sessionChecked, setUser, clearSession } =
    useAuthStore();

  useEffect(() => {
    if (!hasHydrated) return;
    if (!token && !sessionChecked) {
      void restoreSessionIfHinted();
    }
  }, [hasHydrated, token, sessionChecked]);

  useEffect(() => {
    if (hasHydrated && sessionChecked && !token) {
      router.replace("/login");
    }
  }, [hasHydrated, sessionChecked, token, router]);

  const { data, error, isLoading } = useQuery({
    queryKey: ["auth", "me", token],
    queryFn: () => api.me(token!),
    enabled: hasHydrated && Boolean(token),
    staleTime: 30_000,
    retry: false,
  });

  useEffect(() => {
    if (data) {
      setUser(data);
    }
  }, [data, setUser]);

  useEffect(() => {
    if (error instanceof ApiRequestError && error.status === 401) {
      clearSession();
      router.replace("/login");
    }
  }, [error, clearSession, router]);

  if (!hasHydrated || !sessionChecked || !token || (isLoading && !data)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="w-full max-w-md space-y-3">
          <div className="h-5 w-36 animate-pulse rounded bg-muted" />
          <div className="h-24 w-full animate-pulse rounded-lg border bg-card" />
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
