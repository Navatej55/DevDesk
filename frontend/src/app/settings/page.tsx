"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  Copy,
  LogOut,
  Mail,
  Moon,
  Palette,
  Sun,
  Trash2,
  User as UserIcon,
  UserPlus,
  Users,
} from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { AppShell } from "@/components/layout/app-shell";
import { getMonogram } from "@/components/layout/navigation-config";
import { PageHeader } from "@/components/layout/page-header";
import { AppSelect, type AppSelectOption } from "@/components/ui/app-select";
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
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorBanner } from "@/components/ui/state-blocks";
import { api, ApiRequestError } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { useThemeStore } from "@/stores/theme-store";
import type { OrganizationMember } from "@/types/api";

type SettingsSection = "general" | "members" | "profile" | "appearance";

const SETTINGS_SECTIONS: ReadonlyArray<{
  id: SettingsSection;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "general",
    label: "General",
    description: "Workspace identity & metadata",
    icon: Building2,
  },
  {
    id: "members",
    label: "Members",
    description: "Access, roles & invitations",
    icon: Users,
  },
  {
    id: "profile",
    label: "Profile",
    description: "Your account information",
    icon: UserIcon,
  },
  {
    id: "appearance",
    label: "Appearance",
    description: "Interface theme preference",
    icon: Palette,
  },
];

const MEMBER_ROLE_OPTIONS: ReadonlyArray<
  AppSelectOption<"member" | "admin" | "owner">
> = [
  { value: "member", label: "Member", description: "Create & manage work" },
  { value: "admin", label: "Admin", description: "Manage projects & invites" },
  { value: "owner", label: "Owner", description: "Full workspace control" },
];

const INVITE_ROLE_OPTIONS: ReadonlyArray<AppSelectOption<"member" | "admin">> =
  [
    { value: "member", label: "Member", description: "Create & manage work" },
    {
      value: "admin",
      label: "Admin",
      description: "Manage projects & invites",
    },
  ];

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
  const uid = useId();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { token, user, activeOrgId, setUser } = useAuthStore();
  const { theme, setTheme } = useThemeStore();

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

  const [activeSection, setActiveSection] =
    useState<SettingsSection>("general");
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

  const pendingInvitations = useMemo(
    () =>
      (invitationsQuery.data ?? []).filter((inv) => inv.status === "pending"),
    [invitationsQuery.data],
  );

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
    <AppShell breadcrumb="Settings" contentWidth="wide">
      <div className="space-y-6">
        <PageHeader
          title="Settings"
          description={
            activeOrg
              ? `Manage workspace configuration, members, and preferences for ${activeOrg.name}.`
              : "Manage your workspace configuration, members, and account profile."
          }
        />

        <div className="grid gap-6 lg:grid-cols-[216px_minmax(0,1fr)]">
          {/* Section Navigation */}
          <nav
            aria-label="Settings sections"
            className="flex gap-1 overflow-x-auto pb-1 lg:sticky lg:top-16 lg:flex-col lg:self-start lg:overflow-visible lg:pb-0"
          >
            {SETTINGS_SECTIONS.map((section) => {
              const Icon = section.icon;
              const isActive = activeSection === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => setActiveSection(section.id)}
                  className={cn(
                    "relative flex shrink-0 items-center gap-2.5 rounded-md px-3 py-2 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring/45 focus-visible:outline-none lg:w-full",
                    isActive
                      ? "bg-accent font-medium text-foreground"
                      : "text-muted-foreground hover:bg-accent/55 hover:text-foreground",
                  )}
                >
                  {isActive ? (
                    <span
                      aria-hidden="true"
                      className="hidden lg:absolute lg:top-1.5 lg:bottom-1.5 lg:left-0 lg:block lg:w-[2.5px] lg:rounded-full lg:bg-brand"
                    />
                  ) : null}
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0",
                      isActive ? "text-brand" : "text-muted-foreground",
                    )}
                    aria-hidden="true"
                  />
                  <span className="min-w-0">
                    <span className="block text-[13px] leading-tight">
                      {section.label}
                    </span>
                    <span className="hidden truncate text-[11px] font-normal text-muted-foreground lg:block">
                      {section.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Active Section Panel */}
          <div className="min-w-0 max-w-3xl space-y-5">
            {activeSection === "general" ? (
              <>
                <Card>
                  <CardHeader>
                    <CardTitle className="text-sm font-semibold">
                      Workspace Identity
                    </CardTitle>
                    <CardDescription>
                      {isAdminOrOwner
                        ? "Update your workspace name or review tenant metadata."
                        : "Organization-scoped tenant metadata (read-only for members)."}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    <form
                      onSubmit={orgForm.handleSubmit((v) =>
                        updateOrgMutation.mutate(v),
                      )}
                      className="space-y-2"
                    >
                      <Label htmlFor={`${uid}-org-name`}>Workspace name</Label>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Input
                          id={`${uid}-org-name`}
                          disabled={!isAdminOrOwner}
                          className="h-9"
                          {...orgForm.register("name")}
                        />
                        <Button
                          type="submit"
                          size="sm"
                          className="h-9 sm:w-24"
                          disabled={
                            !isAdminOrOwner || updateOrgMutation.isPending
                          }
                        >
                          {updateOrgMutation.isPending ? "Saving..." : "Save"}
                        </Button>
                      </div>
                      {orgForm.formState.errors.name ? (
                        <p className="text-xs text-priority-urgent">
                          {orgForm.formState.errors.name.message}
                        </p>
                      ) : null}
                    </form>

                    <dl className="divide-y divide-border rounded-md border border-border bg-surface-sunken/40 text-xs">
                      <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                        <dt className="text-muted-foreground">Slug</dt>
                        <dd className="font-mono text-foreground">
                          {activeOrg?.slug ?? "—"}
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                        <dt className="text-muted-foreground">Your role</dt>
                        <dd>
                          <Badge
                            variant="secondary"
                            className="rounded-md capitalize"
                          >
                            {activeOrg?.role ?? "member"}
                          </Badge>
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                        <dt className="shrink-0 text-muted-foreground">
                          Workspace ID
                        </dt>
                        <dd className="truncate font-mono text-muted-foreground">
                          {activeOrg?.id ?? "—"}
                        </dd>
                      </div>
                    </dl>
                  </CardContent>
                </Card>

                {isOwner ? (
                  <Card className="border-priority-urgent-border/80">
                    <CardHeader>
                      <CardTitle className="text-sm font-semibold text-priority-urgent">
                        Danger Zone
                      </CardTitle>
                      <CardDescription>
                        Irreversible actions scoped strictly to{" "}
                        {activeOrg?.name ?? "this workspace"}.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="flex flex-col items-start justify-between gap-3 rounded-md border border-priority-urgent-border bg-priority-urgent-soft p-3.5 sm:flex-row sm:items-center">
                        <div className="space-y-0.5">
                          <p className="text-[13px] font-medium text-foreground">
                            Delete workspace
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Permanently removes this workspace and all projects,
                            issues, comments, and documents.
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
                          className="shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Delete
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ) : null}
              </>
            ) : null}

            {activeSection === "members" ? (
              <div className="space-y-5">
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between gap-4 space-y-0 border-b border-border pb-4">
                    <div className="space-y-0.5">
                      <CardTitle className="text-sm font-semibold">
                        Workspace Members
                      </CardTitle>
                      <CardDescription>
                        People with access to{" "}
                        {activeOrg?.name ?? "this workspace"}.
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
                        <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                        Invite member
                      </Button>
                    ) : null}
                  </CardHeader>

                  <CardContent className="p-0">
                    {membersQuery.isLoading ? (
                      <div className="space-y-2 p-4">
                        <Skeleton className="h-12 w-full rounded-md" />
                        <Skeleton className="h-12 w-full rounded-md" />
                      </div>
                    ) : membersQuery.isError ? (
                      <div className="p-4">
                        <ErrorBanner
                          message="Unable to load workspace members."
                          onRetry={() => void membersQuery.refetch()}
                        />
                      </div>
                    ) : (membersQuery.data?.length ?? 0) === 0 ? (
                      <div className="p-4">
                        <EmptyState
                          compact
                          icon={Users}
                          title="No members found"
                          description="Invite teammates to collaborate in this workspace."
                        />
                      </div>
                    ) : (
                      <div className="divide-y divide-border">
                        {membersQuery.data?.map((member) => {
                          const isSelf = member.user_id === user?.id;
                          const canRemove =
                            (isAdminOrOwner &&
                              !(member.role === "owner" && !isOwner)) ||
                            isSelf;

                          return (
                            <div
                              key={member.user_id}
                              className="flex flex-col justify-between gap-3 px-4 py-3 sm:flex-row sm:items-center"
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-secondary font-mono text-[11px] font-semibold text-secondary-foreground">
                                  {getMonogram(member.full_name, "?")}
                                </span>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="truncate text-[13px] font-medium text-foreground">
                                      {member.full_name}
                                    </span>
                                    {isSelf ? (
                                      <Badge
                                        variant="outline"
                                        className="h-4 rounded-md px-1.5 text-[10px]"
                                      >
                                        You
                                      </Badge>
                                    ) : null}
                                  </div>
                                  <p className="truncate text-xs text-muted-foreground">
                                    {member.email}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 pl-11 sm:pl-0">
                                {isOwner && !isSelf ? (
                                  <AppSelect<"owner" | "admin" | "member">
                                    ariaLabel={`Role for ${member.full_name}`}
                                    value={
                                      member.role as
                                        | "owner"
                                        | "admin"
                                        | "member"
                                    }
                                    disabled={
                                      updateMemberRoleMutation.isPending
                                    }
                                    onValueChange={(nextRole) => {
                                      if (nextRole !== member.role) {
                                        updateMemberRoleMutation.mutate({
                                          userId: member.user_id,
                                          role: nextRole,
                                        });
                                      }
                                    }}
                                    options={MEMBER_ROLE_OPTIONS}
                                    align="end"
                                  />
                                ) : (
                                  <Badge
                                    variant="secondary"
                                    className="rounded-md capitalize"
                                  >
                                    {member.role}
                                  </Badge>
                                )}

                                {canRemove &&
                                !(isSelf && member.role === "owner") ? (
                                  isSelf ? (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => setMemberToRemove(member)}
                                      className="h-8 text-xs text-muted-foreground hover:text-priority-urgent"
                                    >
                                      <LogOut
                                        className="h-3.5 w-3.5"
                                        aria-hidden="true"
                                      />
                                      Leave
                                    </Button>
                                  ) : (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-sm"
                                      aria-label={`Remove ${member.full_name}`}
                                      onClick={() => setMemberToRemove(member)}
                                      className="text-muted-foreground hover:text-priority-urgent"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  )
                                ) : null}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>

                {isAdminOrOwner ? (
                  <Card>
                    <CardHeader className="border-b border-border pb-3">
                      <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                        <Mail
                          className="h-4 w-4 text-muted-foreground"
                          aria-hidden="true"
                        />
                        Pending Invitations
                      </CardTitle>
                      <CardDescription>
                        Active invite links that have not been accepted or
                        revoked yet.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="p-0">
                      {invitationsQuery.isLoading ? (
                        <div className="p-4">
                          <Skeleton className="h-10 w-full rounded-md" />
                        </div>
                      ) : invitationsQuery.isError ? (
                        <div className="p-4">
                          <ErrorBanner
                            message="Unable to load pending invitations."
                            onRetry={() => void invitationsQuery.refetch()}
                          />
                        </div>
                      ) : pendingInvitations.length === 0 ? (
                        <div className="p-4">
                          <EmptyState
                            compact
                            icon={Mail}
                            title="No pending invitations"
                            description="Invite links you generate will appear here until accepted or revoked."
                          />
                        </div>
                      ) : (
                        <div className="divide-y divide-border">
                          {pendingInvitations.map((inv) => (
                            <div
                              key={inv.id}
                              className="flex flex-col justify-between gap-2 px-4 py-3 sm:flex-row sm:items-center"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="truncate text-[13px] font-medium text-foreground">
                                    {inv.email}
                                  </span>
                                  <Badge
                                    variant="outline"
                                    className="h-4 rounded-md px-1.5 text-[10px] capitalize"
                                  >
                                    {inv.role}
                                  </Badge>
                                </div>
                                <p className="text-xs text-muted-foreground tabular-nums">
                                  Expires{" "}
                                  {new Date(
                                    inv.expires_at,
                                  ).toLocaleDateString()}
                                </p>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() =>
                                    void copyInviteLink(inv.invite_url)
                                  }
                                >
                                  <Copy
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Copy link
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={revokeInviteMutation.isPending}
                                  onClick={() =>
                                    revokeInviteMutation.mutate(inv.id)
                                  }
                                  className="text-muted-foreground hover:text-priority-urgent"
                                >
                                  Revoke
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ) : null}
              </div>
            ) : null}

            {activeSection === "profile" ? (
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm font-semibold">
                    Account Profile
                  </CardTitle>
                  <CardDescription>
                    Update your display name across all DevDesk workspaces.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="flex items-center gap-3 rounded-md border border-border bg-surface-sunken/40 p-3.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-secondary font-mono text-xs font-semibold text-secondary-foreground">
                      {getMonogram(user?.full_name, "DD")}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">
                        {user?.full_name ?? "—"}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {user?.email ?? "—"}
                      </p>
                    </div>
                  </div>

                  <form
                    onSubmit={profileForm.handleSubmit((v) =>
                      updateProfileMutation.mutate(v),
                    )}
                    className="space-y-2"
                  >
                    <Label htmlFor={`${uid}-profile-name`}>Full name</Label>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Input
                        id={`${uid}-profile-name`}
                        className="h-9"
                        {...profileForm.register("full_name")}
                      />
                      <Button
                        type="submit"
                        size="sm"
                        className="h-9 sm:w-24"
                        disabled={updateProfileMutation.isPending}
                      >
                        {updateProfileMutation.isPending ? "Saving..." : "Save"}
                      </Button>
                    </div>
                    {profileForm.formState.errors.full_name ? (
                      <p className="text-xs text-priority-urgent">
                        {profileForm.formState.errors.full_name.message}
                      </p>
                    ) : null}
                  </form>

                  <dl className="divide-y divide-border rounded-md border border-border bg-surface-sunken/40 text-xs">
                    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                      <dt className="text-muted-foreground">Email</dt>
                      <dd className="font-medium text-foreground">
                        {user?.email ?? "—"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                      <dt className="text-muted-foreground">Account status</dt>
                      <dd>
                        <Badge
                          variant={user?.is_active ? "success" : "secondary"}
                          className="rounded-md"
                        >
                          {user?.is_active ? "Active" : "Inactive"}
                        </Badge>
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-4 px-3.5 py-2.5">
                      <dt className="shrink-0 text-muted-foreground">
                        User ID
                      </dt>
                      <dd className="truncate font-mono text-muted-foreground">
                        {user?.id ?? "—"}
                      </dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>
            ) : null}

            {activeSection === "appearance" ? (
              <Card>
                <CardHeader>
                  <CardTitle className="text-sm font-semibold">
                    Appearance
                  </CardTitle>
                  <CardDescription>
                    Choose your preferred interface theme. Saved locally in
                    your browser.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-col items-start justify-between gap-3 rounded-md border border-border bg-surface-sunken/40 p-4 sm:flex-row sm:items-center">
                    <div className="space-y-0.5">
                      <p className="text-[13px] font-medium text-foreground">
                        Color theme
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Switch between Precision Obsidian (dark) and Crisp Paper
                        (light).
                      </p>
                    </div>
                    <SegmentedControl<"dark" | "light">
                      ariaLabel="Select interface theme"
                      value={theme}
                      onValueChange={(next) => setTheme(next)}
                      options={[
                        { value: "dark", label: "Dark", icon: Moon },
                        { value: "light", label: "Light", icon: Sun },
                      ]}
                      size="md"
                    />
                  </div>
                </CardContent>
              </Card>
            ) : null}
          </div>
        </div>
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
                <Label htmlFor={`${uid}-generated-invite-url`}>
                  Shareable invite link
                </Label>
                <div className="flex gap-2">
                  <Input
                    id={`${uid}-generated-invite-url`}
                    value={createdInviteUrl}
                    readOnly
                    className="h-9 font-mono text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    className="h-9 shrink-0"
                    onClick={() => void copyInviteLink(createdInviteUrl)}
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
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
                <Label htmlFor={`${uid}-member-email`}>Teammate email</Label>
                <Input
                  id={`${uid}-member-email`}
                  type="email"
                  placeholder="teammate@company.com"
                  className="h-9"
                  {...addMemberForm.register("email")}
                />
                {addMemberForm.formState.errors.email ? (
                  <p className="text-xs text-priority-urgent">
                    {addMemberForm.formState.errors.email.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={`${uid}-member-role`}>Role</Label>
                <Controller
                  control={addMemberForm.control}
                  name="role"
                  render={({ field }) => (
                    <AppSelect<"member" | "admin">
                      id={`${uid}-member-role`}
                      ariaLabel="Invitation role"
                      value={field.value}
                      onValueChange={field.onChange}
                      options={INVITE_ROLE_OPTIONS}
                      disabled={inviteMemberMutation.isPending}
                      size="md"
                      fullWidth
                      modal
                    />
                  )}
                />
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
