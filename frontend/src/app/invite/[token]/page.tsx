"use client";

import { Suspense, useEffect, useId, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  LogOut,
  MailWarning,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { AuthLayout } from "@/components/auth/auth-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  api,
  ApiRequestError,
  restoreSessionIfHinted,
} from "@/lib/api-client";
import { useAuthStore } from "@/stores/auth-store";

const acceptRegisterSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters")
    .max(120),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128),
});

type AcceptRegisterValues = z.infer<typeof acceptRegisterSchema>;

function InviteContent() {
  const uid = useId();
  const params = useParams<{ token: string }>();
  const inviteToken = params.token;
  const router = useRouter();
  const queryClient = useQueryClient();

  const {
    token: authToken,
    user,
    hasHydrated,
    sessionChecked,
    setSession,
    setActiveOrgId,
    clearSession,
  } = useAuthStore();
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (hasHydrated && !authToken && !sessionChecked) {
      void restoreSessionIfHinted();
    }
  }, [hasHydrated, authToken, sessionChecked]);

  const previewQuery = useQuery({
    queryKey: ["invitations", inviteToken],
    queryFn: () => api.previewInvitation(inviteToken),
    enabled: Boolean(inviteToken),
    retry: false,
  });

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<AcceptRegisterValues>({
    resolver: zodResolver(acceptRegisterSchema),
    defaultValues: { full_name: "", password: "" },
  });

  const registerMutation = useMutation({
    mutationFn: (values: AcceptRegisterValues) =>
      api.acceptInvitationRegister(inviteToken, values),
    onSuccess: (data) => {
      setSession(data.access_token, data.user);
      toast.success("Account created! Welcome to the workspace.");
      router.replace("/");
    },
    onError: (err) => {
      setServerError(
        err instanceof ApiRequestError
          ? err.message
          : "Unable to accept invitation.",
      );
    },
  });

  const acceptExistingMutation = useMutation({
    mutationFn: () =>
      api.acceptInvitationAuthenticated(authToken!, inviteToken),
    onSuccess: async (joinedOrg) => {
      await queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
      setActiveOrgId(joinedOrg.id);
      toast.success(`Joined "${joinedOrg.name}"`);
      router.replace("/");
    },
    onError: (err) => {
      setServerError(
        err instanceof ApiRequestError
          ? err.message
          : "Unable to accept invitation.",
      );
    },
  });

  const preview = previewQuery.data;
  const isActionable =
    preview && preview.status === "pending" && !preview.is_expired;
  const isSignedIn = hasHydrated && Boolean(authToken && user);
  const emailMatches =
    isSignedIn &&
    preview &&
    user?.email.toLowerCase() === preview.email.toLowerCase();

  if (previewQuery.isLoading) {
    return (
      <Card className="w-full">
        <CardHeader className="space-y-2">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-64" />
        </CardHeader>
        <CardContent className="space-y-3">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (previewQuery.isError || !preview) {
    return (
      <Card className="w-full">
        <CardHeader className="space-y-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-md border border-priority-urgent-border bg-priority-urgent-soft text-priority-urgent">
            <MailWarning className="h-4 w-4" aria-hidden="true" />
          </div>
          <CardTitle className="font-heading text-lg font-semibold tracking-[-0.02em]">
            Invitation unavailable
          </CardTitle>
          <CardDescription>
            This invitation link is invalid or could not be found.
          </CardDescription>
        </CardHeader>
        <CardFooter>
          <Button
            variant="outline"
            className="h-9 w-full"
            nativeButton={false}
            render={<Link href={isSignedIn ? "/" : "/login"} />}
          >
            {isSignedIn ? "Return to Dashboard" : "Go to Sign in"}
          </Button>
        </CardFooter>
      </Card>
    );
  }

  if (!isActionable) {
    return (
      <Card className="w-full">
        <CardHeader className="space-y-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-md border border-status-progress-border bg-status-progress-soft text-status-progress">
            <MailWarning className="h-4 w-4" aria-hidden="true" />
          </div>
          <CardTitle className="font-heading text-lg font-semibold tracking-[-0.02em]">
            Invitation {preview.is_expired ? "expired" : preview.status}
          </CardTitle>
          <CardDescription>
            This invitation to{" "}
            <strong className="text-foreground">
              {preview.organization_name}
            </strong>{" "}
            is no longer active. Ask a workspace admin for a new invite link.
          </CardDescription>
        </CardHeader>
        <CardFooter>
          <Button
            variant="outline"
            className="h-9 w-full"
            nativeButton={false}
            render={<Link href={isSignedIn ? "/" : "/login"} />}
          >
            {isSignedIn ? "Return to Dashboard" : "Go to Sign in"}
          </Button>
        </CardFooter>
      </Card>
    );
  }

  if (isSignedIn) {
    return (
      <Card className="w-full">
        <CardHeader className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="font-heading text-xl font-semibold tracking-[-0.02em]">
              Join {preview.organization_name}
            </CardTitle>
            <Badge variant="secondary" className="rounded-md capitalize">
              {preview.role}
            </Badge>
          </div>
          <CardDescription>
            Invitation sent to{" "}
            <span className="font-medium text-foreground">{preview.email}</span>
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {serverError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-priority-urgent-border bg-priority-urgent-soft p-3 text-xs text-priority-urgent"
            >
              <AlertCircle
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>{serverError}</span>
            </div>
          ) : null}

          {emailMatches ? (
            <p className="text-[13px] leading-relaxed text-muted-foreground">
              Signed in as{" "}
              <span className="font-medium text-foreground">{user?.email}</span>
              . Click below to join this workspace immediately.
            </p>
          ) : (
            <div className="rounded-md border border-status-progress-border bg-status-progress-soft p-3 text-xs text-status-progress">
              You are currently signed in as{" "}
              <strong className="font-semibold">{user?.email}</strong>, but this
              invitation is for{" "}
              <strong className="font-semibold">{preview.email}</strong>.
            </div>
          )}
        </CardContent>

        <CardFooter className="flex flex-col gap-2">
          {emailMatches ? (
            <Button
              className="h-9 w-full"
              disabled={acceptExistingMutation.isPending}
              onClick={() => {
                setServerError(null);
                acceptExistingMutation.mutate();
              }}
            >
              {acceptExistingMutation.isPending ? (
                <>
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Joining workspace...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Accept &amp; Join Workspace
                </>
              )}
            </Button>
          ) : (
            <Button
              variant="outline"
              className="h-9 w-full"
              onClick={() => {
                void api.logout(authToken).catch(() => {});
                clearSession();
                toast.info(
                  "Signed out. Please sign in with the invited email.",
                );
              }}
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sign out &amp; switch account
            </Button>
          )}
        </CardFooter>
      </Card>
    );
  }

  if (preview.user_exists) {
    return (
      <Card className="w-full">
        <CardHeader className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="font-heading text-xl font-semibold tracking-[-0.02em]">
              Join {preview.organization_name}
            </CardTitle>
            <Badge variant="secondary" className="rounded-md capitalize">
              {preview.role}
            </Badge>
          </div>
          <CardDescription>
            An account already exists for{" "}
            <span className="font-medium text-foreground">{preview.email}</span>
            . Sign in to accept this workspace invitation.
          </CardDescription>
        </CardHeader>
        <CardFooter>
          <Button
            className="h-9 w-full"
            nativeButton={false}
            render={<Link href={`/login?redirect=/invite/${inviteToken}`} />}
          >
            Sign in to accept
          </Button>
        </CardFooter>
      </Card>
    );
  }

  return (
    <Card className="w-full">
      <CardHeader className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="font-heading text-xl font-semibold tracking-[-0.02em]">
            Join {preview.organization_name}
          </CardTitle>
          <Badge variant="secondary" className="rounded-md capitalize">
            {preview.role}
          </Badge>
        </div>
        <CardDescription>
          Create your DevDesk account to join this workspace directly—no extra
          workspace setup required.
        </CardDescription>
      </CardHeader>

      <form
        onSubmit={handleSubmit((values) => {
          setServerError(null);
          registerMutation.mutate(values);
        })}
        noValidate
      >
        <CardContent className="space-y-4">
          {serverError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-priority-urgent-border bg-priority-urgent-soft p-3 text-xs text-priority-urgent"
            >
              <AlertCircle
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>{serverError}</span>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor={`${uid}-invited-email`}>Invited email</Label>
            <Input
              id={`${uid}-invited-email`}
              value={preview.email}
              disabled
              readOnly
              className="h-9"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`${uid}-invite-full-name`}>Full name</Label>
            <Input
              id={`${uid}-invite-full-name`}
              autoComplete="name"
              placeholder="Your full name"
              className="h-9"
              aria-invalid={Boolean(errors.full_name)}
              {...register("full_name")}
            />
            {errors.full_name ? (
              <p className="text-xs text-priority-urgent">
                {errors.full_name.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`${uid}-invite-password`}>Create password</Label>
            <PasswordInput
              id={`${uid}-invite-password`}
              autoComplete="new-password"
              placeholder="Minimum 8 characters"
              className="h-9"
              aria-invalid={Boolean(errors.password)}
              {...register("password")}
            />
            {errors.password ? (
              <p className="text-xs text-priority-urgent">
                {errors.password.message}
              </p>
            ) : null}
          </div>
        </CardContent>

        <CardFooter className="pt-2">
          <Button
            type="submit"
            className="h-9 w-full"
            disabled={registerMutation.isPending}
          >
            {registerMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Joining workspace...
              </>
            ) : (
              "Create account & join"
            )}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

export default function InvitePage() {
  return (
    <AuthLayout>
      <Suspense
        fallback={
          <Card className="w-full">
            <CardHeader className="space-y-2">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-4 w-64" />
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </CardContent>
          </Card>
        }
      >
        <InviteContent />
      </Suspense>
    </AuthLayout>
  );
}
