"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Mail, X } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api, ApiRequestError } from "@/lib/api-client";
import { useAuthStore } from "@/stores/auth-store";

export function PendingInvitations() {
  const queryClient = useQueryClient();
  const { token, setActiveOrgId } = useAuthStore();

  const pendingQuery = useQuery({
    queryKey: ["invitations", "pending", token],
    queryFn: () => api.listMyPendingInvitations(token!),
    enabled: Boolean(token),
  });

  const acceptMutation = useMutation({
    mutationFn: (inviteToken: string) =>
      api.acceptInvitationAuthenticated(token!, inviteToken),
    onSuccess: async (joinedOrg) => {
      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
      await queryClient.invalidateQueries({
        queryKey: ["invitations", "pending"],
      });
      setActiveOrgId(joinedOrg.id);
      toast.success(`Joined "${joinedOrg.name}"`);
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiRequestError
          ? err.message
          : "Failed to accept invitation",
      );
    },
  });

  const declineMutation = useMutation({
    mutationFn: (inviteToken: string) =>
      api.declineInvitation(token!, inviteToken),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["invitations", "pending"],
      });
      toast.success("Invitation declined");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiRequestError
          ? err.message
          : "Failed to decline invitation",
      );
    },
  });

  const invitations = pendingQuery.data ?? [];
  if (invitations.length === 0) {
    return null;
  }

  const isMutating = acceptMutation.isPending || declineMutation.isPending;

  return (
    <Card className="border-brand-border bg-brand-soft/60">
      <CardContent className="space-y-3 p-4">
        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <Mail className="h-3.5 w-3.5 text-brand" />
          <span>
            Pending Workspace Invitation{invitations.length > 1 ? "s" : ""}
          </span>
        </div>

        <div className="space-y-2">
          {invitations.map((inv) => (
            <div
              key={inv.id}
              className="flex flex-col justify-between gap-3 rounded-lg border bg-card px-4 py-3 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">
                    You were invited to join{" "}
                    <strong>{inv.organization_name}</strong>
                  </span>
                  <Badge variant="secondary" className="text-[10px] capitalize">
                    {inv.role}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  Expires {new Date(inv.expires_at).toLocaleDateString()}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={isMutating}
                  onClick={() => acceptMutation.mutate(inv.token)}
                >
                  <Check className="mr-1.5 h-3.5 w-3.5" />
                  Accept
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isMutating}
                  onClick={() => declineMutation.mutate(inv.token)}
                >
                  <X className="mr-1.5 h-3.5 w-3.5" />
                  Decline
                </Button>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
