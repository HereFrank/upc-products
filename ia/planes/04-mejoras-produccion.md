# Hoja de Ruta y Auditoría de Paso a Producción

El catálogo actual cumple con todas las historias obligatorias (`HU-01` a `HU-04`), los extras (`HU-E1` a `HU-E3`) y la auditoría E2E en Chromium (`7/7`), priorizando estabilidad probada para una entrega acotada. Este documento registra la auditoría verificada de versiones de dependencias, la ruta incremental de actualización y los hallazgos de rendimiento, seguridad y despliegue recomendados en **Frontend**, **Backend/Base de datos** y **Contenedores (Docker / Compose)** para operar en producción.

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

### 2.1 Server Components first, Streaming / PPR y eliminación de waterfalls

**Estado actual verificado:**
- [`apps/web/next.config.ts`](../../apps/web/next.config.ts) no define `experimental.ppr` ni `cacheComponents: true`.
- [`apps/web/src/app/products/page.tsx`](../../apps/web/src/app/products/page.tsx) envuelve en `<Suspense>` a [`ProductsCatalog`](../../apps/web/src/components/products-catalog.tsx) (`"use client"`), pero **no realiza lectura de datos en el servidor**: el cliente ejecuta **3 `useEffect`** (sincronización del parámetro `saved`, carga inicial de usuario + categorías, y carga paginada de productos).
- **Waterfalls secuenciales en detalle y edición (`Warning`):**
  - En [`apps/web/src/components/product-detail.tsx`](../../apps/web/src/components/product-detail.tsx), `loadDetail()` ejecuta `await getCurrentUser()` y luego `await getProduct(productId)` en secuencia dentro de `useEffect`, en lugar de paralelizarlos con `Promise.all` o resolverlos en servidor.
  - En [`apps/web/src/components/product-form.tsx`](../../apps/web/src/components/product-form.tsx) en modo edición (`isEditMode`), `loadFormContext()` genera un **waterfall de 3 pasos**: `await Promise.all([getCurrentUser(), listCategories()])` → `await getProduct(productId)` → `await listSubCategories(existingProduct.categoryCode)`.
- **Catálogo Client-Side con `cache: "no-store"` (`Warning`):**
  - Tanto [`apps/web/src/lib/api-client.ts`](../../apps/web/src/lib/api-client.ts) (`requestBff`) como el proxy BFF [`apps/web/src/app/api/catalog/[...path]/route.ts`](../../apps/web/src/app/api/catalog/%5B...path%5D/route.ts) (`proxyCatalogRequest`) fuerzan `cache: "no-store"` en todas las peticiones, incluso en endpoints de referencia casi estáticos como `/categories` (y `/categories/:code/subcategories`).

**Mejora recomendada para producción:**
- Migrar a **Next.js `16.5.1`** habilitando `cacheComponents: true` (PPR estable) para servir el cascarón estático de forma inmediata y hacer streaming de las secciones dinámicas.
- Mover la carga inicial a **React Server Components (RSC)**: resolver la sesión autenticada desde `cookies()` en servidor, precargar el catálogo de categorías, la primera página de productos y los datos iniciales de detalle/edición mediante `Promise.all` antes de hidratar, eliminando los waterfalls de `ProductDetail` y `ProductForm` (edición) y envolviendo los bloques dinámicos en límites `<Suspense>` dedicados para mejorar el **LCP**.
- Cachear y revalidar de forma controlada los datos de referencia casi estáticos como `/categories` (por ejemplo con `revalidate` / `cacheTag` en RSC o cabeceras `Cache-Control` acotadas en el BFF para catálogos de solo lectura), reservando `no-store` para consultas mutables o sensibles a sesión.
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

### 2.3 Optimización de bundle y build de Next.js

- **Carga diferida de modales con `next/dynamic` (`Notice`):** tanto [`apps/web/src/components/products-catalog.tsx`](../../apps/web/src/components/products-catalog.tsx) como [`apps/web/src/components/product-detail.tsx`](../../apps/web/src/components/product-detail.tsx) importan [`DeleteConfirmModal`](../../apps/web/src/components/delete-confirm-modal.tsx) de forma estática. Al ser un modal condicional (solo requerido tras una acción de borrado del rol `admin`), diferir su carga con `next/dynamic` reduce el tamaño del bundle inicial de cliente.
- **Salida Docker liviana (`Notice`):** [`apps/web/next.config.ts`](../../apps/web/next.config.ts) no define `output: "standalone"`, necesario para generar artefactos autocontenidos y livianos en imágenes Docker de producción sin incluir todo `node_modules`.

### 2.4 Resiliencia y seguridad en el Frontend / BFF

- **Fronteras de error y carga por segmento:** incorporar archivos `error.tsx` y `loading.tsx` en `apps/web/src/app/` (especialmente bajo `products/`, `products/[id]/` y `products/new/`) para aislar fallos de red/render y ofrecer recuperación controlada (`reset()`).
- **Defensa CSRF explícita en el BFF:** aunque la cookie `HttpOnly` usa `SameSite=Lax`, los Route Handlers mutables ([`apps/web/src/app/api/auth/login/route.ts`](../../apps/web/src/app/api/auth/login/route.ts), [`apps/web/src/app/api/auth/logout/route.ts`](../../apps/web/src/app/api/auth/logout/route.ts) y `POST`/`PUT`/`PATCH`/`DELETE` en [`apps/web/src/app/api/catalog/[...path]/route.ts`](../../apps/web/src/app/api/catalog/%5B...path%5D/route.ts)) deben validar las cabeceras `Origin` / `Referer` contra el host permitido o exigir token CSRF dedicado.
- **Cabeceras HTTP de seguridad en [`apps/web/next.config.ts`](../../apps/web/next.config.ts):** añadir `headers()` con `Content-Security-Policy`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` y `X-Content-Type-Options: nosniff`.

---

## 3. Mejoras de arquitectura Backend (NestJS + Prisma + PostgreSQL)

### 3.1 Seguridad, compresión HTTP y ciclo de vida de sesiones

| Área | Severidad | Situación actual | Mejora para producción |
|---|---|---|---|
| **Compresión de respuestas HTTP** | `Critical` | [`apps/api/src/main.ts`](../../apps/api/src/main.ts) y [`apps/api/package.json`](../../apps/api/package.json) no registran middleware `compression` (gzip/brotli). | Habilitar `compression` (gzip/brotli en Express o en el proxy inverso/API Gateway) para reducir el ancho de banda y latencia en listados JSON paginados del catálogo. |
| **Protección contra fuerza bruta** | `Critical` | `POST /auth/login` no aplica límite de intentos por IP o cuenta ni registra `@nestjs/throttler` en [`apps/api/package.json`](../../apps/api/package.json). | Integrar `@nestjs/throttler` con límite estricto en `/auth/login` (p. ej. 5–10 intentos/minuto) y ventana general para el resto de endpoints. |
| **Cabeceras HTTP en API** | `Critical` | [`apps/api/src/main.ts`](../../apps/api/src/main.ts) configura CORS y `ValidationPipe`, sin `helmet` ni cabeceras de endurecimiento. | Registrar `helmet()` en `bootstrap()` para mitigar sniffing, clickjacking y exposición de cabeceras del runtime. |
| **Gestión y revocación de tokens** | `Warning` | [`apps/api/src/auth/jwt.config.ts`](../../apps/api/src/auth/jwt.config.ts) emite un único access token (`JWT_EXPIRES_IN=1h`) sin lista de revocación en servidor. | Implementar **access token de vida corta (5–15 min) + refresh token rotativo** persistido con `jti` en tabla de sesiones (PostgreSQL o Redis), habilitando revocación inmediata en logout, cambio de rol o compromiso de sesión. |

### 3.2 Observabilidad, contratos y cierre ordenado

- **Logging estructurado (`nestjs-pino`):** reemplazar logs de texto plano por JSON estructurado correlacionado en cada línea con `X-Request-Id`, facilitando la ingestión en Datadog, Loki o CloudWatch sin exponer datos sensibles.
- **Contratos OpenAPI / Swagger (`@nestjs/swagger`):** generar especificación OpenAPI automática a partir de los DTOs validados con `class-validator` y controladores (`Auth`, `Products`, `Categories`, `Health`) para consumo de QA e integradores.
- **Apagado ordenado (`app.enableShutdownHooks()`, `Warning`):** [`apps/api/src/main.ts`](../../apps/api/src/main.ts) no invoca `app.enableShutdownHooks()`. Llamarlo en `bootstrap()` permite drenar conexiones HTTP en curso ante `SIGTERM`/`SIGINT` y garantizar la ejecución determinística de `OnModuleDestroy` (`$disconnect()`) en [`PrismaService`](../../apps/api/src/prisma/prisma.service.ts).

### 3.3 Persistencia, índices, consultas y escalabilidad

- **Índices faltantes o inefectivos en PostgreSQL (`Warning`):**
  - **Índice de ordenamiento (`updatedDate`):** [`ProductsService.findAll`](../../apps/api/src/products/products.service.ts) ordena por `[{ updatedDate: 'desc' }, { id: 'desc' }]`, pero el modelo `Product` en [`apps/api/prisma/schema.prisma`](../../apps/api/prisma/schema.prisma) solo define índices sobre `subCategoryId` y `upcDescription` (sin índice sobre `updatedDate`). Incorporar `@@index([updatedDate(sort: Desc), id(sort: Desc)])` (o `@@index([updatedDate(sort: Desc)])`) evita ordenamientos completos al crecer la tabla.
  - **Búsqueda parcial `ILIKE '%term%'` (`pg_trgm` + GIN):** `findAll` filtra con `{ contains: search, mode: 'insensitive' }` (`ILIKE '%term%'`) sobre `upcDescription` y `upcCode`, patrón con comodín inicial que en PostgreSQL no aprovecha un índice B-tree estándar (`@@index([upcDescription])`). Requiere una migración SQL con extensión `pg_trgm` e índices **GIN** (`gin_trgm_ops`) sobre `upc_description` y `upc_code`.
- **Over-fetching en consultas Prisma (`Warning`):** [`ProductsService`](../../apps/api/src/products/products.service.ts) utiliza `PRODUCT_INCLUDE` con `include` anidados (`subCategory: { include: { category: true } }`), trayendo columnas descartadas por [`mapProductToResponse`](../../apps/api/src/products/product.mapper.ts) (`sourceId`, `subCategoryId`, `subCategory.id`, `subCategory.categoryId`, `subCategory.createdAt`, `subCategory.updatedAt`, `category.id`, `category.createdAt`, `category.updatedAt`). Sustituir `include` por un `select` acotado estrictamente a los campos del contrato reduce I/O y consumo de memoria.
- **Migración a `prisma.config.ts`:** mover la configuración `"prisma": { "seed": "tsx prisma/seed.ts" }` fuera de [`apps/api/package.json`](../../apps/api/package.json) hacia `prisma.config.ts`, eliminando el aviso de deprecación y preparando el proyecto para Prisma 7.
- **Paginación por cursor (`keyset pagination`):** actualmente `GET /products` usa `skip` / `take` (`OFFSET`) ordenado por `updatedDate DESC, id DESC` en [`ProductsService`](../../apps/api/src/products/products.service.ts). Para catálogos de cientos de miles o millones de productos, evolucionar a cursor compuesto `(updatedDate, id)` evita escaneos lineales en páginas profundas.
- **Pruebas de integración con PostgreSQL efímero:** complementar las 12 suites Jest actuales (basadas en mocks de `PrismaService` y cobertura E2E en Playwright) con pruebas de integración automatizadas sobre **Testcontainers** o base PostgreSQL efímera en CI para ejercitar restricciones reales (`UNIQUE`, `onDelete: Restrict`, transacciones y búsquedas `ILIKE`).

---

## 4. Contenedores, build y despliegue (Docker / Compose)

La auditoría sobre [`docker-compose.yml`](../../docker-compose.yml) y [`apps/api/Dockerfile`](../../apps/api/Dockerfile) identificó las siguientes brechas de empaquetado y operación antes de pasar a producción:

| Hallazgo | Severidad | Situación actual | Mejora para producción |
|---|---|---|---|
| **`NODE_ENV=development` y secretos fallback en Compose** | `Critical` | [`docker-compose.yml`](../../docker-compose.yml) declara `NODE_ENV: ${NODE_ENV:-development}` en el servicio `api` (pisando el `ENV NODE_ENV=production` de [`apps/api/Dockerfile`](../../apps/api/Dockerfile)) y define fallbacks inseguros para `JWT_SECRET` (`dev-only-change-me-...`) y `DATABASE_URL` (`prueba`/`prueba123`). | Fijar `NODE_ENV=production` en entornos productivos y exigir variables obligatorias sin secretos por defecto (`${JWT_SECRET:?}`, `${POSTGRES_PASSWORD:?}` o gestor de secretos del orquestador). |
| **Falta `.dockerignore` en la raíz** | `Critical` | No existe `.dockerignore`; la instrucción `COPY apps/api ./apps/api` en [`apps/api/Dockerfile`](../../apps/api/Dockerfile) arrastra `node_modules` y `dist` locales al contexto de build Docker. | Crear `.dockerignore` excluyendo `node_modules`, `.next`, `.next-e2e`, `dist`, `.git` y `.env*` para acelerar builds y garantizar artefactos reproducibles. |
| **Falta `apps/web/Dockerfile` y servicio web** | `Warning` | Solo existe [`apps/api/Dockerfile`](../../apps/api/Dockerfile); el frontend `apps/web` no cuenta con imagen ni servicio contenedorizado. | Añadir `apps/web/Dockerfile` multi-stage aprovechando `output: "standalone"` en [`apps/web/next.config.ts`](../../apps/web/next.config.ts) e integrarlo como servicio `web` en Compose. |
| **Ausencia de límites de CPU y memoria** | `Warning` | Los servicios `db`, `api` y `adminer` en [`docker-compose.yml`](../../docker-compose.yml) no definen cuotas de recursos (`cpus`, `mem_limit` / `deploy.resources.limits`). | Establecer límites explícitos de CPU y memoria por servicio para evitar contención y agotamiento de memoria del host bajo picos de tráfico. |

---

## 5. Checklist resumido de paso a producción

- [ ] Alinear `react`/`react-dom` (`19.3.1`), migrar `prisma` a `7.10.1` (`prisma.config.ts`), `nestjs` a `12.6.3`, `typescript` a `7.0.2` y `next` a `16.5.1`.
- [ ] Habilitar `cacheComponents: true` (PPR), mover la carga inicial del catálogo/detalle/edición a React Server Components con `Promise.all` y `<Suspense>`, y cachear/revalidar `/categories` eliminando `cache: "no-store"` en datos casi estáticos.
- [ ] Descomponer `ProductsCatalog` (`19 useState` + `3 useEffect`) con la alternativa nativa recomendada (0 dependencias nuevas: URL `searchParams` + RSC, `useReducer`, subcomponentes por responsabilidad y custom hook con `AbortController`) —reservando TanStack Query, TanStack Table, SWR o Zustand como opciones según complejidad— y agregar `error.tsx`/`loading.tsx`.
- [ ] Diferir [`DeleteConfirmModal`](../../apps/web/src/components/delete-confirm-modal.tsx) con `next/dynamic`, configurar `output: "standalone"` en [`apps/web/next.config.ts`](../../apps/web/next.config.ts), proteger el BFF con validación CSRF (`Origin`/`Referer`) y sumar cabeceras HTTP de seguridad.
- [ ] Endurecer NestJS con `compression`, `helmet()`, `@nestjs/throttler`, `app.enableShutdownHooks()`, refresh tokens rotativos con revocación, `nestjs-pino` y OpenAPI.
- [ ] Optimizar PostgreSQL/Prisma añadiendo `@@index([updatedDate(sort: Desc)])` (o compuesto con `id`), índice GIN + `pg_trgm` para `ILIKE '%term%'`, y `select` acotado en [`ProductsService`](../../apps/api/src/products/products.service.ts) en lugar de `include` anidados.
- [ ] Endurecer contenedores añadiendo `.dockerignore` en la raíz, `apps/web/Dockerfile` (`standalone`), `NODE_ENV=production` sin fallbacks de secretos y límites de CPU/memoria en [`docker-compose.yml`](../../docker-compose.yml).
- [ ] Sumar pruebas de integración contra PostgreSQL efímero (Testcontainers) en pipeline de CI junto con `pnpm test` y `pnpm test:e2e`.
