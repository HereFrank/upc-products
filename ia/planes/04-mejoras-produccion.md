# Hoja de Ruta y Auditoría de Paso a Producción

El catálogo actual cumple con todas las historias obligatorias (`HU-01` a `HU-04`), los extras (`HU-E1` a `HU-E3`) y la auditoría E2E en Chromium (`7/7`), priorizando estabilidad probada para una entrega acotada. Este documento registra la auditoría verificada de versiones de dependencias, la ruta incremental de actualización y las mejoras arquitectónicas recomendadas en **Frontend** y **Backend** para operar en producción.

---

## 1. Auditoría de versiones de dependencias (instaladas vs última estable)

Para una prueba técnica acotada se priorizó compatibilidad comprobada entre `NestJS 11`, `Prisma 6`, `Next.js 15` y `TypeScript 5` (evitando fricciones de migración mayor como `prisma.config.ts` o cambios de API en frameworks recién publicados). La siguiente tabla contrasta las versiones especificadas y resueltas en el repositorio frente a la última versión estable (`latest`):

| Paquete | Especificado (`package.json`) | Resuelto (`pnpm-lock.yaml`) | Última estable (`latest`) | Estado y notas de actualización |
|---|---|---|---|---|
| `next` | `^15.5.0` | `15.5.29` (backport) | **`16.5.1`** | **Actualización mayor recomendada.** Next.js 16 estabiliza `cacheComponents: true` (PPR) y exige validar `next.config.ts` y APIs asíncronas de rutas. |
| `react` / `react-dom` | `^19.1.0` | `19.3.1` | **`19.3.1`** | El rango `^19.1.0` ya resuelve `19.3.1` en el lockfile; fijar `^19.3.1` en `apps/web/package.json` para alinear el manifiesto. |
| `@nestjs/core` (y `@nestjs/*` v11) | `^11.1.0` | `11.2.12` (rama legacy v11) | **`12.6.3`** | **Actualización mayor.** Evaluar compatibilidad conjunta con `@nestjs/jwt`, `@nestjs/passport`, `@nestjs/config` y `class-validator`. |
| `prisma` / `@prisma/client` | `^6.16.0` | `6.19.3` | **`7.10.1`** (`@prisma/client` estable) | **Actualización mayor.** `prisma@latest` apunta a `8.0.0-rc.42` (evitar pre-release en producción); Prisma 7 exige migrar `package.json#prisma` a `prisma.config.ts`. |
| `typescript` | `^5.8.3` | `5.9.3` | **`7.0.2`** | **Actualización mayor.** Validar compatibilidad de `ts-jest`, `nest build` y `tsc --noEmit` en `@upc/api` y `@upc/web`. |
| `csv-parse` | `^5.6.0` | `5.6.0` | **`7.0.3`** | **Actualización mayor.** Revisar cambios de tipado y soporte ESM en `apps/api/src/common/import/csv-import.ts`. |
| `tailwindcss` / `@tailwindcss/postcss` | `^4.1.0` | `4.3.5` | **`4.3.5`** | Ya en rama `latest` estable. |
| `bcryptjs` | `^3.0.2` | `3.0.3` | **`3.0.3`** | Ya en rama `latest` estable. |
| `@playwright/test` | `^1.65.0` | `1.65.2` | **`1.65.2`** | Ya en rama `latest` estable. |

### Ruta recomendada de actualización hacia producción

1. **Alinear manifiestos sin ruptura:** actualizar `react`, `react-dom` y `@types/react*` a `^19.3.1` en [`apps/web/package.json`](../../apps/web/package.json) sin impacto en contratos.
2. **Migrar Prisma 6 → `7.10.1`:** introducir `prisma.config.ts` (reemplazando `"prisma": { "seed": ... }` en [`apps/api/package.json`](../../apps/api/package.json)), fijar explícitamente `7.10.1` en lugar del tag `rc` de `prisma@latest`, y re-ejecutar `pnpm db:migrate` + `pnpm db:seed`.
3. **Actualizar toolchain Backend (`@nestjs/*` `12.6.3`, `csv-parse` `7.0.3`, `typescript` `7.0.2`):** validar compilación (`pnpm build:api`), parser RFC 4180 y la suite completa de Jest (`pnpm test`).
4. **Actualizar Frontend (`next` `16.5.1`):** habilitar `cacheComponents: true` en [`apps/web/next.config.ts`](../../apps/web/next.config.ts) y ejecutar la auditoría E2E completa (`pnpm test:e2e`) para validar flujos de sesión, SSR y navegación.

---

## 2. Mejoras de arquitectura Frontend (Next.js + React)

### 2.1 Server Components first + Streaming / PPR

**Estado actual verificado:**
- [`apps/web/next.config.ts`](../../apps/web/next.config.ts) no define `experimental.ppr` ni `cacheComponents: true`.
- [`apps/web/src/app/products/page.tsx`](../../apps/web/src/app/products/page.tsx) envuelve en `<Suspense>` a [`ProductsCatalog`](../../apps/web/src/components/products-catalog.tsx) (`"use client"`), pero **no realiza lectura de datos en el servidor**: el cliente ejecuta **3 `useEffect`** (sincronización del parámetro `saved`, carga inicial de usuario + categorías, y carga paginada de productos).

**Mejora recomendada para producción:**
- Migrar a **Next.js `16.5.1`** habilitando `cacheComponents: true` (PPR estable) para servir el cascarón estático de forma inmediata y hacer streaming de las secciones dinámicas.
- Mover la carga inicial a **React Server Components (RSC)**: resolver la sesión autenticada desde `cookies()` en servidor, precargar el catálogo de categorías y la primera página de productos antes de hidratar, y envolver los bloques dinámicos en límites `<Suspense>` dedicados.
- Reservar la directiva `"use client"` exclusivamente para los nodos con interactividad real (formularios, filtros, modal de confirmación y botones de acción).

### 2.2 Descomposición de `ProductsCatalog` y gestión de estado

**Estado actual verificado:**
- [`apps/web/src/components/products-catalog.tsx`](../../apps/web/src/components/products-catalog.tsx) (619 líneas) concentra **19 `useState`** + `1 useRef` (`subCategoryRequestIdRef` para descartar respuestas obsoletas al cambiar rápido de categoría) y mezcla obtención de datos, filtros, alertas, tabla, paginación y flujo de borrado en un único componente.

> [!IMPORTANT]
> **Criterio arquitectónico:** **TanStack Query y TanStack Table son OPCIONALES, no obligatorios.** Su adopción depende del contexto y la complejidad real del proyecto. Para un catálogo CRUD con filtros y paginación resueltos en el servidor, la **alternativa nativa sin librerías externas (0 dependencias nuevas)** elimina el exceso de `useState` y el radio de re-render sin sumar peso al bundle ni acoplamiento adicional.

#### Alternativa nativa recomendada (0 dependencias nuevas)

1. **URL `searchParams` + Server Components:** mover `search`, `category`, `subCategory` y `page` a la URL (`/products?category=BEB&page=2`). El Server Component ([`apps/web/src/app/products/page.tsx`](../../apps/web/src/app/products/page.tsx)) lee `searchParams`, resuelve el fetch en el servidor y las interacciones desde cliente usan `router.push(...)` para disparar streaming mediante `<Suspense>` sin `useEffect` ni estado duplicado (habilitando además enlaces compartibles, recarga persistente y botón *Atrás* natural).
2. **`useReducer` para transiciones atómicas de UI:** unificar estados acoplados en una máquina de estados explícita —por ejemplo el flujo del modal de borrado `{ status: 'idle' | 'confirming' | 'deleting' | 'error', target, error }`— para evitar renders intermedios y combinaciones inválidas.
3. **Composición por responsabilidad (aislamiento del radio de re-render):** extraer `CatalogFilters`, `ProductsTable`, `CatalogPagination` y mantener [`DeleteConfirmModal`](../../apps/web/src/components/delete-confirm-modal.tsx) y [`AppHeader`](../../apps/web/src/components/app-header.tsx) desacoplados, de modo que tipear en el buscador no re-renderice las filas de la tabla ni la paginación.
4. **Custom hooks + `AbortController` nativo:** encapsular la carga dependiente de subcategorías (`GET /categories/:categoryCode/subcategories`) en un hook dedicado con cancelación estándar mediante `AbortController` / `AbortSignal`, reemplazando el contador manual con `useRef`.

#### Alternativas con librerías (OPCIONALES según complejidad)

| Herramienta (opcional) | Cuándo SÍ conviene adoptarla | Cuándo NO aporta valor (mantener nativo) |
|---|---|---|
| **TanStack Query** (`@tanstack/react-query`) | Varias vistas en cliente comparten caché del mismo recurso, se requieren *optimistic updates*, *polling*, revalidación al enfocar ventana o mutaciones intensivas coordinadas. | Flujo basado en RSC + `searchParams` donde el servidor resuelve los listados y las mutaciones son puntuales. |
| **TanStack Table** (`@tanstack/react-table`) | La tabla exige ordenamiento multi-columna en cliente, redimensionamiento/ocultamiento dinámico de columnas, selección masiva o virtualización de miles de filas. | Tabla HTML semántica tipada con columnas fijas y paginación/búsqueda controlada en servidor. |
| **SWR** (intermedia) | Solo se necesita revalidación y deduplicación liviana de peticiones en cliente sin el footprint completo de TanStack Query. | Ya se resuelve el fetch vía Server Components o no hay fetches repetidos entre componentes hermanos. |
| **Zustand con selectores atómicos** (intermedia) | Múltiples paneles independientes en cliente comparten estado efímero de UI sin prop drilling ni re-renders globales de Context. | El estado pertenece a un único flujo local o ya vive en la URL (`searchParams`) / `useReducer`. |

### 2.3 Resiliencia y seguridad en el Frontend / BFF

- **Fronteras de error y carga por segmento:** incorporar archivos `error.tsx` y `loading.tsx` en `apps/web/src/app/` (especialmente bajo `products/`, `products/[id]/` y `products/new/`) para aislar fallos de red/render y ofrecer recuperación controlada (`reset()`).
- **Defensa CSRF explícita en el BFF:** aunque la cookie `HttpOnly` usa `SameSite=Lax`, los Route Handlers mutables ([`apps/web/src/app/api/auth/login/route.ts`](../../apps/web/src/app/api/auth/login/route.ts), [`apps/web/src/app/api/auth/logout/route.ts`](../../apps/web/src/app/api/auth/logout/route.ts) y `POST`/`PUT`/`PATCH`/`DELETE` en [`apps/web/src/app/api/catalog/[...path]/route.ts`](../../apps/web/src/app/api/catalog/%5B...path%5D/route.ts)) deben validar las cabeceras `Origin` / `Referer` contra el host permitido o exigir token CSRF dedicado.
- **Cabeceras HTTP de seguridad en [`apps/web/next.config.ts`](../../apps/web/next.config.ts):** añadir `headers()` con `Content-Security-Policy`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` y `X-Content-Type-Options: nosniff`.

---

## 3. Mejoras de arquitectura Backend (NestJS + Prisma + PostgreSQL)

### 3.1 Seguridad y ciclo de vida de sesiones

| Área | Situación actual | Mejora para producción |
|---|---|---|
| **Protección contra fuerza bruta** | `POST /auth/login` no aplica límite de intentos por IP o cuenta. | Integrar `@nestjs/throttler` con límite estricto en `/auth/login` (p. ej. 5–10 intentos/minuto) y ventana general para el resto de endpoints. |
| **Cabeceras HTTP en API** | [`apps/api/src/main.ts`](../../apps/api/src/main.ts) configura CORS y `ValidationPipe`, sin cabeceras de endurecimiento. | Registrar `helmet()` en `bootstrap()` para mitigar sniffing, clickjacking y exposición de cabeceras del runtime. |
| **Gestión y revocación de tokens** | [`apps/api/src/auth/jwt.config.ts`](../../apps/api/src/auth/jwt.config.ts) emite un único access token (`JWT_EXPIRES_IN=1h`) sin lista de revocación en servidor. | Implementar **access token de vida corta (5–15 min) + refresh token rotativo** persistido con `jti` en tabla de sesiones (PostgreSQL o Redis), habilitando revocación inmediata en logout, cambio de rol o compromiso de sesión. |

### 3.2 Observabilidad, contratos y cierre ordenado

- **Logging estructurado (`nestjs-pino`):** reemplazar logs de texto plano por JSON estructurado correlacionado en cada línea con `X-Request-Id`, facilitando la ingestión en Datadog, Loki o CloudWatch sin exponer datos sensibles.
- **Contratos OpenAPI / Swagger (`@nestjs/swagger`):** generar especificación OpenAPI automática a partir de los DTOs validados con `class-validator` y controladores (`Auth`, `Products`, `Categories`, `Health`) para consumo de QA e integradores.
- **Apagado ordenado (`enableShutdownHooks`):** invocar `app.enableShutdownHooks()` en [`apps/api/src/main.ts`](../../apps/api/src/main.ts) para drenar conexiones HTTP en curso ante `SIGTERM`/`SIGINT` y garantizar la ejecución determinística de `OnModuleDestroy` en [`PrismaService`](../../apps/api/src/prisma/prisma.service.ts).

### 3.3 Persistencia, escalabilidad y pruebas de integración

- **Migración a `prisma.config.ts`:** mover la configuración `"prisma": { "seed": "tsx prisma/seed.ts" }` fuera de [`apps/api/package.json`](../../apps/api/package.json) hacia `prisma.config.ts`, eliminando el aviso de deprecación y preparando el proyecto para Prisma 7.
- **Paginación por cursor (`keyset pagination`):** actualmente `GET /products` usa `skip` / `take` (`OFFSET`) ordenado por `updatedDate DESC, id DESC` en [`ProductsService`](../../apps/api/src/products/products.service.ts). Para catálogos de cientos de miles o millones de productos, evolucionar a cursor compuesto `(updatedDate, id)` evita escaneos lineales en páginas profundas.
- **Pruebas de integración con PostgreSQL efímero:** complementar las 12 suites Jest actuales (basadas en mocks de `PrismaService` y cobertura E2E en Playwright) con pruebas de integración automatizadas sobre **Testcontainers** o base PostgreSQL efímera en CI para ejercitar restricciones reales (`UNIQUE`, `onDelete: Restrict`, transacciones y búsquedas `ILIKE`).

---

## 4. Checklist resumido de paso a producción

- [ ] Alinear `react`/`react-dom` (`19.3.1`), migrar `prisma` a `7.10.1` (`prisma.config.ts`), `nestjs` a `12.6.3`, `typescript` a `7.0.2` y `next` a `16.5.1`.
- [ ] Habilitar `cacheComponents: true` (PPR) y mover la carga inicial del catálogo a React Server Components con `<Suspense>`.
- [ ] Descomponer `ProductsCatalog` (`19 useState` + `3 useEffect`) con la alternativa nativa recomendada (0 dependencias nuevas: URL `searchParams` + RSC, `useReducer`, subcomponentes por responsabilidad y custom hook con `AbortController`) —reservando TanStack Query, TanStack Table, SWR o Zustand como opciones según complejidad— y agregar `error.tsx`/`loading.tsx`.
- [ ] Proteger el BFF con validación CSRF (`Origin`/`Referer`) y cabeceras HTTP de seguridad en `next.config.ts`.
- [ ] Endurecer NestJS con `@nestjs/throttler`, `helmet()`, refresh tokens rotativos con revocación, `nestjs-pino`, OpenAPI y `app.enableShutdownHooks()`.
- [ ] Sumar pruebas de integración contra PostgreSQL efímero (Testcontainers) en pipeline de CI junto con `pnpm test` y `pnpm test:e2e`.
