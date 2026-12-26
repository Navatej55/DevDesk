"use client";

import Link from "next/link";

import { DevDeskLogo } from "@/components/brand/devdesk-logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";

interface AuthLayoutProps {
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function AuthLayout({ children, footer }: AuthLayoutProps) {
  return (
    <div className="relative flex min-h-dvh flex-col bg-background text-foreground">
      {/* Subtle architectural hairline header */}
      <header className="flex h-14 items-center justify-between border-b border-border/70 px-4 sm:px-6">
        <Link
          href="/login"
          className="inline-flex items-center rounded-md focus-visible:ring-2 focus-visible:ring-ring/45 focus-visible:outline-none"
        >
          <DevDeskLogo size="md" showWordmark />
        </Link>
        <ThemeToggle />
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-4 py-10 sm:py-14">
        <div className="w-full max-w-[400px] space-y-6">
          {children}
          {footer ? (
            <div className="text-center text-xs text-muted-foreground">
              {footer}
            </div>
          ) : null}
        </div>
      </main>

      <footer className="py-4 text-center text-[11px] text-muted-foreground/80">
        DevDesk · Engineering workspace &amp; knowledge platform
      </footer>
    </div>
  );
}
