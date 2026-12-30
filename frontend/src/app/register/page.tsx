"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
import {
  api,
  ApiRequestError,
  restoreSessionIfHinted,
} from "@/lib/api-client";
import { useAuthStore } from "@/stores/auth-store";

const registerSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters"),
  organization_name: z
    .string()
    .trim()
    .min(2, "Workspace name must be at least 2 characters"),
  email: z.string().email("Enter a valid email address"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password must be under 128 characters"),
});

type RegisterFormValues = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const uid = useId();
  const router = useRouter();
  const { token, hasHydrated, sessionChecked, setSession } = useAuthStore();
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (hasHydrated && !token && !sessionChecked) {
      void restoreSessionIfHinted();
    }
  }, [hasHydrated, token, sessionChecked]);

  useEffect(() => {
    if (hasHydrated && token) {
      router.replace("/");
    }
  }, [hasHydrated, token, router]);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      full_name: "",
      organization_name: "",
      email: "",
      password: "",
    },
  });

  const registerMutation = useMutation({
    mutationFn: (values: RegisterFormValues) => api.register(values),
    onSuccess: (data) => {
      setSession(data.access_token, data.user);
      toast.success("Account and workspace created");
      router.replace("/");
    },
    onError: (err) => {
      const message =
        err instanceof ApiRequestError
          ? err.message
          : "Unable to create account. Check that the backend is running.";
      setServerError(message);
    },
  });

  const onSubmit = (values: RegisterFormValues) => {
    setServerError(null);
    registerMutation.mutate(values);
  };

  return (
    <AuthLayout
      footer={
        <p>
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-medium text-brand underline underline-offset-4 hover:text-brand-hover"
          >
            Sign in
          </Link>
        </p>
      }
    >
      <Card className="w-full">
        <CardHeader className="space-y-1">
          <CardTitle className="font-heading text-xl font-semibold tracking-[-0.02em]">
            Create your workspace
          </CardTitle>
          <CardDescription>
            Set up your DevDesk account and initial organization.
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
              <Label htmlFor={`${uid}-full-name`}>Full name</Label>
              <Input
                id={`${uid}-full-name`}
                autoComplete="name"
                placeholder="Aarav Sharma"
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
              <Label htmlFor={`${uid}-org-name`}>Workspace name</Label>
              <Input
                id={`${uid}-org-name`}
                placeholder="Acme Engineering"
                className="h-9"
                aria-invalid={Boolean(errors.organization_name)}
                {...register("organization_name")}
              />
              {errors.organization_name ? (
                <p className="text-xs text-priority-urgent">
                  {errors.organization_name.message}
                </p>
              ) : null}
            </div>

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

          <CardFooter className="flex flex-col gap-3 pt-2">
            <Button
              type="submit"
              className="h-9 w-full"
              disabled={registerMutation.isPending}
            >
              {registerMutation.isPending ? (
                <>
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Creating workspace...
                </>
              ) : (
                "Create workspace"
              )}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </AuthLayout>
  );
}
