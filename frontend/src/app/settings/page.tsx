"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, LogOut, Mail, Trash2, UserPlus, Users } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiRequestError } from "@/lib/api-client";
import { useAuthStore } from "@/stores/auth-store";
import type { OrganizationMember } from "@/types/api";

const orgNameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Workspace name must be at least 2 characters")
    .max(120),
});

const profileSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(120),
});

const addMemberSchema = z.object({
  email: z.string().email("Enter a valid user email"),
  role: z.enum(["member", "admin"]),
});

export default function SettingsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { token, user, activeOrgId, setUser } = useAuthStore();

  const organizations = user?.organizations ?? [];
  const activeOrg =
    organizations.find((org) => org.id === activeOrgId) ?? organizations[0];

  useEffect(() => {
    if (user && organizations.length === 0) {
      router.replace("/");
    }
  }, [user, organizations.length, router]);

  const isOwner = activeOrg?.role === "owner";
  const isAdminOrOwner =
    activeOrg?.role === "owner" || activeOrg?.role === "admin";

  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [createdInviteUrl, setCreatedInviteUrl] = useState<string | null>(null);
  const [deleteOrgOpen, setDeleteOrgOpen] = useState(false);
  const [memberToRemove, setMemberToRemove] =
    useState<OrganizationMember | null>(null);

  const orgForm = useForm<z.infer<typeof orgNameSchema>>({
    resolver: zodResolver(orgNameSchema),
    defaultValues: { name: activeOrg?.name ?? "" },
  });

  const profileForm = useForm<z.infer<typeof profileSchema>>({
    resolver: zodResolver(profileSchema),
    defaultValues: { full_name: user?.full_name ?? "" },
  });

  const addMemberForm = useForm<z.infer<typeof addMemberSchema>>({
    resolver: zodResolver(addMemberSchema),
    defaultValues: { email: "", role: "member" },
  });

  useEffect(() => {
    if (activeOrg?.name) {
      orgForm.reset({ name: activeOrg.name });
    }
  }, [activeOrg?.id, activeOrg?.name, orgForm]);

  useEffect(() => {
    if (user?.full_name) {
      profileForm.reset({ full_name: user.full_name });
    }
  }, [user?.full_name, profileForm]);

  const membersQuery = useQuery({
    queryKey: ["orgs", activeOrg?.id, "members"],
    queryFn: () => api.listMembers(token!, activeOrg!.id),
    enabled: Boolean(token && activeOrg?.id),
  });

  const invitationsQuery = useQuery({
    queryKey: ["orgs", activeOrg?.id, "invitations"],
    queryFn: () => api.listInvitations(token!, activeOrg!.id),
    enabled: Boolean(token && activeOrg?.id && isAdminOrOwner),
  });

  const updateOrgMutation = useMutation({
    mutationFn: (values: z.infer<typeof orgNameSchema>) =>
      api.updateOrganization(token!, activeOrg!.id, values),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
      toast.success(`Workspace renamed to "${updated.name}"`);
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiRequestError
          ? err.message
          : "Failed to rename workspace",
      );
    },
  });

  const deleteOrgMutation = useMutation({
    mutationFn: async () => {
      const deletedOrgId = activeOrg!.id;
      await api.deleteOrganization(token!, deletedOrgId);
      return deletedOrgId;
    },
    onSuccess: async (deletedOrgId) => {
      queryClient.removeQueries({ queryKey: ["orgs", deletedOrgId] });
      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
      setDeleteOrgOpen(false);
      toast.success("Workspace deleted");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiRequestError
          ? err.message
          : "Failed to delete workspace",
      );
    },
  });

  const updateProfileMutation = useMutation({
    mutationFn: (values: z.infer<typeof profileSchema>) =>
      api.updateProfile(token!, values),
    onSuccess: (updatedUser) => {
      setUser(updatedUser);
      toast.success("Profile updated");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiRequestError
          ? err.message
          : "Failed to update profile",
      );
    },
  });

  const inviteMemberMutation = useMutation({
    mutationFn: (values: z.infer<typeof addMemberSchema>) =>
      api.createInvitation(token!, activeOrg!.id, values),
    onSuccess: async (invitation) => {
      await queryClient.invalidateQueries({
        queryKey: ["orgs", activeOrg?.id, "invitations"],
      });
      addMemberForm.reset({ email: "", role: "member" });
      setCreatedInviteUrl(invitation.invite_url);
      toast.success(`Invitation created for ${invitation.email}`);
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiRequestError
          ? err.message
          : "Failed to create invitation",
      );
    },
  });

  const revokeInviteMutation = useMutation({
    mutationFn: (invitationId: string) =>
      api.revokeInvitation(token!, activeOrg!.id, invitationId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["orgs", activeOrg?.id, "invitations"],
      });
      toast.success("Invitation revoked");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiRequestError
          ? err.message
          : "Failed to revoke invitation",
      );
    },
  });

  const copyInviteLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Invite link copied to clipboard");
    } catch {
      toast.error("Could not copy automatically. Please copy the link manually.");
    }
  };

  const updateMemberRoleMutation = useMutation({
    mutationFn: ({
      userId,
      role,
    }: {
      userId: string;
      role: "owner" | "admin" | "member";
    }) => api.updateMemberRole(token!, activeOrg!.id, userId, { role }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["orgs", activeOrg?.id, "members"],
      });
      toast.success("Member role updated");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiRequestError
          ? err.message
          : "Failed to update member role",
      );
    },
  });

  const removeMemberMutation = useMutation({
    mutationFn: (userId: string) =>
      api.removeMember(token!, activeOrg!.id, userId),
    onSuccess: async (_data, removedUserId) => {
      const leftSelf = removedUserId === user?.id;
      await queryClient.invalidateQueries({
        queryKey: ["orgs", activeOrg?.id, "members"],
      });
      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
      setMemberToRemove(null);
      toast.success(
        leftSelf ? `Left "${activeOrg?.name}"` : "Member removed",
      );
      if (leftSelf && organizations.length <= 1) {
        router.replace("/");
      }
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiRequestError
          ? err.message
          : "Failed to remove member",
      );
    },
  });

  return (
    <AppShell breadcrumb="Settings">
      <div className="space-y-6">
        <PageHeader
          title="Settings"
          description="Manage your workspace configuration, members, and account profile"
        />

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Active Workspace</CardTitle>
              <CardDescription>
                {isAdminOrOwner
                  ? "Update your workspace name or review tenant metadata"
                  : "Organization-scoped tenant metadata (read-only for members)"}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                onSubmit={orgForm.handleSubmit((v) =>
                  updateOrgMutation.mutate(v),
                )}
                className="space-y-3"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="org-name">Workspace name</Label>
                  <div className="flex gap-2">
                    <Input
                      id="org-name"
                      disabled={!isAdminOrOwner}
                      {...orgForm.register("name")}
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={
                        !isAdminOrOwner || updateOrgMutation.isPending
                      }
                    >
                      {updateOrgMutation.isPending ? "Saving..." : "Save"}
                    </Button>
                  </div>
                  {orgForm.formState.errors.name ? (
                    <p className="text-xs text-destructive">
                      {orgForm.formState.errors.name.message}
                    </p>
                  ) : null}
                </div>
              </form>

              <div className="space-y-2.5 pt-2 text-sm">
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground">Slug</span>
                  <span className="font-mono text-xs">
                    {activeOrg?.slug ?? "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground">Your role</span>
                  <Badge variant="secondary" className="capitalize">
                    {activeOrg?.role ?? "member"}
                  </Badge>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-muted-foreground">Workspace ID</span>
                  <span className="truncate font-mono text-xs text-muted-foreground">
                    {activeOrg?.id ?? "—"}
                  </span>
                </div>
              </div>

              {isOwner ? (
                <div className="flex items-center justify-between rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                  <div>
                    <p className="text-xs font-medium text-destructive">
                      Delete workspace
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Permanently deletes this workspace and its data.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={organizations.length <= 1}
                    title={
                      organizations.length <= 1
                        ? "Create another workspace before deleting your only workspace"
                        : "Delete workspace"
                    }
                    onClick={() => setDeleteOrgOpen(true)}
                  >
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                    Delete
                  </Button>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Account Profile</CardTitle>
              <CardDescription>
                Update your display name across DevDesk workspaces
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form
                onSubmit={profileForm.handleSubmit((v) =>
                  updateProfileMutation.mutate(v),
                )}
                className="space-y-3"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="profile-name">Full name</Label>
                  <div className="flex gap-2">
                    <Input
                      id="profile-name"
                      {...profileForm.register("full_name")}
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={updateProfileMutation.isPending}
                    >
                      {updateProfileMutation.isPending ? "Saving..." : "Save"}
                    </Button>
                  </div>
                  {profileForm.formState.errors.full_name ? (
                    <p className="text-xs text-destructive">
                      {profileForm.formState.errors.full_name.message}
                    </p>
                  ) : null}
                </div>
              </form>

              <div className="space-y-2.5 pt-2 text-sm">
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground">Email</span>
                  <span className="font-medium">{user?.email ?? "—"}</span>
                </div>
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-muted-foreground">Status</span>
                  <Badge variant="secondary">
                    {user?.is_active ? "Active" : "Inactive"}
                  </Badge>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-muted-foreground">User ID</span>
                  <span className="truncate font-mono text-xs text-muted-foreground">
                    {user?.id ?? "—"}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Workspace Members */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2 text-base">
                <Users className="h-4 w-4 text-muted-foreground" />
                Workspace Members
              </CardTitle>
              <CardDescription>
                People with access to {activeOrg?.name ?? "this workspace"}
              </CardDescription>
            </div>
            {isAdminOrOwner ? (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setCreatedInviteUrl(null);
                  setAddMemberOpen(true);
                }}
              >
                <UserPlus className="mr-1.5 h-3.5 w-3.5" />
                Invite member
              </Button>
            ) : null}
          </CardHeader>

          <CardContent className="space-y-2">
            {membersQuery.isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : membersQuery.isError ? (
              <p className="text-sm text-destructive">
                Unable to load workspace members.
              </p>
            ) : (membersQuery.data?.length ?? 0) === 0 ? (
              <p className="text-sm text-muted-foreground">No members found.</p>
            ) : (
              membersQuery.data?.map((member) => {
                const isSelf = member.user_id === user?.id;
                const canRemove =
                  (isAdminOrOwner &&
                    !(member.role === "owner" && !isOwner)) ||
                  isSelf;

                return (
                  <div
                    key={member.user_id}
                    className="flex flex-col justify-between gap-3 rounded-lg border px-3.5 py-2.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium">
                          {member.full_name}
                        </span>
                        {isSelf ? (
                          <Badge variant="outline" className="text-[10px]">
                            You
                          </Badge>
                        ) : null}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {member.email}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {isOwner && !isSelf ? (
                        <select
                          aria-label={`Role for ${member.full_name}`}
                          value={member.role}
                          disabled={updateMemberRoleMutation.isPending}
                          onChange={(e) =>
                            updateMemberRoleMutation.mutate({
                              userId: member.user_id,
                              role: e.target.value as
                                | "owner"
                                | "admin"
                                | "member",
                            })
                          }
                          className="h-8 rounded-md border bg-background px-2 text-xs capitalize focus:ring-1 focus:ring-ring focus:outline-none"
                        >
                          <option value="member">Member</option>
                          <option value="admin">Admin</option>
                          <option value="owner">Owner</option>
                        </select>
                      ) : (
                        <Badge variant="secondary" className="capitalize">
                          {member.role}
                        </Badge>
                      )}

                      {canRemove && !(isSelf && member.role === "owner") ? (
                        isSelf ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setMemberToRemove(member)}
                            className="h-8 text-xs text-muted-foreground hover:text-destructive"
                          >
                            <LogOut className="mr-1.5 h-3 w-3" />
                            Leave
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove ${member.full_name}`}
                            onClick={() => setMemberToRemove(member)}
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )
                      ) : null}
                    </div>
                  </div>
                );
              })
            )}

            {isAdminOrOwner &&
            (invitationsQuery.data?.filter((inv) => inv.status === "pending")
              .length ?? 0) > 0 ? (
              <div className="space-y-2 pt-4">
                <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Mail className="h-3.5 w-3.5" />
                  Pending Invitations
                </p>
                {invitationsQuery.data
                  ?.filter((inv) => inv.status === "pending")
                  .map((inv) => (
                    <div
                      key={inv.id}
                      className="flex flex-col justify-between gap-2 rounded-lg border border-dashed px-3.5 py-2.5 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium">
                            {inv.email}
                          </span>
                          <Badge variant="outline" className="text-[10px] capitalize">
                            {inv.role}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Expires{" "}
                          {new Date(inv.expires_at).toLocaleDateString()}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => void copyInviteLink(inv.invite_url)}
                        >
                          <Copy className="mr-1.5 h-3 w-3" />
                          Copy link
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={revokeInviteMutation.isPending}
                          onClick={() => revokeInviteMutation.mutate(inv.id)}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          Revoke
                        </Button>
                      </div>
                    </div>
                  ))}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {/* Invite Member Dialog */}
      <Dialog
        open={addMemberOpen}
        onOpenChange={(open) => {
          setAddMemberOpen(open);
          if (!open) setCreatedInviteUrl(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Invite Member</DialogTitle>
            <DialogDescription>
              Generate an invitation link for a teammate—works whether or not
              they already have a DevDesk account.
            </DialogDescription>
          </DialogHeader>

          {createdInviteUrl ? (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="generated-invite-url">
                  Shareable invite link
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="generated-invite-url"
                    value={createdInviteUrl}
                    readOnly
                    className="font-mono text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void copyInviteLink(createdInviteUrl)}
                  >
                    <Copy className="mr-1.5 h-3.5 w-3.5" />
                    Copy
                  </Button>
                </div>
              </div>
              <DialogFooter>
                <Button
                  type="button"
                  onClick={() => {
                    setCreatedInviteUrl(null);
                    setAddMemberOpen(false);
                  }}
                >
                  Done
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <form
              onSubmit={addMemberForm.handleSubmit((v) =>
                inviteMemberMutation.mutate(v),
              )}
              className="space-y-4"
            >
              <div className="space-y-1.5">
                <Label htmlFor="member-email">Teammate email</Label>
                <Input
                  id="member-email"
                  type="email"
                  placeholder="teammate@company.com"
                  {...addMemberForm.register("email")}
                />
                {addMemberForm.formState.errors.email ? (
                  <p className="text-xs text-destructive">
                    {addMemberForm.formState.errors.email.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="member-role">Role</Label>
                <select
                  id="member-role"
                  {...addMemberForm.register("role")}
                  className="flex h-9 w-full rounded-md border bg-background px-3 text-sm focus:ring-1 focus:ring-ring focus:outline-none"
                >
                  <option value="member">Member</option>
                  <option value="admin">Admin</option>
                </select>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setAddMemberOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={inviteMemberMutation.isPending}>
                  {inviteMemberMutation.isPending
                    ? "Creating link..."
                    : "Create invite link"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Workspace Confirmation Dialog */}
      <Dialog open={deleteOrgOpen} onOpenChange={setDeleteOrgOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete &ldquo;{activeOrg?.name}&rdquo;?</DialogTitle>
            <DialogDescription>
              This action permanently deletes the workspace and all associated
              projects, issues, comments, and documents.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteOrgOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteOrgMutation.isPending}
              onClick={() => deleteOrgMutation.mutate()}
            >
              {deleteOrgMutation.isPending ? "Deleting..." : "Delete workspace"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Remove Member / Leave Workspace Confirmation Dialog */}
      <Dialog
        open={Boolean(memberToRemove)}
        onOpenChange={(open) => {
          if (!open) setMemberToRemove(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {memberToRemove?.user_id === user?.id
                ? `Leave "${activeOrg?.name}"?`
                : `Remove ${memberToRemove?.full_name} from workspace?`}
            </DialogTitle>
            <DialogDescription>
              {memberToRemove?.user_id === user?.id
                ? "You will lose access to this workspace unless an admin invites you again."
                : `They will lose access to ${activeOrg?.name} immediately.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setMemberToRemove(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={removeMemberMutation.isPending}
              onClick={() => {
                if (memberToRemove) {
                  removeMemberMutation.mutate(memberToRemove.user_id);
                }
              }}
            >
              {removeMemberMutation.isPending
                ? memberToRemove?.user_id === user?.id
                  ? "Leaving..."
                  : "Removing..."
                : memberToRemove?.user_id === user?.id
                  ? "Leave workspace"
                  : "Remove member"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
