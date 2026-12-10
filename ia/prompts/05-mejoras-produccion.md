# Registro de Prompts — Auditoría de Versiones y Mejoras de Producción

Este documento registra la revisión técnica solicitada por el candidato tras completar la implementación y la auditoría E2E con Playwright, orientada a contrastar el código entregado frente a estándares de producción en **versiones de dependencias**, **arquitectura Frontend (Next.js + React)** y **arquitectura Backend (NestJS + Prisma + PostgreSQL)**.

---

## 1. Observaciones del candidato sobre la solución actual

Durante la revisión crítica posterior a la auditoría E2E (`7/7` en Chromium), el candidato planteó evaluar y documentar las brechas existentes respecto a un entorno de producción real:

1. **Dependencias instaladas vs últimas versiones estables (`latest`):**
   - Verificar las versiones reales declaradas e instaladas en `apps/web/package.json`, `apps/api/package.json` y `pnpm-lock.yaml` (`next` `^15.5.0`, `react` `^19.1.0`, `@nestjs/core` `^11.1.0`, `prisma` / `@prisma/client` `^6.16.0`, `typescript` `^5.8.3`, `csv-parse` `^5.6.0`, `tailwindcss` `^4.1.0`, `bcryptjs` `^3.0.2`, `@playwright/test` `^1.65.0`) frente a sus ramas `latest` estables actuales (`Next.js 16.5.1`, `React 19.3.1`, `NestJS 12.6.3`, `@prisma/client 7.10.1`, `TypeScript 7.0.2`, `csv-parse 7.0.3`), documentando explícitamente que la entrega priorizó estabilidad comprobada para una prueba acotada y definiendo la ruta segura de actualización.
2. **Arquitectura Frontend (`apps/web`):**
   - Se observó que [`apps/web/src/app/products/page.tsx`](../../apps/web/src/app/products/page.tsx) **no utiliza PPR** (`next.config.ts` no define `experimental.ppr` ni `cacheComponents: true`) y que [`ProductsCatalog`](../../apps/web/src/components/products-catalog.tsx) es un Client Component (`"use client"`) con **3 `useEffect`** de fetch/navegación en cliente.
   - Se identificó que `ProductsCatalog` concentra **19 `useState`** + `1 useRef` (`subCategoryRequestIdRef`), por lo que en producción conviene descomponerlo en subcomponentes cohesivos (`CatalogFilters`, `ProductsTable`, `CatalogPagination`), sincronizar filtros/paginación con **URL Search Params** y migrar el estado remoto a **TanStack Query** (analizando también cuándo tiene sentido **TanStack Table** y cuándo no aporta valor).
   - Se solicitó incluir mejoras de resiliencia y seguridad BFF: `error.tsx` y `loading.tsx` por segmento de ruta, validación CSRF (`Origin`/`Referer`) en Route Handlers mutables y headers de seguridad HTTP (`CSP`, `X-Frame-Options`, `Referrer-Policy`) en `next.config.ts`.
3. **Arquitectura Backend (`apps/api`):**
   - Documentar el endurecimiento pendiente para producción: rate limiting con `@nestjs/throttler` (especialmente en `POST /auth/login`), `helmet()` en `main.ts`, refresh tokens rotativos con revocación (`jti`/sesiones) frente al access token único de `1h`, logging estructurado JSON (`nestjs-pino`) correlacionado con `X-Request-Id`, OpenAPI/Swagger (`@nestjs/swagger`), `app.enableShutdownHooks()`, migración de `package.json#prisma` a `prisma.config.ts`, paginación por cursor para catálogos masivos y pruebas de integración contra PostgreSQL efímero (Testcontainers).

---

## 2. Entregables documentales generados

- [`ia/planes/04-mejoras-produccion.md`](../planes/04-mejoras-produccion.md): auditoría verificada de versiones (especificada, lockfile y `latest` estable), ruta de migración incremental y plan detallado de mejoras Frontend y Backend.
- [`ia/README.md`](../README.md): actualización del índice de documentos (sección 5) y nota de cierre sobre la auditoría de paso a producción.
- [`README.md`](../../README.md): nueva subsección `Mejoras recomendadas para paso a producción` bajo **Supuestos y decisiones** y enlace en la sección de documentación relacionada.
