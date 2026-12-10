# Registro de Prompts — Auditoría de Versiones y Mejoras de Producción

Este documento registra la revisión técnica solicitada por el candidato tras completar la implementación y la auditoría E2E con Playwright, orientada a contrastar el código entregado frente a estándares de producción en **versiones de dependencias**, **arquitectura Frontend (Next.js + React)** y **arquitectura Backend (NestJS + Prisma + PostgreSQL)**.

---

## Prompts literales del candidato

**Prompt 1 — Observaciones iniciales sobre `useEffect`, PPR y estado de `ProductsCatalog`:**

> ok perfecto para estas alturas ya tenemos la estructura de nuestro proyecto, cumplimos con los requeremientos funcionales principales asi como los extras, como estamos en una prueba con poco tiempo disponible creo este codigo funcional se puede considerar entregable, sin embargo hay ciertas cosas que tenemos que documentar y documentar como que se pueden y deberian mejorar si se considera este proyecto como un entregable para produccion, porque estoy notando muchas cosas que me parece se podrian mejorar 
>
> *Me parece estas usando los useEffect para hacer fetch de la data, eso es algo que me parece se puede mejorar, al trabajar con una de las ultimas versiones de next.js me parece que algunos de esos fecth que se hacen en el cliente con useEffect se pueden realizar en el servidor haciendo uso de una tecnica avanzada como partial prerendring (ppr) no? 
>
> *en el componente ProductsCatalog() hay demasiados estados en un mismo componente, eso genera una gran cantidad de re-renderizados, creo se podria mejorar quizás trabajando de una manera mas composable, haciendo hook, o quizás usando herramientas como tanstack query o tanstack table para mejorar los paginados, tablas, filtros que piensas? 
>
>
>  para la parte de product-catalog estas usando Partial Pre-rendering (ppr) de next.js no?

**Prompt 2 — Auditoría de versiones estables, Server Components y mejoras Frontend/Backend:**

> si claro tambien hay que acotar alli, que no usaste la ultima version estable de next.js no? 
> y revisa si para el resto de dependencias hiciste lo mismo lo importante es que usemos todas la ultimas versiones estables de los paquetes que estamos usando, ademas, en el front como estamos trabajando con next.js siempre lo ideal es intentar siempre que se puede trabajar con server components con sus estrategias modernas como PPR y que solo usemos los clients components cuando la complejidad de la logica asi realmente lo requiere. 
>
> Estas son buenas practicas a documentar y tener en cuenta investiga si me falto otra cosa tanto para el backend como para el frontend para documentarlo y dejarlo como mejoras para produccion

**Prompt 3 — Carácter opcional de TanStack Query y alternativa nativa para reducir `useState` / re-renders:**

> se tiene que especificar que agregar la libreria tanstack query es opcional y que solo es una alternativa recomendada tambien depende del proyecto y el contexto, sino puedes ofrecer otra alternativa a esa libreria que tendrias en mente para disminuir o mejorar esa cantidad excesivas de re-renders y usestate en un solo componente como produc catalog?

**Prompt 4 — Verificación de persistencia documental:**

> seguro esto ultimo que hablamos lo documentaste?

**Prompt 5 — Revisión de prompts literales y trazabilidad:**

> te dire algo estoy revisando  la seccion de prompts y la parte 3, 4 y 5 te falto poner los promtpts literales que puse para esa seccion recuerda que me dijeron: 
> Los prompts utilizados, los planes generados y extractos relevantes de las conversaciones.
> Qué aceptaste, qué modificaste y qué descartaste de lo que generó la IA, y por qué.

**Prompt 6 — Solicitud de documentar auditoría de rendimiento de la otra sesión:**

> tenemos otra tab activa de este workspace que hizo una auditoria de rendimiento y que encontro otras mejoras del proyecto que se tienen que tener en cuenta para produccion puedes documentarlas tambien?

**Prompt 7 — Hallazgos de la auditoría de rendimiento:**

> hablo de este analizis que resulto de la auditoria de rendimiento: 
> 1. Rendimiento de la página (apps/web)
> Waterfalls secuenciales en detalle y edición (Warning):
> En product-detail.tsx se hace await getCurrentUser() y recién después await getProduct(productId), en lugar de lanzarlos en paralelo con Promise.all.
> En product-form.tsx (modo edición) hay un waterfall de 3 pasos: Promise.all([getCurrentUser(), listCategories()]) → getProduct(productId) → listSubCategories(...).
> Todo el catálogo es Client-Side con cache: "no-store" (Warning):
> page.tsx y products-catalog.tsx hacen el fetch post-hidratación en useEffect. Tanto api-client.ts como el BFF route.ts fuerzan cache: "no-store" incluso en endpoints de referencia casi estáticos como /categories. Mover la carga inicial a Server Components (SSR) + cachear/revalidar categorías reduciría el tiempo hasta el primer render útil (LCP).
> Bundle / Build de Next.js (Notice):
> products-catalog.tsx y product-detail.tsx importan DeleteConfirmModal de forma estática en vez de next/dynamic.
> next.config.ts no tiene output: "standalone" para builds Docker livianos.
> 2. Base de datos y Backend (apps/api)
> Sin compression, helmet ni rate limiting (Critical):
> main.ts y package.json no registran compression (respuestas JSON sin gzip/brotli), helmet (headers de seguridad) ni @nestjs/throttler (protección contra fuerza bruta en /auth/login).
> Índices faltantes o inefectivos para el listado/búsqueda (Warning):
> products.service.ts ordena por updatedDate: 'desc', pero Product en schema.prisma no tiene índice sobre updatedDate.
> products.service.ts usa contains case-insensitive (ILIKE '%term%'), que no aprovecha índices B-tree estándar en PostgreSQL sin un índice GIN con pg_trgm.
> Over-fetching y queries secuenciales en Prisma (Warning):
> products.service.ts usa include anidados trayendo columnas (sourceId, createdAt, updatedAt, id, categoryId) que luego el mapper descarta, en lugar de select acotado.
> main.ts tampoco llama a app.enableShutdownHooks(), por lo que PrismaService.onModuleDestroy no cierra conexiones limpiamente ante SIGTERM en contenedores.
> 3. Contenedores y despliegue (docker-compose.yml / Dockerfile)
> NODE_ENV=development y secretos fallback en Compose (Critical): docker-compose.yml pisa el ENV NODE_ENV=production del Dockerfile y define fallbacks de desarrollo para JWT_SECRET y DATABASE_URL.
> Falta .dockerignore y servicio web (Critical / Warning): No hay .dockerignore (por lo que COPY apps/api ./apps/api en Dockerfile arrastra node_modules y dist locales al contexto de build), ni apps/web/Dockerfile para contenedorizar el frontend, ni límites de CPU/memoria en Compose.

---

## Extracto de criterio (qué se aceptó, modificó o descartó)

| Decisión | Detalle y motivo |
|----------|------------------|
| **Aceptado** | Auditar el código real verificando que [`ProductsPage`](../../apps/web/src/app/products/page.tsx) NO usa PPR (`next.config.ts` sin `experimental.ppr`/`cacheComponents`), que [`ProductsCatalog`](../../apps/web/src/components/products-catalog.tsx) tiene `19` `useState` + `3` `useEffect`, y que `next` (`15.5.29` vs `16.5.1`), `react` (`^19.1.0` vs `19.3.1`), `@nestjs/core` (`^11.1.0` vs `12.6.3`), `@prisma/client` (`6.19.3` vs `7.10.1`) y `typescript` (`5.8.3` vs `7.0.2`) quedaron en ramas previas estables. Asimismo, se verificaron contra el código fuente e incorporaron en [`04-mejoras-produccion.md`](../planes/04-mejoras-produccion.md) y [`README.md`](../../README.md) las 3 categorías de hallazgos de la auditoría de rendimiento y despliegue: **Frontend** (waterfalls secuenciales en `product-detail.tsx` y `product-form.tsx`, `cache: "no-store"` en `/categories` dentro de `api-client.ts` y el BFF `route.ts`, importación estática de `DeleteConfirmModal` frente a `next/dynamic` y falta de `output: "standalone"` en `next.config.ts`), **Backend/BD** (ausencia de `compression`, `helmet` y `@nestjs/throttler`, falta de índice en `updatedDate` e índice GIN + `pg_trgm` para `ILIKE '%term%'`, *over-fetching* por `include` anidados en `products.service.ts` en lugar de `select` acotado, y falta de `app.enableShutdownHooks()` en `main.ts`), y **Docker/Compose** (`NODE_ENV=development` y fallbacks de secretos en `docker-compose.yml`, ausencia de `.dockerignore`, ausencia de `apps/web/Dockerfile` y falta de límites de CPU/memoria), además de registrar todos los prompts literales en `03`, `04` y `05`. |
| **Modificado** | Se ajustó el enfoque documental de estado en Frontend para priorizar la alternativa nativa sin nuevas dependencias (`URL searchParams` + RSC, `useReducer`, composición por subcomponentes y `AbortController`) antes de proponer librerías externas, y se integraron los nuevos hallazgos de rendimiento en [`04-mejoras-produccion.md`](../planes/04-mejoras-produccion.md) enriqueciendo las secciones 2 y 3 sin duplicar puntos previos y añadiendo la sección dedicada 4 (`Contenedores, build y despliegue`). |
| **Descartado** | Recomendar TanStack Query o TanStack Table como obligatorios, o asumir sin verificación que el proyecto usaba PPR, las versiones `latest` de sus dependencias o configuración productiva lista en Docker/Compose. |

---

## 1. Observaciones del candidato sobre la solución actual

Durante la revisión crítica posterior a la auditoría E2E (`7/7` en Chromium), el candidato planteó evaluar y documentar las brechas existentes respecto a un entorno de producción real:

1. **Dependencias instaladas vs últimas versiones estables (`latest`):**
   - Verificar las versiones reales declaradas e instaladas en `apps/web/package.json`, `apps/api/package.json` y `pnpm-lock.yaml` (`next` `^15.5.0`, `react` `^19.1.0`, `@nestjs/core` `^11.1.0`, `prisma` / `@prisma/client` `^6.16.0`, `typescript` `^5.8.3`, `csv-parse` `^5.6.0`, `tailwindcss` `^4.1.0`, `bcryptjs` `^3.0.2`, `@playwright/test` `^1.65.0`) frente a sus ramas `latest` estables actuales (`Next.js 16.5.1`, `React 19.3.1`, `NestJS 12.6.3`, `@prisma/client 7.10.1`, `TypeScript 7.0.2`, `csv-parse 7.0.3`), documentando explícitamente que la entrega priorizó estabilidad comprobada para una prueba acotada y definiendo la ruta segura de actualización.
2. **Arquitectura Frontend (`apps/web`):**
   - Se observó que [`apps/web/src/app/products/page.tsx`](../../apps/web/src/app/products/page.tsx) **no utiliza PPR** (`next.config.ts` no define `experimental.ppr` ni `cacheComponents: true`) y que [`ProductsCatalog`](../../apps/web/src/components/products-catalog.tsx) es un Client Component (`"use client"`) con **3 `useEffect`** de fetch/navegación en cliente.
   - Se identificó que `ProductsCatalog` concentra **19 `useState`** + `1 useRef` (`subCategoryRequestIdRef`), por lo que en producción conviene descomponerlo en subcomponentes cohesivos (`CatalogFilters`, `ProductsTable`, `CatalogPagination`, `DeleteConfirmModal`) y evaluar la estrategia de estado adecuada (analizando tanto la ruta nativa sin librerías externas como cuándo aportan valor **TanStack Query**, **TanStack Table** o alternativas intermedias como **SWR** y **Zustand**).
   - Se solicitó incluir mejoras de resiliencia y seguridad BFF: `error.tsx` y `loading.tsx` por segmento de ruta, validación CSRF (`Origin`/`Referer`) en Route Handlers mutables y headers de seguridad HTTP (`CSP`, `X-Frame-Options`, `Referrer-Policy`) en `next.config.ts`.
3. **Arquitectura Backend (`apps/api`):**
   - Documentar el endurecimiento pendiente para producción: rate limiting con `@nestjs/throttler` (especialmente en `POST /auth/login`), `helmet()` en `main.ts`, refresh tokens rotativos con revocación (`jti`/sesiones) frente al access token único de `1h`, logging estructurado JSON (`nestjs-pino`) correlacionado con `X-Request-Id`, OpenAPI/Swagger (`@nestjs/swagger`), `app.enableShutdownHooks()`, migración de `package.json#prisma` a `prisma.config.ts`, paginación por cursor para catálogos masivos y pruebas de integración contra PostgreSQL efímero (Testcontainers).

---

## 2. Aclaración posterior sobre estado en Frontend y librerías opcionales

En una revisión de seguimiento, se pidió dejar explícito en la documentación (`README.md`, `ia/planes/04-mejoras-produccion.md` e `ia/prompts/05-mejoras-produccion.md`) que **TanStack Query y TanStack Table son OPCIONALES**, no obligatorios, y detallar la **alternativa nativa recomendada sin dependencias nuevas**:

1. **Carácter opcional de TanStack Query y TanStack Table:** su adopción depende del contexto y la complejidad del proyecto (caché compartida entre múltiples vistas, *optimistic updates*, *polling*, ordenamiento multi-columna o virtualización).
2. **Alternativa nativa recomendada (0 dependencias nuevas)** para reducir los 19 `useState` y re-renders excesivos de `ProductsCatalog`:
   - **URL `searchParams` + Server Components:** mover `search`, `category`, `subCategory` y `page` a la URL; el Server Component lee `searchParams`, resuelve el fetch en el servidor y `router.push(...)` dispara streaming sin `useEffect` ni estado duplicado.
   - **`useReducer` para transiciones atómicas de UI:** unificar estados acoplados (ej. modal de borrado `{ status: 'idle' | 'confirming' | 'deleting' | 'error', target, error }`) para evitar renders intermedios.
   - **Composición por responsabilidad:** extraer `CatalogFilters`, `ProductsTable`, `CatalogPagination` y `DeleteConfirmModal` para aislar el radio de re-render (tipear en el buscador no re-renderiza las filas de la tabla).
   - **Custom hooks + `AbortController` nativo:** encapsular la carga dependiente de subcategorías con cancelación estándar en lugar de `useRef` manuales.
   - **Alternativas intermedias (opcionales):** mencionar **SWR** (si solo se busca revalidación/deduplicación liviana) o **Zustand** con selectores atómicos (si varios paneles en cliente comparten estado).

---

## 3. Entregables documentales generados

- [`ia/planes/04-mejoras-produccion.md`](../planes/04-mejoras-produccion.md): auditoría verificada de versiones (especificada, lockfile y `latest` estable), ruta de migración incremental y plan detallado de mejoras Frontend y Backend.
- [`ia/README.md`](../README.md): actualización del índice de documentos (sección 5) y nota de cierre sobre la auditoría de paso a producción.
- [`README.md`](../../README.md): nueva subsección `Mejoras recomendadas para paso a producción` bajo **Supuestos y decisiones** y enlace en la sección de documentación relacionada.
