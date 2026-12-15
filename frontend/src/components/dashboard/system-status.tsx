"use client";

import { useQuery } from "@tanstack/react-query";
import { Activity, Database, RefreshCw, Server } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api-client";
import { env } from "@/lib/env";

export function SystemStatus() {
  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: ["system", "health"],
    queryFn: api.health,
    staleTime: 30_000,
  });

  const apiHealthy = Boolean(data) && !isError;
  const dbConnected = data?.database === "connected";
  const redisConnected = data?.redis === "connected";

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0 pb-4">
        <div className="space-y-1">
          <CardTitle className="text-base">System Connectivity</CardTitle>
          <CardDescription>
            Live health probe against{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
              {env.apiUrl}/health
            </code>
          </CardDescription>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          <RefreshCw
            className={`mr-1.5 h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`}
          />
          Refresh
        </Button>
      </CardHeader>

      <CardContent className="grid gap-3 sm:grid-cols-3">
        <div className="flex items-center justify-between rounded-lg border p-3.5">
          <div className="flex items-center gap-3">
            <Activity className="h-4 w-4 text-muted-foreground" />
            <div>
              <p className="text-xs text-muted-foreground">FastAPI Backend</p>
              {isLoading ? (
                <Skeleton className="mt-1 h-4 w-24" />
              ) : (
                <p className="text-sm font-medium">
                  {apiHealthy
                    ? `${data?.status.toUpperCase()} (${data?.environment})`
                    : "Offline"}
                </p>
              )}
            </div>
          </div>
          {!isLoading ? (
            <Badge variant={apiHealthy ? "secondary" : "destructive"}>
              {apiHealthy ? "Online" : "Unreachable"}
            </Badge>
          ) : null}
        </div>

        <div className="flex items-center justify-between rounded-lg border p-3.5">
          <div className="flex items-center gap-3">
            <Database className="h-4 w-4 text-muted-foreground" />
            <div>
              <p className="text-xs text-muted-foreground">
                PostgreSQL (pgvector)
              </p>
              {isLoading ? (
                <Skeleton className="mt-1 h-4 w-24" />
              ) : (
                <p className="text-sm font-medium">
                  {isError
                    ? "Unknown"
                    : dbConnected
                      ? "Connected"
                      : "Disconnected"}
                </p>
              )}
            </div>
          </div>
          {!isLoading ? (
            <Badge variant={dbConnected ? "secondary" : "destructive"}>
              {dbConnected ? "Healthy" : "Check DB"}
            </Badge>
          ) : null}
        </div>

        <div className="flex items-center justify-between rounded-lg border p-3.5">
          <div className="flex items-center gap-3">
            <Server className="h-4 w-4 text-muted-foreground" />
            <div>
              <p className="text-xs text-muted-foreground">Redis Cache</p>
              {isLoading ? (
                <Skeleton className="mt-1 h-4 w-24" />
              ) : (
                <p className="text-sm font-medium">
                  {isError
                    ? "Unknown"
                    : redisConnected
                      ? "Connected"
                      : "Disconnected"}
                </p>
              )}
            </div>
          </div>
          {!isLoading ? (
            <Badge variant={redisConnected ? "secondary" : "destructive"}>
              {redisConnected ? "Healthy" : "Check Redis"}
            </Badge>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
