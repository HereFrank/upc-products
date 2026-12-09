export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center px-6 py-16">
      <section className="rounded-2xl border border-border bg-surface-card p-8 shadow-sm">
        <div className="mb-4 inline-flex items-center rounded-full bg-surface-muted px-3 py-1 text-xs font-semibold uppercase tracking-wide text-brand">
          Fase 0 · Entorno inicializado
        </div>

        <h1 className="text-3xl font-bold tracking-tight text-ink">
          Catálogo de Productos UPC
        </h1>

        <p className="mt-3 text-base leading-relaxed text-ink-muted">
          Estructura base del frontend con Next.js (App Router), React 19 y
          Tailwind CSS 4 lista para incorporar la autenticación de servidor y
          las vistas del catálogo en la siguiente fase.
        </p>

        <dl className="mt-8 grid grid-cols-1 gap-4 border-t border-border pt-6 sm:grid-cols-2">
          <div className="rounded-xl bg-surface-muted p-4">
            <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
              Puerto del frontend
            </dt>
            <dd className="mt-1 font-mono text-sm font-semibold text-ink">
              3001
            </dd>
          </div>

          <div className="rounded-xl bg-surface-muted p-4">
            <dt className="text-xs font-medium uppercase tracking-wide text-ink-muted">
              Estado del módulo
            </dt>
            <dd className="mt-1 text-sm font-semibold text-ink">
              Listo para Fase 1 (BFF y catálogo)
            </dd>
          </div>
        </dl>
      </section>
    </main>
  );
}
