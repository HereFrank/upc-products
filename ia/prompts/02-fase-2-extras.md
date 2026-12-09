# Registro de Prompts — Fase 2: Extras (`HU-E1`, `HU-E2`, `HU-E3`)

Este documento registra la autorización explícita del candidato para ejecutar la **Fase 2 (Extras)** tras completar y verificar la Fase 1 (`HU-01` a `HU-04`).

---

## 1. Autorización de Fase 2

Tras revisar los resultados verificados de la Fase 1 (esquema Prisma 3NF, seed idempotente, autenticación JWT + RBAC, CRUD de productos, frontend BFF en Next.js y documentación inicial), el candidato autorizó avanzar con las historias extra (`HU-E1` a `HU-E3`):

```text
ok procede con la fase 2
```

---

## 2. Alcance autorizado de Fase 2 (Extras)

Con la autorización activa, se definió la ejecución de las tres historias extra manteniendo intactas las decisiones de seguridad y el flujo de desarrollo local establecidos en Fase 0 y Fase 1:

1. **`HU-E1` — Cobertura de pruebas automatizadas HTTP + DI (`apps/api`):**
   - Ampliar la suite Jest con pruebas integradas de módulo NestJS (`auth.http.spec.ts` y `products.http.spec.ts`), validando campos obligatorios, formato y dígito verificador UPC-A, unicidad (`409 Conflict`), protección contra enumeración en login, cookies `HttpOnly` + `Authorization: Bearer`, rechazo de las trampas del PO (`GET /auth/login`, `X-Jwt-Secret`, `alg=none`, `HS384`, `GET /products/:id/delete`, campos de auditoría/token en body), permisos por rol (`admin` vs `manager` `403`), ETL CSV (`106` válidos / `14` rechazados) y `GET /health` (`200` / `503`).
2. **`HU-E2` — Healthcheck público y API contenedorizada (`GET /health` + Docker Compose):**
   - Exponer `GET /health` sin autenticación verificando conectividad real con PostgreSQL (`SELECT 1`), devolviendo `200 OK` o `503 Service Unavailable` sanitizado sin filtrar detalles internos.
   - Añadir `apps/api/Dockerfile` multi-stage y servicio `api` en `docker-compose.yml` con `healthcheck` bajo `profiles: ["app"]` para no interferir con `docker compose up -d` en desarrollo local.
3. **`HU-E3` — Selección dependiente Categoría → SubCategoría (`apps/web`):**
   - Garantizar la recarga dinámica de subcategorías vía `/categories/:categoryCode/subcategories` (proxy BFF) con limpieza de la subcategoría previa y control de concurrencia tanto en el formulario de crear/editar producto (`ProductForm`) como en los filtros del catálogo (`ProductsCatalog`).
4. **Cierre documental (`README.md` e `ia/`):**
   - Actualizar la documentación principal y la bitácora en `ia/` con los resultados reales verificados y el historial incremental de commits.
