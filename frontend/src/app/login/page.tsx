"use client";

import { Suspense, useEffect, useId, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { AlertCircle, Loader2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { AuthLayout } from "@/components/auth/auth-layout";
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

const loginSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

type LoginFormValues = z.infer<typeof loginSchema>;

function LoginContent() {
  const uid = useId();
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawRedirect = searchParams.get("redirect");
  const safeRedirect =
    rawRedirect && rawRedirect.startsWith("/") ? rawRedirect : "/";

  const { token, hasHydrated, sessionChecked, setSession } = useAuthStore();
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (hasHydrated && !token && !sessionChecked) {
      void restoreSessionIfHinted();
    }
  }, [hasHydrated, token, sessionChecked]);

  useEffect(() => {
    if (hasHydrated && token) {
      router.replace(safeRedirect);
    }
  }, [hasHydrated, token, router, safeRedirect]);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const loginMutation = useMutation({
    mutationFn: (values: LoginFormValues) => api.login(values),
    onSuccess: (data) => {
      setSession(data.access_token, data.user);
      toast.success(`Welcome back, ${data.user.full_name}`);
      router.replace(safeRedirect);
    },
    onError: (err) => {
      const message =
        err instanceof ApiRequestError
          ? err.message
          : "Unable to sign in. Check that the backend is running.";
      setServerError(message);
    },
  });

  const onSubmit = (values: LoginFormValues) => {
    setServerError(null);
    loginMutation.mutate(values);
  };

  return (
    <Card className="w-full">
      <CardHeader className="space-y-1">
        <CardTitle className="font-heading text-xl font-semibold tracking-[-0.02em]">
          Sign in to DevDesk
        </CardTitle>
        <CardDescription>
          Access your engineering workspaces and knowledge base.
        </CardDescription>
      </CardHeader>

      <form onSubmit={handleSubmit(onSubmit)} noValidate>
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
            <Label htmlFor={`${uid}-email`}>Work email</Label>
            <Input
              id={`${uid}-email`}
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              className="h-9"
              aria-invalid={Boolean(errors.email)}
              {...register("email")}
            />
            {errors.email ? (
              <p className="text-xs text-priority-urgent">
                {errors.email.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`${uid}-password`}>Password</Label>
            <PasswordInput
              id={`${uid}-password`}
              autoComplete="current-password"
              placeholder="••••••••"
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

        <CardFooter className="flex flex-col gap-3 pt-2">
          <Button
            type="submit"
            className="h-9 w-full"
            disabled={loginMutation.isPending}
          >
            {loginMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Signing in...
              </>
            ) : (
              "Sign in"
            )}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <AuthLayout
      footer={
        <p>
          New to DevDesk?{" "}
          <Link
            href="/register"
            className="font-medium text-brand underline underline-offset-4 hover:text-brand-hover"
          >
            Create a workspace
          </Link>
        </p>
      }
    >
      <Suspense
        fallback={
          <Card className="w-full">
            <CardHeader className="space-y-2">
              <Skeleton className="h-6 w-44" />
              <Skeleton className="h-4 w-64" />
            </CardHeader>
            <CardContent className="space-y-4">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </CardContent>
          </Card>
        }
      >
        <LoginContent />
      </Suspense>
    </AuthLayout>
  );
}
