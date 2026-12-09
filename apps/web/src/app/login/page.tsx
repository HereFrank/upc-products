import type { Metadata } from "next";
import { LoginForm } from "@/components/login-form";

export const metadata: Metadata = {
  title: "Iniciar sesión · Catálogo de Productos UPC",
};

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-surface px-4 py-12 sm:px-6">
      <section className="w-full max-w-md rounded-2xl border border-border bg-surface-card p-8 shadow-sm">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand font-mono text-xs font-bold tracking-tight text-brand-foreground"
          >
            UPC
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand">
              Acceso al catálogo
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              Iniciar sesión
            </h1>
          </div>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-ink-muted">
          Ingresa tus credenciales para consultar o administrar los productos
          del catálogo UPC.
        </p>

        <LoginForm />
      </section>
    </main>
  );
}
