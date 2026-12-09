# Plan y Resumen Técnico — Fase 2: Extras (`HU-E1`, `HU-E2`, `HU-E3`)

Este documento resume la implementación técnica y la verificación de las historias de usuario extra (**Fase 2**: `HU-E1`, `HU-E2` y `HU-E3`), preservando todas las garantías de seguridad, RBAC y flujo de desarrollo local establecidas en Fase 0 y Fase 1.

---

## 1. `HU-E1` — Suites de pruebas automatizadas (`12 suites / 71 tests`)

Implementado en `apps/api/src/test/` (espejando la estructura de `apps/api/src/`) y ejecutado con `pnpm test` (`pnpm --filter @upc/api test`):

- **Nuevas suites HTTP + DI con NestJS (`src/test/auth/auth.http.spec.ts` y `src/test/products/products.http.spec.ts`):**
  - Montan los módulos reales (`AuthModule`, `CategoriesModule`, `ProductsModule`, `PrismaModule`) junto con `ConfigModule`, `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`), `cookieParser` y `AllExceptionsFilter`, sobrescribiendo `PrismaService` con un repositorio en memoria para pruebas determinísticas sin depender de red externa.
  - **`src/test/auth/auth.http.spec.ts`:** verifica el rechazo de `GET /auth/login` (`404`), validación estricta de `LoginDto` (`400`), respuesta `401` genérica e idéntica (`"Invalid credentials"`) frente a correo inexistente vs contraseña errónea, emisión de cookie `HttpOnly` (`SameSite=Lax`) y JWT `HS256` con expiración, autenticación por cookie y `Bearer`, rechazo de tokens firmados con `X-Jwt-Secret`, secreto fallback de desarrollo, `alg=none`, `HS384` y tokens expirados, limpieza de cookie en `POST /auth/logout`, cumplimiento de `RolesGuard` (`401`/`403`/`200`), sanitización `500` con `X-Request-Id` y mapeo `P2002` -> `409`, además de fail-closed en producción cuando falta `JWT_SECRET` o tiene menos de 32 caracteres.
  - **`src/test/products/products.http.spec.ts`:** verifica `401` sin sesión en `/products` y `/categories`, campos obligatorios en `POST /products` y `PUT /products/:id`, rechazo `400` si el cliente intenta inyectar `dateAdded`, `addedBy`, `updatedDate`, `modifiedBy` o `token`, formato y dígito verificador UPC-A, rechazo `400` por subcategoría ajena a la categoría, creación preservando ceros iniciales y auditoría server-derived + `409 Conflict` ante UPC duplicado, actualización por `PUT` y `PATCH` (`404` si no existe), `DELETE /products/:id` frente a la trampa `GET /products/:id/delete` (`404`) y permisos RBAC de `manager` (`200` en lecturas, `403` en `POST`/`PUT`/`PATCH`/`DELETE`).
- **Suite unitaria de salud (`src/test/health/health.controller.spec.ts`):** verifica ausencia de guards en `HealthController`, retorno `200` cuando `SELECT 1` responde y `503` sanitizado sin filtrar host, puerto, usuario, SQL ni cadenas de conexión cuando falla la base de datos.
- **Total verificado (`pnpm test`):** **12 suites passed, 12 total | 71 tests passed, 71 total** organizadas bajo `apps/api/src/test/` (cubriendo también validadores UPC-A, fechas UTC, ETL CSV de `106` válidos / `14` rechazados, `AllExceptionsFilter`, `RolesGuard`, `AuthService`, `CategoriesService`, `ProductsService` y `AppController`).

---

## 2. `HU-E2` — Healthcheck (`GET /health`) y Contenedorización con Docker Compose

### 2.1 Endpoint público `GET /health`
Implementado en [`apps/api/src/health/health.controller.ts`](../../apps/api/src/health/health.controller.ts) y registrado en `HealthModule` / `AppModule`:

- **Acceso público:** Sin `@UseGuards(...)`, disponible para probes de orquestación y monitoreo sin JWT.
- **Verificación real de PostgreSQL:** Ejecuta `SELECT 1` vía `PrismaService.$queryRaw`.
- **Respuestas estructuradas y sanitizadas:**
  - **200 OK (BD operativa):** `{ "status": "ok", "api": "up", "database": "up", "timestamp": "<UTC ISO-8601>" }`.
  - **503 Service Unavailable (BD caída):** `{ "status": "error", "api": "up", "database": "down", "timestamp": "<UTC ISO-8601>" }` (el error técnico se registra únicamente en `Logger` del servidor).
- **Hallazgo resuelto en revisión técnica:** Se utilizó `@Res({ passthrough: true }) res: Response` para fijar `HttpStatus.SERVICE_UNAVAILABLE` (`503`) manteniendo el retorno del objeto JSON estructurado, evitando lanzar una `HttpException` que habría sido interceptada y sobrescrita por `AllExceptionsFilter`.
- **Verificación en vivo:** Confirmada respuesta `200 OK` en ejecución real contra PostgreSQL (`status: "ok"`, `api: "up"`, `database: "up"`).

### 2.2 `apps/api/Dockerfile` y `docker-compose.yml`
- **[`apps/api/Dockerfile`](../../apps/api/Dockerfile):** Construcción multi-stage sobre `node:22-slim` con `corepack` (`pnpm@12.4.1`), `pnpm install --frozen-lockfile`, `prisma:generate`, `nest build`, `CI=true pnpm prune --prod` y ejecución final bajo usuario no-root `node` exponiendo el puerto `3000` (`CMD ["node", "apps/api/dist/src/main.js"]`).
- **[`docker-compose.yml`](../../docker-compose.yml):** El servicio `api` se declaró con `profiles: ["app"]`, `depends_on: db (condition: service_healthy)` y un `healthcheck` nativo en Node (`fetch('http://127.0.0.1:3000/health')`). Mantenerlo bajo perfil `app` preserva el flujo local por defecto (`docker compose up -d` levanta solo PostgreSQL en `:5432` sin ocupar el puerto `:3000` de `pnpm dev:api`), mientras que `docker compose --profile app up -d --build` levanta base de datos y API contenedorizada con verificación automática de salud.

---

## 3. `HU-E3` — Selección dependiente Categoría → SubCategoría

Implementado en la capa cliente de Next.js (`apps/web/src/components/`), consumiendo `GET /categories/:categoryCode/subcategories` a través del proxy BFF (`/api/catalog/...`):

- **Formulario de crear y editar producto (`apps/web/src/components/product-form.tsx` — `ProductForm`):**
  - Al cambiar el selector de **Categoría** (`handleCategoryChange`), limpia inmediatamente `subCategoryCode` y la lista previa de subcategorías, limpia errores de validación de ambos campos y consulta las subcategorías correspondientes a la nueva categoría.
  - Deshabilita el selector de **SubCategoría** mientras no exista categoría seleccionada o mientras la carga esté en curso (`!categoryCode || isLoadingSubCategories`).
  - Utiliza `subCategoryRequestIdRef` para descartar respuestas asíncronas obsoletas si el usuario cambia rápidamente de categoría.
  - En modo edición (`edit`), precarga la categoría del producto, consulta sus subcategorías y selecciona el `subCategoryCode` persistido sin perder coherencia.
- **Filtros del catálogo (`apps/web/src/components/products-catalog.tsx` — `ProductsCatalog`):**
  - Al seleccionar una nueva **Categoría** (`handleCategoryChange`), limpia `selectedSubCategory`, vacía `subCategories`, reinicia la paginación (`page = 1`) y consulta `/categories/:categoryCode/subcategories`.
  - Mantiene el selector de **SubCategoría** deshabilitado hasta elegir una categoría y aplica control de última petición mediante `subCategoryRequestIdRef`.

---

## 4. Historial incremental de commits (Fase 2)

| Commit | Alcance | Descripción |
|---|---|---|
| `36a4b43` | Fase 2 (`HU-E2`) | Endpoint público `GET /health` con verificación de PostgreSQL, `apps/api/Dockerfile` multi-stage y servicio `api` con `healthcheck` bajo `profiles: ["app"]` en `docker-compose.yml` |
| `6498a77` | Fase 2 (`HU-E1`, `HU-E3`) | Suites HTTP + DI (`src/test/auth/auth.http.spec.ts`, `src/test/products/products.http.spec.ts`, ubicadas en `apps/api/src/test/`) ampliando la cobertura a `12` suites / `71` tests y validación de selección dependiente Categoría → SubCategoría |
| `a45f1fe` | Fase 2 (Docs) | Actualización de [`README.md`](../../README.md) e [`ia/`](../README.md) con resultados verificados de Fase 2 |
| *(ajustes finales)* | Cierre (Tests & Docs) | Reorganización de pruebas bajo `apps/api/src/test/` y documentación del flujo `Gentle Shell` + Full Orquestación + `ODD` en [`ia/prompts/03-ajustes-finales.md`](../prompts/03-ajustes-finales.md) |
