"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  Layers,
  Loader2,
  LogOut,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { ThemeToggle } from "@/components/layout/theme-toggle";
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
    mutationFn: () => api.acceptInvitationAuthenticated(authToken!, inviteToken),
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

  return (
    <>
      {previewQuery.isLoading ? (
        <Card className="w-full max-w-md">
          <CardHeader>
            <Skeleton className="h-6 w-48" />
            <Skeleton className="mt-2 h-4 w-64" />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </CardContent>
        </Card>
      ) : previewQuery.isError || !preview ? (
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Invitation unavailable</CardTitle>
            <CardDescription>
              This invitation link is invalid or could not be found.
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Button
              variant="outline"
              className="w-full"
              nativeButton={false}
              render={<Link href="/login" />}
            >
              Go to Sign in
            </Button>
          </CardFooter>
        </Card>
      ) : !isActionable ? (
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>
              Invitation {preview.is_expired ? "expired" : preview.status}
            </CardTitle>
            <CardDescription>
              This invitation to <strong>{preview.organization_name}</strong> is
              no longer active. Ask a workspace admin for a new invite link.
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Button
              variant="outline"
              className="w-full"
              nativeButton={false}
              render={<Link href="/login" />}
            >
              Go to Sign in
            </Button>
          </CardFooter>
        </Card>
      ) : isSignedIn ? (
        <Card className="w-full max-w-md">
          <CardHeader className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-xl">
                Join {preview.organization_name}
              </CardTitle>
              <Badge variant="secondary" className="capitalize">
                {preview.role}
              </Badge>
            </div>
            <CardDescription>
              Invitation sent to{" "}
              <span className="font-medium text-foreground">
                {preview.email}
              </span>
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {serverError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{serverError}</span>
              </div>
            ) : null}

            {emailMatches ? (
              <p className="text-sm text-muted-foreground">
                Signed in as{" "}
                <span className="font-medium text-foreground">
                  {user?.email}
                </span>
                . Click below to join this workspace immediately.
              </p>
            ) : (
              <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs text-muted-foreground">
                You are currently signed in as{" "}
                <strong className="text-foreground">{user?.email}</strong>, but
                this invitation is for{" "}
                <strong className="text-foreground">{preview.email}</strong>.
              </div>
            )}
          </CardContent>

          <CardFooter className="flex flex-col gap-2">
            {emailMatches ? (
              <Button
                className="w-full"
                disabled={acceptExistingMutation.isPending}
                onClick={() => {
                  setServerError(null);
                  acceptExistingMutation.mutate();
                }}
              >
                {acceptExistingMutation.isPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Joining workspace...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="mr-2 h-4 w-4" />
                    Accept &amp; Join Workspace
                  </>
                )}
              </Button>
            ) : (
              <Button
                variant="outline"
                className="w-full"
                onClick={() => {
                  void api.logout(authToken).catch(() => {});
                  clearSession();
                  toast.info("Signed out. Please sign in with the invited email.");
                }}
              >
                <LogOut className="mr-2 h-4 w-4" />
                Sign out &amp; switch account
              </Button>
            )}
          </CardFooter>
        </Card>
      ) : preview.user_exists ? (
        <Card className="w-full max-w-md">
          <CardHeader className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-xl">
                Join {preview.organization_name}
              </CardTitle>
              <Badge variant="secondary" className="capitalize">
                {preview.role}
              </Badge>
            </div>
            <CardDescription>
              An account already exists for{" "}
              <span className="font-medium text-foreground">
                {preview.email}
              </span>
              . Sign in to accept this workspace invitation.
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Button
              className="w-full"
              nativeButton={false}
              render={
                <Link href={`/login?redirect=/invite/${inviteToken}`} />
              }
            >
              Sign in to accept
            </Button>
          </CardFooter>
        </Card>
      ) : (
        <Card className="w-full max-w-md">
          <CardHeader className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-xl">
                Join {preview.organization_name}
              </CardTitle>
              <Badge variant="secondary" className="capitalize">
                {preview.role}
              </Badge>
            </div>
            <CardDescription>
              Create your DevDesk account to join this workspace directly—no
              extra workspace setup required.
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
                  className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{serverError}</span>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <Label htmlFor="invited-email">Invited email</Label>
                <Input
                  id="invited-email"
                  value={preview.email}
                  disabled
                  readOnly
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="invite-full-name">Full name</Label>
                <Input
                  id="invite-full-name"
                  placeholder="Your full name"
                  {...register("full_name")}
                />
                {errors.full_name ? (
                  <p className="text-xs text-destructive">
                    {errors.full_name.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="invite-password">Create password</Label>
                <Input
                  id="invite-password"
                  type="password"
                  placeholder="Minimum 8 characters"
                  {...register("password")}
                />
                {errors.password ? (
                  <p className="text-xs text-destructive">
                    {errors.password.message}
                  </p>
                ) : null}
              </div>
            </CardContent>

            <CardFooter className="pt-2">
              <Button
                type="submit"
                className="w-full"
                disabled={registerMutation.isPending}
              >
                {registerMutation.isPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Joining workspace...
                  </>
                ) : (
                  "Create account & join"
                )}
              </Button>
            </CardFooter>
          </form>
        </Card>
      )}
    </>
  );
}

export default function InvitePage() {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-background px-4 py-12">
      <div className="absolute top-4 right-4">
        <ThemeToggle />
      </div>

      <div className="mb-6 flex items-center gap-2.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
          <Layers className="h-4 w-4" />
        </div>
        <span className="text-lg font-semibold tracking-tight">DevDesk</span>
      </div>

      <Suspense
        fallback={
          <Card className="w-full max-w-md">
            <CardHeader>
              <Skeleton className="h-6 w-48" />
              <Skeleton className="mt-2 h-4 w-64" />
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </CardContent>
          </Card>
        }
      >
        <InviteContent />
      </Suspense>
    </div>
  );
}
