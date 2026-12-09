"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { logoutRequest } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { USER_ROLE, type AuthUser } from "@/lib/types";

interface AppHeaderProps {
  user: AuthUser | null;
}

export function AppHeader({ user }: AppHeaderProps) {
  const router = useRouter();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const isAdmin = user?.role === USER_ROLE.ADMIN;

  async function handleLogout(): Promise<void> {
    if (isLoggingOut) {
      return;
    }

    setIsLoggingOut(true);
    try {
      await logoutRequest();
    } catch {
      // Redirect to login even if the logout endpoint encounters a transient error.
    } finally {
      router.replace("/login");
      router.refresh();
    }
  }

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-brand focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-brand-foreground focus:shadow-md"
      >
        Saltar al contenido principal
      </a>

      <header className="border-b border-border bg-surface-card">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Link
              href="/products"
              className="flex items-center gap-2.5 rounded-lg text-ink transition-colors hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              <span
                aria-hidden="true"
                className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand font-mono text-xs font-bold tracking-tight text-brand-foreground"
              >
                UPC
              </span>
              <span className="text-lg font-bold tracking-tight">
                Catálogo de Productos UPC
              </span>
            </Link>
          </div>

          {user ? (
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 text-sm">
                <span className="font-medium text-ink">{user.email}</span>
                <span
                  className={cn(
                    "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
                    isAdmin
                      ? "bg-teal-100 text-teal-900"
                      : "bg-amber-100 text-amber-900",
                  )}
                >
                  {isAdmin ? "Administrador" : "Manager — Solo lectura"}
                </span>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                disabled={isLoggingOut}
                className="inline-flex items-center justify-center rounded-lg border border-border bg-surface-card px-3.5 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isLoggingOut ? "Cerrando sesión..." : "Cerrar sesión"}
              </button>
            </div>
          ) : (
            <div className="h-9 w-48 animate-pulse rounded-lg bg-surface-muted" />
          )}
        </div>
      </header>
    </>
  );
}
