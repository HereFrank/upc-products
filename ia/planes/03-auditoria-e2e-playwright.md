# Plan y Reporte Técnico — Auditoría E2E con Playwright (Chromium)

Este documento resume la auditoría End-to-End ejecutada con **Playwright** en **Chromium real** (`7/7` escenarios aprobados, commit `fd2e5b3`) sobre el sistema completo (**PostgreSQL 16 + NestJS + Next.js BFF**).

---

## 1. Resumen de ejecución y aislamiento del entorno

| Aspecto | Configuración verificada |
|---|---|
| **Commit de la suite** | `fd2e5b3` |
| **Runner y navegador** | `@playwright/test` (`1.65.0`) sobre proyecto `chromium` (`Desktop Chrome`, `workers: 1`) |
| **Puertos aislados de auditoría** | API NestJS en `:3100` (`E2E_API_URL`) y Frontend Next.js en `:3101` (`E2E_BASE_URL`) |
| **Aislamiento de build Next.js** | `NEXT_DIST_DIR=.next-e2e` en [`apps/web/next.config.ts`](../../apps/web/next.config.ts) para evitar colisión con un `next dev` activo en `.next` |
| **Resultado verificado** | **7/7 escenarios E2E aprobados** (`24.7s` en ejecución en vivo) |
| **Garantía de limpieza en BD** | Hooks `beforeAll` / `afterAll` (`deleteProductByUpcViaApi`) preservan exactamente los **106 productos** iniciales del seed |

---

## 2. Cobertura verificada por archivo (7 escenarios)

### 2.1 Autenticación, seguridad y salud (`apps/web/e2e/auth-and-security.spec.ts` — 4 escenarios)

1. **Redirección sin sesión:** navegar a `/products` sin cookie de sesión redirige a `/login`.
2. **Protección contra enumeración (`401` genérico):** intentar acceso con correo inexistente y con contraseña incorrecta produce exactamente el mismo mensaje (`"Credenciales inválidas. Verifica tu correo electrónico y contraseña."`) en `form [role="alert"]`.
3. **Cookie `HttpOnly`, ausencia de fugas y logout:** la sesión del `admin` sobrevive a `page.reload()` sin exponer nada en `window.localStorage` (`length === 0`) ni en `document.cookie` (`upc_access_token` inaccesible desde JS); al cerrar sesión (`/login`), el acceso posterior a `/products` vuelve a redirigir a `/login`.
4. **Endpoints públicos y trampas del PO:** `GET /health` responde `200` (`{ status: "ok", api: "up", database: "up" }`) y `GET /auth/login` responde `404`.

### 2.2 CRUD de administrador, UPC-A y selects dependientes (`apps/web/e2e/products-admin-crud.spec.ts` — 2 escenarios)

5. **Búsqueda de UPC con cero inicial, detalle y `404`:** búsqueda exacta de `010433218194`, verificación en tabla e inspección de `/products/:id` comprobando `UpcCode`, `Category`, `SubCategory` y metadatos de auditoría UTC (`DateAdded`, `UpdatedDate`, `AddedBy`, `ModifiedBy`), más renderizado `404` en `/products/999999`.
6. **Validación, select dependiente (`HU-E3`), conflicto `409` y ciclo completo CRUD:**
   - Envío vacío en `/products/new` muestra errores de campos obligatorios.
   - El selector **SubCategoría** permanece deshabilitado hasta elegir **Categoría** (`BEB` → `BEB-AGU`), y al cambiar a `LAC` limpia el valor previo y carga opciones de `LAC` (`LAC-LEC`).
   - Intentar registrar el UPC existente `010433218194` muestra alerta de conflicto `409` (`"Este código UPC ya existe en el catálogo."`).
   - Creación de `012345678905` (`Producto Playwright E2E`), verificación de auditoría server-derived, edición a `Producto Playwright E2E Editado`, persistencia tras `page.reload()` y eliminación mediante el diálogo modal de confirmación.

### 2.3 Control de acceso RBAC de `manager` (`apps/web/e2e/manager-rbac.spec.ts` — 1 escenario)

7. **Solo lectura en UI, ruta protegida y BFF/API (`403`):** tras iniciar sesión como `manager@prueba.local`, la interfaz oculta `Nuevo producto`, `Editar` y `Eliminar` tanto en listado como en detalle; el acceso directo a `/products/new` muestra `403 — Acceso de solo lectura`; y las peticiones directas `POST /api/catalog/products` y `DELETE /api/catalog/products/1` retornan `403 Forbidden`.

---

## 3. Hallazgos detectados y corregidos durante la auditoría E2E

| Hallazgo | Causa | Corrección aplicada |
|---|---|---|
| **Colisión de artefactos `.next`** | Ejecutar una instancia aislada de Next.js mientras existe un `next dev` abierto corrompe o bloquea el directorio `.next`. | Se habilitó `distDir: process.env.NEXT_DIST_DIR \|\| ".next"` en [`apps/web/next.config.ts`](../../apps/web/next.config.ts), usando `NEXT_DIST_DIR=.next-e2e` en la ejecución aislada. |
| **Colisión de selector `[role="alert"]` en login** | Next.js App Router inyecta `<next-route-announcer role="alert">` vacío en el DOM, provocando ambigüedad en modo estricto al usar `getByRole("alert")`. | Se acotó el localizador en [`apps/web/e2e/auth-and-security.spec.ts`](../../apps/web/e2e/auth-and-security.spec.ts) a `page.locator("form").getByRole("alert")`. |

---

## 4. Comandos de ejecución y limpieza

```bash
# Primera vez: instalar binario de Chromium para Playwright
pnpm --filter @upc/web exec playwright install chromium

# Ejecutar los 7 escenarios E2E (requiere PostgreSQL activo y seed aplicado)
pnpm test:e2e
```

> [!NOTE]
> La limpieza automática en `beforeAll` y `afterAll` (`deleteProductByUpcViaApi`) garantiza que el catálogo en PostgreSQL permanezca exactamente con los **106 productos** válidos del seed al finalizar las pruebas.
