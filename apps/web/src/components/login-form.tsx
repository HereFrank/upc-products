"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ApiClientError, loginRequest } from "@/lib/api-client";

export function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage("Ingresa tu correo electrónico y contraseña.");
      return;
    }

    setIsSubmitting(true);

    try {
      await loginRequest(trimmedEmail, password);
      router.replace("/products");
      router.refresh();
    } catch (error: unknown) {
      if (error instanceof ApiClientError) {
        if (error.statusCode === 401) {
          setErrorMessage(
            "Credenciales inválidas. Verifica tu correo electrónico y contraseña.",
          );
        } else {
          setErrorMessage(error.messages[0] ?? "No se pudo iniciar sesión.");
        }
      } else {
        setErrorMessage(
          "No fue posible comunicarse con el servidor. Intenta nuevamente.",
        );
      }
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900"
        >
          {errorMessage}
        </div>
      )}

      <div>
        <label
          htmlFor="login-email"
          className="block text-sm font-semibold text-ink"
        >
          Correo electrónico <span aria-hidden="true">*</span>
        </label>
        <input
          id="login-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          aria-required="true"
          aria-invalid={Boolean(errorMessage)}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="usuario@upc.local"
          className="mt-1.5 block w-full rounded-lg border border-border bg-surface-card px-3.5 py-2.5 text-sm text-ink placeholder:text-slate-400 focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand"
        />
      </div>

      <div>
        <label
          htmlFor="login-password"
          className="block text-sm font-semibold text-ink"
        >
          Contraseña <span aria-hidden="true">*</span>
        </label>
        <div className="relative mt-1.5">
          <input
            id="login-password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            aria-required="true"
            aria-invalid={Boolean(errorMessage)}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="••••••••"
            className="block w-full rounded-lg border border-border bg-surface-card py-2.5 pr-24 pl-3.5 text-sm text-ink placeholder:text-slate-400 focus:border-brand focus:outline-2 focus:outline-offset-0 focus:outline-brand"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={
              showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
            }
            className="absolute inset-y-1 right-1 rounded-md px-2.5 text-xs font-semibold text-ink-muted hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand"
          >
            {showPassword ? "Ocultar" : "Mostrar"}
          </button>
        </div>
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className="flex w-full items-center justify-center rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-brand-foreground shadow-sm transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isSubmitting ? "Iniciando sesión..." : "Iniciar sesión"}
      </button>
    </form>
  );
}
