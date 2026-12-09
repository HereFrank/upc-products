# Plan y Resumen Técnico — Implementación de Fase 1 (`HU-01` a `HU-04`)

Este documento resume la arquitectura efectivamente implementada y verificada durante la **Fase 1** para cubrir las historias de usuario obligatorias (`HU-01` a `HU-04`), manteniendo las correcciones de ingeniería frente a las peticiones no técnicas del Product Owner.

---

## 1. Modelo de datos 3NF en Prisma y PostgreSQL (`HU-01`)

Definido en `apps/api/prisma/schema.prisma` y aplicado mediante la migración `20261209191523_init_catalog_and_users`:

- **`Category` (`categories`):** `id` (PK autoincremental), `code` (`VARCHAR(50)`, `UNIQUE`), `name` (`VARCHAR(120)`), timestamps UTC.
- **`SubCategory` (`sub_categories`):** `id` (PK), `code` (`VARCHAR(50)`, `UNIQUE`), `name` (`VARCHAR(120)`), `categoryId` (FK con `onDelete: Restrict`, índice), timestamps UTC.
- **`Product` (`products`):** `id` (PK autoincremental), `sourceId` (`Int?` para trazabilidad del `Id` original del CSV), `upcDescription` (`VARCHAR(255)`, indexado), `upcCode` (`VARCHAR(12)`, `UNIQUE`), `subCategoryId` (FK con `onDelete: Restrict`, índice), `dateAdded` (`Timestamptz`), `updatedDate` (`Timestamptz`), `addedBy` (`VARCHAR(120)`), `modifiedBy` (`VARCHAR(120)`).
- **`User` (`users`):** `id` (PK), `email` (`VARCHAR(150)`, `UNIQUE`), `passwordHash` (`VARCHAR(255)`), `role` (enum PostgreSQL `Role`: `admin | manager`), timestamps UTC.

---

## 2. ETL de `data/productos.csv` y Seed CLI Idempotente (`HU-01`)

Implementado en `apps/api/src/common/import/csv-import.ts` y `apps/api/prisma/seed.ts` (ejecutable vía `pnpm db:seed`):

- **Parser RFC 4180 (`csv-parse/sync`):** Procesa correctamente descripciones con comas internas (`Id=109`) y comillas escapadas (`Id=110`), preservando ceros iniciales en `upcCode` (`Id=102`: `010433218194`).
- **Normalización determinística:** Recorta espacios laterales en `upcCode` (`Id=107`) y normaliza `categoryCode`/`subCategoryCode` a mayúsculas (`Id=108`).
- **Validaciones estrictas:**
  - `upcCode` exactamente 12 dígitos ASCII (`^\d{12}$`) + dígito verificador **UPC-A módulo 10** (`upc.validator.ts`).
  - Coherencia jerárquica `subCategoryCode.startsWith(categoryCode + '-')` y consistencia entre filas.
  - Fechas estrictas UTC ISO-8601 (`YYYY-MM-DDTHH:mm:ssZ`) con validación de calendario real (`date.validator.ts`) y `updatedDate >= dateAdded`.
- **Resultados verificados en doble ejecución:**
  - **120** filas leídas -> **106 productos válidos** (incluidos ambos registros distintos con `sourceId=50`), **5 categorías** (`BEB`, `LAC`, `LIM`, `PAN`, `SNK`), **17 subcategorías**, **2 usuarios** (`admin@prueba.local`, `manager@prueba.local` con `bcryptjs` cost `10`).
  - **14 filas rechazadas** con reporte estructurado (líneas `11, 17, 32, 39, 45, 49, 76, 81, 86, 91, 101, 106, 111, 116`).
  - Segunda corrida consecutiva: `0` productos creados, `106` omitidos (`skippedExisting`), confirmando idempotencia.

---

## 3. Autenticación JWT HS256, RBAC y Filtro Global de Errores (`HU-03` y `HU-04`)

Implementado en `apps/api/src/auth/` y `apps/api/src/common/filters/all-exceptions.filter.ts`:

- **Endpoints de sesión:**
  - `POST /auth/login`: valida email/contraseña con `LoginDto`, compara hash con `bcryptjs` usando un hash dummy en caso de usuario inexistente para mitigar enumeración por timing, y responde siempre `401 Unauthorized` genérico (`"Invalid credentials"`). Emite JWT HS256 (`AccessToken`) y establece cookie `HttpOnly` (`upc_access_token`, `SameSite=Lax`, `Path=/`, `Secure` en producción).
  - `POST /auth/logout`: limpia la cookie de sesión.
  - `GET /auth/me`: devuelve `{ user }` autenticado vía `JwtAuthGuard`.
- **Gestión segura de secreto y expiración (`jwt.config.ts` + `AuthModule`):**
  - `JwtModule.registerAsync` inyectando `ConfigService`.
  - `JWT_SECRET` exclusivamente server-side (nunca leído desde headers del cliente; en producción exige `>= 32` caracteres).
  - `JWT_EXPIRES_IN` con expiración obligatoria (por defecto `1h`).
- **Control de acceso (`RolesGuard` + `@Roles`):**
  - `admin`: acceso completo (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`).
  - `manager`: acceso de solo lectura (`GET`); mutaciones bloqueadas con `403 Forbidden`.
- **Manejo centralizado de errores (`AllExceptionsFilter`):**
  - Propaga o genera un `requestId` (`X-Request-Id`), registra el stack trace completo en logs del servidor y devuelve errores `500` sanitizados sin filtrar internals.
  - Mapea `PrismaClientKnownRequestError` `P2002` -> `409 Conflict` y `P2025` -> `404 Not Found`.
- **CORS (`main.ts`):** Whitelist explícita desde `CORS_ORIGIN` (por defecto `http://localhost:3001`, ignorando `*`).

---

## 4. Contratos REST de Categorías y Productos (`HU-02` y `HU-04`)

Implementados en `apps/api/src/categories/` y `apps/api/src/products/`:

| Método y ruta | Roles | Contrato y validaciones principales |
|---|---|---|
| `GET /categories` | `admin`, `manager` | Lista categorías ordenadas por `code` (`id`, `code`, `name`). |
| `GET /categories/:categoryCode/subcategories` | `admin`, `manager` | Lista subcategorías de la categoría (`id`, `code`, `name`, `categoryCode`); `404` si la categoría no existe. |
| `GET /products` | `admin`, `manager` | Paginado (`page` default `1`, `limit` default `50`, máx. `200`) y filtros (`search` sobre descripción/UPC, `categoryCode`, `subCategoryCode`). |
| `GET /products/:id` | `admin`, `manager` | Detalle del producto (`id`, `upcDescription`, `upcCode`, códigos/nombres de categoría y subcategoría, auditoría UTC); `404` si no existe. |
| `POST /products` | `admin` | Valida `CreateProductDto`, formato/checksum UPC-A, pertenencia categoría-subcategoría, unicidad (`409 Conflict`) y deriva `addedBy`/`modifiedBy` del JWT + fechas UTC del servidor. |
| `PUT /products/:id` / `PATCH /products/:id` | `admin` | Actualiza producto validando UPC-A, jerarquía categoría-subcategoría y unicidad excluyendo el propio `id` (`409` / `404`); recalcula `updatedDate` y `modifiedBy` en servidor. |
| `DELETE /products/:id` | `admin` | Elimina producto por `id` devolviendo `{ deleted: true, id }` (`404` si no existe). |

---

## 5. Arquitectura BFF en Next.js 15 (`apps/web`, puerto `3001`)

El frontend sigue el patrón **Backend for Frontend (BFF)** en Next.js App Router para evitar cualquier exposición de tokens o secretos en el navegador:

- **`API_URL` server-only (`apps/web/src/lib/env.ts`):** Los Route Handlers / Server Components comunican contra `apps/api` sin exponer credenciales en variables `NEXT_PUBLIC_*`.
- **Sesión en cookie `HttpOnly`:** El navegador solo interactúa con rutas `/api/*` del mismo origen (`3001`); el BFF mantiene el JWT en cookie `HttpOnly` y reenvía `Authorization: Bearer <token>` hacia NestJS.
- **Control de interfaz por rol:** La UI muestra acciones de creación, edición y eliminación (con modal de confirmación antes de invocar `DELETE /products/:id`) únicamente para `admin`, manteniendo una vista de solo lectura para `manager`.

---

## 6. Historial incremental de commits (Fase 0 y Fase 1)

| Commit | Alcance | Descripción |
|---|---|---|
| `14fc5c9` | Fase 0 (`T1`) | Configuración raíz del monorepo (`.gitignore`, `pnpm-workspace.yaml` con `allowBuilds`, `package.json`, `pnpm-lock.yaml`) |
| `d7682a4` | Fase 0 (`T2`) | Bootstrap de `apps/api` (NestJS 11 + Prisma 6 + Jest) |
| `2598111` | Fase 0 (`T3`) | Bootstrap de `apps/web` (Next.js 15 + React 19 + Tailwind CSS 4) |
| `fc5589c` | Fase 0 (`T4`) | Documentación inicial obligatoria en `ia/` |
| `3ab3a63` | Fase 1 (`T5`) | `HU-01`: Esquema Prisma 3NF, migración inicial y seed CLI idempotente de `data/productos.csv` + usuarios |
| `f672a4d` | Fase 1 (`T6`) | `HU-03` y `HU-04`: Autenticación JWT HS256, `bcrypt`, guards RBAC y `AllExceptionsFilter` |
| `c1d5f71` | Fase 1 (`T7`) | `HU-02` y `HU-04`: Endpoints de lectura de categorías/subcategorías, CRUD de productos y fix del script `start` |
| *(en curso)* | Fase 1 (`T8`) | Frontend Next.js BFF + actualización final de [`README.md`](../../README.md) e [`ia/`](../README.md) |
