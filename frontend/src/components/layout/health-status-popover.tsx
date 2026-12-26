"use client";

import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { useQuery } from "@tanstack/react-query";
import { Activity, Database, RefreshCw, Server } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api-client";
import { env } from "@/lib/env";
import { cn } from "@/lib/utils";

type OverallHealth = "checking" | "healthy" | "degraded" | "offline";

export function HealthStatusPopover() {
  const { data, isLoading, isFetching, isError, dataUpdatedAt, refetch } =
    useQuery({
      queryKey: ["system", "health"],
      queryFn: api.health,
      staleTime: 30_000,
    });

  const apiHealthy = Boolean(data) && !isError;
  const dbConnected = data?.database === "connected";
  const redisConnected = data?.redis === "connected";

  let overall: OverallHealth = "checking";
  if (isLoading) {
    overall = "checking";
  } else if (!apiHealthy) {
    overall = "offline";
  } else if (dbConnected && redisConnected) {
    overall = "healthy";
  } else {
    overall = "degraded";
  }

  const indicatorMeta: Record<
    OverallHealth,
    { dotClass: string; label: string; aria: string }
  > = {
    checking: {
      dotClass: "bg-muted-foreground/60 animate-pulse",
      label: "Checking",
      aria: "System health: checking status",
    },
    healthy: {
      dotClass: "bg-status-done",
      label: "Healthy",
      aria: "System health: all services healthy",
    },
    degraded: {
      dotClass: "bg-status-progress",
      label: "Degraded",
      aria: "System health: one or more services degraded",
    },
    offline: {
      dotClass: "bg-priority-urgent",
      label: "Offline",
      aria: "System health: backend unreachable",
    },
  };

  const current = indicatorMeta[overall];

  const rows = [
    {
      label: "FastAPI Backend",
      detail: isLoading
        ? "Checking..."
        : apiHealthy
          ? `${data?.status.toUpperCase()} (${data?.environment})`
          : "Unreachable",
      ok: apiHealthy,
      icon: Activity,
      badge: apiHealthy ? "Online" : "Offline",
    },
    {
      label: "PostgreSQL (pgvector)",
      detail: isLoading
        ? "Checking..."
        : isError
          ? "Unknown"
          : dbConnected
            ? "Connected"
            : "Disconnected",
      ok: dbConnected,
      icon: Database,
      badge: dbConnected ? "Healthy" : "Check DB",
    },
    {
      label: "Redis Cache",
      detail: isLoading
        ? "Checking..."
        : isError
          ? "Unknown"
          : redisConnected
            ? "Connected"
            : "Disconnected",
      ok: redisConnected,
      icon: Server,
      badge: redisConnected ? "Healthy" : "Check Redis",
    },
  ];

  return (
    <PopoverPrimitive.Root>
      <PopoverPrimitive.Trigger
        aria-label={current.aria}
        title={current.aria}
        data-slot="health-status-trigger"
        className="inline-flex h-8 items-center gap-2 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-muted-foreground shadow-xs transition-colors hover:bg-accent hover:text-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/45 focus-visible:outline-none data-popup-open:bg-accent data-popup-open:text-foreground"
      >
        <span
          className={cn("h-2 w-2 shrink-0 rounded-full", current.dotClass)}
          aria-hidden="true"
        />
        <span className="hidden sm:inline">{current.label}</span>
      </PopoverPrimitive.Trigger>

      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Positioner
          side="bottom"
          align="end"
          sideOffset={6}
          className="isolate z-50 outline-none"
        >
          <PopoverPrimitive.Popup
            data-slot="health-status-popover"
            className="w-80 max-w-[calc(100vw-1.5rem)] origin-(--transform-origin) rounded-xl border border-border bg-popover text-popover-foreground shadow-[var(--shadow-overlay)] duration-120 outline-none data-[side=bottom]:slide-in-from-top-1.5 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
          >
            <div className="flex items-start justify-between gap-3 border-b px-3.5 py-3">
              <div className="min-w-0 space-y-0.5">
                <PopoverPrimitive.Title className="text-[13px] font-semibold tracking-[-0.01em]">
                  System Health
                </PopoverPrimitive.Title>
                <PopoverPrimitive.Description className="truncate font-mono text-[11px] text-muted-foreground">
                  {env.apiUrl}/health
                </PopoverPrimitive.Description>
              </div>

              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Refresh system health"
                title="Refresh system health"
                disabled={isFetching}
                onClick={() => void refetch()}
                className="shrink-0 text-muted-foreground hover:text-foreground"
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5", isFetching && "animate-spin")}
                  aria-hidden="true"
                />
              </Button>
            </div>

            <div className="divide-y px-3.5 py-1">
              {rows.map((row) => {
                const Icon = row.icon;
                return (
                  <div
                    key={row.label}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Icon
                        className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-foreground">
                          {row.label}
                        </p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {row.detail}
                        </p>
                      </div>
                    </div>

                    {!isLoading ? (
                      <Badge
                        variant={row.ok ? "success" : "destructive"}
                        className="text-[10px]"
                      >
                        {row.badge}
                      </Badge>
                    ) : (
                      <span className="h-4 w-12 animate-pulse rounded-full bg-muted" />
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between border-t bg-muted/35 px-3.5 py-2 text-[11px] text-muted-foreground">
              <span>Live backend probe</span>
              <span className="tabular-nums">
                {dataUpdatedAt
                  ? `Checked ${new Date(dataUpdatedAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    })}`
                  : "Pending"}
              </span>
            </div>
          </PopoverPrimitive.Popup>
        </PopoverPrimitive.Positioner>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
