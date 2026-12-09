# Registro de Prompts — Auditoría E2E con Playwright (Chromium)

Este documento registra la solicitud del candidato para auditar de punta a punta las rutas críticas y especificaciones funcionales del sistema mediante una suite End-to-End (E2E) en navegador real con Playwright, así como su confirmación explícita para proceder con la implementación.

---

## 1. Solicitud de auditoría E2E y confirmación

Tras completar la reorganización de las pruebas unitarias/HTTP en `apps/api/src/test/` y la documentación del flujo de trabajo en `ia/`, el candidato solicitó auditar el comportamiento real del sistema completo (PostgreSQL + API NestJS + Frontend Next.js con patrón BFF) en un navegador real sobre las rutas y reglas críticas (`HU-01` a `HU-04`, `HU-E2` y `HU-E3`), confirmando la ejecución con:

```text
ok si procede
```

---

## 2. Alcance autorizado para la suite E2E

1. **Configuración aislada en `@upc/web` (`apps/web/playwright.config.ts`):**
   - Proyecto `chromium` (`Desktop Chrome`), ejecución secuencial (`workers: 1`), reporte `list` + `html` y trazas/capturas ante fallos.
   - Script raíz `pnpm test:e2e` (`pnpm --filter @upc/web test:e2e`) y soporte para reutilizar o levantar servidores locales (`E2E_BASE_URL`, `E2E_API_URL`, `E2E_SKIP_WEBSERVER`, `NEXT_DIST_DIR`).
2. **Cobertura de los 7 escenarios críticos en `apps/web/e2e/`:**
   - **`auth-and-security.spec.ts` (4 escenarios):** redirección sin sesión (`/products` → `/login`), error `401` genérico idéntico sin enumeración de cuentas, persistencia de sesión por cookie `HttpOnly` tras recarga sin fugas en `localStorage` ni `document.cookie` + logout efectivo, y verificación de `GET /health` (`200`) y bloqueo de `GET /auth/login` (`404`).
   - **`products-admin-crud.spec.ts` (2 escenarios):** búsqueda del código UPC con cero inicial (`010433218194`), inspección de detalle con auditoría UTC y vista `404` para ID inexistente; validación de formulario, selección dependiente **HU-E3** (Categoría → SubCategoría), rechazo `409` por UPC duplicado y ciclo completo crear → editar → recargar → eliminar con modal de confirmación dejando la BD intacta.
   - **`manager-rbac.spec.ts` (1 escenario):** ocultamiento de controles de escritura en UI para el rol `manager`, bloqueo de `/products/new` (`403 — Acceso de solo lectura`) y rechazo `403` en endpoints BFF/API (`POST` y `DELETE`).
3. **Documentación y trazabilidad:**
   - Registrar la ejecución real (`7/7` en Chromium, commit `fd2e5b3`) y los hallazgos técnicos detectados durante la auditoría en [`README.md`](../../README.md), [`ia/README.md`](../README.md) y [`ia/planes/03-auditoria-e2e-playwright.md`](../planes/03-auditoria-e2e-playwright.md).
