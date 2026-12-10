# Documentación del Uso de IA — Catálogo de Productos UPC

Esta carpeta registra de forma transparente las herramientas de inteligencia artificial utilizadas, los prompts ejecutados, los planes técnicos elaborados y el criterio de ingeniería aplicado durante el desarrollo de la prueba técnica **Catálogo de Productos UPC**.

> [!NOTE]
> **Estado actual:** **Fase 0** (entorno y monorepo), **Fase 1** (historias obligatorias `HU-01` a `HU-04`), **Fase 2 — Extras** (`HU-E1` a `HU-E3`) y **Auditoría E2E con Playwright en Chromium** (`7/7` escenarios aprobados, commit `fd2e5b3`) **completadas y verificadas**.

---

## 1. Herramientas y arquitectura de flujo con IA

El desarrollo se ejecutó mediante un flujo agéntico estructurado en **Gentle Shell** con **Full Orquestación**, combinando separación estricta de responsabilidades entre modelos, ejecución paralela de lectura/verificación y disciplina **ODD** para optimizar costo, latencia y calidad técnica.

### 1.1 Entorno y modo de operación

- **Entorno:** `Gentle Shell` (harness **el Gentleman / Pi**).
- **Modo de trabajo:** **Full Orquestación** — el agente orquestador coordina el ciclo completo por fases y delega unidades acotadas a subagentes especializados, manteniendo una ventana de contexto limpia para decisiones de arquitectura y revisión.

### 1.2 Estrategia de modelos y optimización de costos

| Rol en el flujo | Modelo / Agente | Responsabilidad y criterio de costo |
|---|---|---|
| **Orquestador principal** | **Gemini Neon (High)** | Modelo de mayor capacidad de razonamiento (y mayor costo por token), reservado para planificación, auditoría crítica de requerimientos del PO, diseño arquitectónico, coordinación de tareas, verificación y toma de decisiones. |
| **Subagente ejecutor** | **Gemini Hydrogen (High)** | Modelo delegado para implementar cada unidad de trabajo de forma acotada, operando sobre **superficies de edición explícitas** definidas por el orquestador. |
| **Exploración en paralelo** | `gentle-ai-explore` | Subagente de solo lectura dedicado al mapeo del repositorio y verificación de archivos/contratos en paralelo sin saturar el contexto del orquestador. |
| **Verificación independiente** | `gentle-ai-verify` | Subagente independiente encargado de ejecutar auditorías de seguridad, pruebas HTTP en vivo contra PostgreSQL y validación de cumplimiento antes de cerrar hitos críticos. |

### 1.3 Metodología ODD (Organic Driven Development)

`Gentle Shell` aplica **ODD (Organic Driven Development)** para equilibrar velocidad, orden y confiabilidad según el riesgo real de cada cambio:

- **Dimensionamiento proporcional al riesgo:** evita ceremonias innecesarias en ajustes simples y concentra el rigor donde realmente protege el sistema.
- **Seguimiento estructurado en tareas multi-fase:** mantiene trazabilidad de especificaciones (`S#`), unidades de trabajo (`T#`), decisiones y hallazgos durante todo el proyecto.
- **TDD y verificación independiente selectiva:** activa ciclos estrictos de prueba previa (RED → GREEN → PRESERVE) y auditoría independiente (`gentle-ai-verify`) en áreas críticas como autenticación JWT, RBAC, validaciones UPC-A, ETL de `data/productos.csv` y endpoints públicos (`/health`).

### 1.4 Stack y herramientas de ejecución

| Categoría | Herramienta / Tecnología | Rol en el proyecto |
|---|---|---|
| **Entorno de ejecución** | **Node.js 22**, **pnpm 12.4.1** (monorepo workspaces) | Gestión de paquetes, scripts unificados y compilación entre API y frontend |
| **Infraestructura local** | **Docker** + **PostgreSQL 16** (`docker-compose.yml`) | Base de datos relacional aislada y API opcional contenedorizada (`--profile app`) con healthcheck |
| **Stack de aplicación** | **NestJS 11**, **Prisma ORM 6**, **Next.js 15 (App Router)**, **React 19**, **Tailwind CSS 4** | Backend REST + acceso tipado a datos + frontend con patrón BFF |

---

## 2. Cómo se utilizó la IA

El uso de IA se estructuró como una herramienta dirigida por criterio humano (el candidato valida cada decisión arquitectónica antes de pasar a código):

1. **Auditoría crítica de especificaciones (`PruebaTecnica_Productos_UPC.pdf`):** Dado que las historias de usuario fueron redactadas por un Product Owner (PO) sin perfil técnico, la IA se empleó para detectar requerimientos que introducían vulnerabilidades de seguridad, inconsistencias HTTP o pérdida de integridad de datos, proponiendo alternativas alineadas con estándares de producción.
2. **Inspección automatizada de datos (`data/productos.csv`):** Se analizaron las 120 filas de datos (121 líneas con encabezado) para identificar las 20 anomalías reales del archivo origen y definir una política estricta y auditable entre saneamiento determinístico y rechazo trazable.
3. **Planificación arquitectónica antes de implementar:** Se definió la estructura del monorepo (`apps/api`, `apps/web`), la elección de Prisma ORM y un roadmap por fases (Fase 0 entorno, Fase 1 obligatorios `HU-01..HU-04`, Fase 2 extras `HU-E1..HU-E3`) con historial incremental de commits.
4. **Implementación y verificación con revisión crítica:** Durante Fase 0, Fase 1 y Fase 2 se consolidó una batería de **71 pruebas en 12 suites** en Jest (`pnpm test`) organizadas bajo `apps/api/src/test/` (espejando la estructura de `apps/api/src/`), incluyendo pruebas HTTP/DI integradas de `AuthModule` y `ProductsModule` (`HU-E1`), `GET /health` + Dockerfile/Compose (`HU-E2`) y selects dependientes Categoría → SubCategoría (`HU-E3`). Adicionalmente, se ejecutó una **auditoría E2E con Playwright en Chromium real (`pnpm test:e2e`)** que verificó **7/7 escenarios** de punta a punta (commit `fd2e5b3`) contra PostgreSQL + NestJS + Next.js.

---

## 3. Matriz de criterio (Qué se aceptó, modificó y descartó)

### 3.1 Arquitectura y entorno

| Decisión | Estado | Justificación |
|---|---|---|
| Stack obligatorio: NestJS + Next.js + PostgreSQL 16 (`docker-compose.yml`) | **Aceptado** | Requisito excluyente de la evaluación. Se mantiene `docker-compose.yml` para PostgreSQL 16 (puerto `5432`) y se añade perfil opcional `app` para la API contenedorizada. |
| Monorepo con `pnpm workspaces` (`apps/api`, `apps/web`, `data/`, `ia/`) | **Aceptado** | Mantiene API (puerto `3000`) y Front (puerto `3001`) desacoplados pero con scripts y tooling unificados en un solo repositorio. |
| **Prisma ORM** con migraciones y cliente tipado | **Aceptado** | Elegido y confirmado sobre TypeORM por su esquema declarativo, migraciones reproducibles y tipado fuerte end-to-end en TypeScript. |
| Next.js App Router como **BFF (Backend for Frontend)** | **Modificado / Elevado** | En lugar de que el navegador almacene secretos o tokens en `localStorage`, los Route Handlers del servidor Next.js gestionan la sesión mediante cookies `HttpOnly`. |

### 3.2 Trampas y anti-patrones del PO en `PruebaTecnica_Productos_UPC.pdf` (16 hallazgos)

| # | Propuesta del PO en el PDF | Decisión | Alternativa adoptada y motivo técnico |
|---|---|---|---|
| 1 | `GET /auth/login?username=...&password=...` | **Descartado -> Modificado** | `POST /auth/login` con JSON en body (`{ email, password }`). Evita exponer contraseñas en URL, logs de servidor/proxy, historial y `Referer`. |
| 2 | `X-Jwt-Secret` / `NEXT_PUBLIC_JWT_SECRET` enviado por el cliente | **Descartado** | `JWT_SECRET` vive exclusivamente en el servidor (`apps/api`). Aceptar el secreto desde el cliente permite falsificar cualquier token y rol. |
| 3 | JWT sin expiración | **Descartado -> Modificado** | Token HS256 con expiración explícita (`JWT_EXPIRES_IN`, por defecto `1h`). Un token sin caducidad compromete la sesión indefinidamente ante una fuga. |
| 4 | Guardar el JWT en `localStorage` | **Descartado -> Modificado** | Sesión gestionada en cookie `HttpOnly` (`SameSite=Lax`, `Path=/`) desde el BFF de Next.js, mitigando robo por XSS. |
| 5 | Enviar `token` dentro del body en crear/editar/eliminar | **Descartado -> Modificado** | Header estándar `Authorization: Bearer <token>` (y respaldo de cookie `HttpOnly`), separando transporte de autenticación del payload de dominio. |
| 6 | Contraseñas legibles en BD para soporte | **Descartado** | Hash unidireccional con `bcrypt` (cost `10`). Almacenar contraseñas en texto plano expone todas las credenciales ante cualquier lectura no autorizada. |
| 7 | `401` diferenciando "usuario no existe" vs "contraseña incorrecta" | **Descartado -> Modificado** | Respuesta `401` genérica e idéntica (`"Invalid credentials"`) con comparación `bcrypt` en tiempo constante, evitando enumeración de usuarios. |
| 8 | `GET /products/:id/delete` para eliminar desde un enlace | **Descartado -> Modificado** | `DELETE /products/:id` protegido con JWT + rol `admin` y confirmación explícita en UI. `GET` debe ser seguro e idempotente; eliminar por `GET` habilita CSRF trivial y prefetch accidental. |
| 9 | CORS abierto a cualquier origen (`*`) | **Descartado -> Modificado** | Lista blanca explícita vía `CORS_ORIGIN` (por defecto `http://localhost:3001`, ignorando `*`), evitando peticiones cruzadas desde orígenes arbitrarios. |
| 10 | Guardar `UpcCode` como campo numérico | **Descartado -> Modificado** | `VARCHAR(12)` (`String` en Prisma) con validación `^\d{12}$` y dígito verificador UPC-A módulo 10. Preserva ceros a la izquierda (`010433218194`) y evita truncamiento o notación científica. |
| 11 | Validar unicidad trayendo todo el catálogo al Front | **Modificado** | Restricción `UNIQUE` en PostgreSQL sobre `upcCode` con respuesta `409 Conflict` en la API (evita race conditions y sobrecarga de red/memoria). |
| 12 | Enviar `DateAdded`, `AddedBy`, `UpdatedDate`, `ModifiedBy` desde el Front | **Descartado -> Modificado** | Auditoría **server-derived**: la API deriva autoría del email autenticado en el JWT y marcas de tiempo UTC del servidor (conservando histórico solo durante el seed del CSV). |
| 13 | Exponer mensaje técnico completo y detalle interno en errores `500` | **Descartado -> Modificado** | Filtro global `AllExceptionsFilter` que registra el error completo con un `requestId` (`X-Request-Id`) en logs del servidor y devuelve un `500` sanitizado con dicho `requestId`. |
| 14 | Incluir `.env` real dentro del repositorio Git | **Descartado** | `.gitignore` excluye archivos `.env` secretos; se versiona únicamente `.env.example` y se documenta el arranque en [`README.md`](../README.md). |
| 15 | Exponer `POST /load` público sin autenticación | **Descartado -> Modificado** | Sustituido por un comando CLI idempotente (`pnpm db:seed`) documentado en [`README.md`](../README.md), evitando superficie pública de re-ingesta sin autenticación. |
| 16 | Cargar todas las filas del CSV "tal como vienen" | **Modificado** | Parser RFC 4180 + normalización determinística segura + rechazo con reporte trazable de filas corruptas (ver sección 3.3). |

### 3.3 Tratamiento real implementado sobre `data/productos.csv` (106 válidas / 14 rechazadas)

El archivo [`data/productos.csv`](../data/productos.csv) contiene **121 líneas** (1 encabezado + **120 filas de datos**). Al implementar el parser en `apps/api/src/common/import/csv-import.ts`, se consolidó el criterio definitivo para las 20 anomalías:

- **Aceptadas con preservación o normalización determinística (6 casos -> 106 productos válidos en total):**
  - `Id=102` (L24): UPC con cero a la izquierda (`010433218194`) -> preservado intacto como `VARCHAR(12)`.
  - `Id=107` (L54): UPC con espacios laterales (`" 863794026546 "`) -> `trim()` a `863794026546`.
  - `Id=108` (L62): códigos en minúsculas (`lac`, `lac-yog`) -> normalización a mayúsculas (`LAC`, `LAC-YOG`).
  - `Id=109` (L67): descripción entrecomillada con comas (`"Galletas de Avena, Pasas y Miel 300g"`) -> lectura RFC 4180.
  - `Id=110` (L72): descripción entrecomillada con comillas escapadas (`"Agua ""Premium"" Alcalina 600ml"`) -> lectura RFC 4180.
  - `Id=50` (L96): fila con `sourceId=50` repetido respecto a L59, pero producto y UPC válidos y distintos (`Té Helado Limón 500ml`, `641395376723`). **Decisión final:** al usar `id` autoincremental como PK en PostgreSQL y `upcCode` como clave única de negocio, se guarda `sourceId` como metadato trazable y se **aceptan** ambos productos válidos.
- **Rechazadas con reporte trazable por línea y motivo (14 filas exactas: L11, L17, L32, L39, L45, L49, L76, L81, L86, L91, L101, L106, L111, L116):**
  - Duplicados de `UpcCode` (`Id=101` L11, `Id=2` L17).
  - UPC malformados o con pérdida de datos (`Id=103` L32 de 11 dígitos, `Id=104` L39 `4.24E+11`, `Id=105` L45 letra `O`, `Id=106` L49 dígito verificador UPC-A inválido).
  - Campos obligatorios vacíos o incoherencia jerárquica (`Id=111` L76 descripción vacía, `Id=112` L81 `BEB` vs `LAC-LEC`, `Id=113` L86 categoría vacía, `Id=114` L91 subcategoría vacía).
  - Fechas inválidas, sin estándar ISO-8601 UTC o invertidas y error de columnas (`Id=115` L101 `2026-02-30`, `Id=116` L106 `15/03/2026 10:00` rechazado bajo política estricta `YYYY-MM-DDTHH:mm:ssZ` para no inferir zona horaria ambigua, `Id=117` L111 `UpdatedDate < DateAdded`, `Id=118` L116 10 columnas por coma sin comillas).

---

## 4. Hallazgos técnicos corregidos durante la implementación (Fase 0, Fase 1 y Fase 2)

Durante la revisión y verificación práctica del código generado por IA, se detectaron y corrigieron los siguientes puntos concretos:

1. **`pnpm` 12 y scripts de compilación de Prisma (`allowBuilds`):** En `pnpm@12.4.1`, los scripts post-instalación quedan bloqueados por defecto; fue necesario declarar explícitamente `allowBuilds` en `pnpm-workspace.yaml` para `@prisma/client`, `@prisma/engines`, `esbuild` y `prisma` para habilitar `prisma generate`.
2. **Inyección de configuración en `JwtModule` (`register` -> `registerAsync`):** Se reemplazó la configuración estática `JwtModule.register` por `JwtModule.registerAsync` inyectando `ConfigService`, garantizando que `JWT_SECRET` y `JWT_EXPIRES_IN` se resuelvan después de cargar `.env` vía `ConfigModule.forRoot({ isGlobal: true })`.
3. **Ruta de arranque compilada en `apps/api/package.json`:** En la verificación independiente posterior a Auth se detectó que `nest build` emite `dist/src/main.js` (al compilar desde la raíz del paquete incluyendo `prisma/`), mientras el script `"start"` apuntaba a `dist/main.js`. Se corrigió a `node dist/src/main.js`.
4. **Sondas independientes de seguridad y RBAC (12 pruebas en tiempo de ejecución):** Antes de pasar a productos, un verificador independiente probó la API arrancada contra PostgreSQL validando: ausencia de leaks en `401` genérico, rechazo de tokens forjados o alterados vía header, expiración JWT, bloqueo `403` a `manager` en rutas `@Roles('admin')`, sanitización `500` con `X-Request-Id` y validación estricta de payloads (`whitelist` + `forbidNonWhitelisted`).
5. **Desglose final del ETL CSV (`106` válidos / `14` rechazados):** Se ajustó el criterio preliminar de Fase 0 sobre `Id=50` (aceptado por tener `upcCode` único y válido) e `Id=116` (rechazado por política estricta UTC ISO-8601), verificando además idempotencia en doble ejecución real de `pnpm db:seed` (`0` creados y `106` omitidos en la segunda corrida).
6. **Revisión técnica Fase 2 — `@Res({ passthrough: true })` en `HealthController`:** En `apps/api/src/health/health.controller.ts`, cuando falla `SELECT 1`, fijar `res.status(HttpStatus.SERVICE_UNAVAILABLE)` mediante `@Res({ passthrough: true })` permite devolver el JSON estructurado `{ status: 'error', api: 'up', database: 'down', timestamp }` sin lanzar una `HttpException` que habría sido interceptada y sobrescrita por `AllExceptionsFilter`.
7. **Revisión técnica Fase 2 — `profiles: ["app"]` en `docker-compose.yml`:** Declarar el servicio contenedorizado `api` bajo `profiles: ["app"]` evita que `docker compose up -d` levante el contenedor ocupando el puerto `3000`, preservando el flujo de desarrollo local (`pnpm dev:api`) y habilitando el despliegue contenedorizado con healthcheck mediante `docker compose --profile app up -d --build`.
8. **Auditoría E2E — Aislamiento de compilación Next.js (`NEXT_DIST_DIR`):** En `apps/web/next.config.ts` se configuró `distDir: process.env.NEXT_DIST_DIR || ".next"` para que una corrida E2E aislada (`NEXT_DIST_DIR=.next-e2e`) no colisione ni corrompa la carpeta `.next` cuando exista un servidor `next dev` abierto en paralelo.
9. **Auditoría E2E — Acotación del selector `[role="alert"]` en el formulario de login:** Next.js App Router inyecta un elemento `<next-route-announcer role="alert">` vacío en el DOM; en modo estricto de Playwright, `getByRole("alert")` encontraba dos nodos y fallaba. Se acotó el selector en `apps/web/e2e/auth-and-security.spec.ts` a `form [role="alert"]` (`page.locator("form").getByRole("alert")`).

---

## 5. Índice de documentos en `ia/`

| Carpeta | Archivo | Contenido |
|---|---|---|
| `ia/prompts/` | [`00-prompt-inicial.md`](./prompts/00-prompt-inicial.md) | Prompt inicial del candidato con contexto del PO no técnico, análisis previo y confirmación de Prisma / Fase 0 |
| `ia/prompts/` | [`01-fase-0-y-fase-1.md`](./prompts/01-fase-0-y-fase-1.md) | Registro de aprobaciones de Fase 0, resolución del conflicto de puerto `5432` en PostgreSQL y avance de Fase 1 |
| `ia/prompts/` | [`02-fase-2-extras.md`](./prompts/02-fase-2-extras.md) | Autorización explícita de Fase 2 (`ok procede con la fase 2`) y alcance de `HU-E1`, `HU-E2` y `HU-E3` |
| `ia/prompts/` | [`03-ajustes-finales.md`](./prompts/03-ajustes-finales.md) | Reorganización de pruebas bajo `apps/api/src/test/` y documentación explícita del flujo `Gentle Shell` + Full Orquestación + `ODD` |
| `ia/prompts/` | [`04-auditoria-e2e-playwright.md`](./prompts/04-auditoria-e2e-playwright.md) | Solicitud de auditoría E2E con Playwright sobre rutas críticas y confirmación explícita del candidato (`ok si procede`) |
| `ia/prompts/` | [`05-mejoras-produccion.md`](./prompts/05-mejoras-produccion.md) | Revisión crítica de versiones `latest`, estado/fetch en Frontend y brechas de endurecimiento para paso a producción |
| `ia/planes/` | [`00-analisis-y-plan-inicial.md`](./planes/00-analisis-y-plan-inicial.md) | Auditoría exhaustiva de las 16 trampas del PDF, las 20 anomalías del CSV, arquitectura del monorepo y plan por fases |
| `ia/planes/` | [`01-implementacion-fase-1.md`](./planes/01-implementacion-fase-1.md) | Resumen técnico de la implementación de Fase 1 (`HU-01` a `HU-04`), contratos REST, BFF e historial de commits |
| `ia/planes/` | [`02-extras-fase-2.md`](./planes/02-extras-fase-2.md) | Resumen técnico de Fase 2 (`HU-E1` suites HTTP/DI, `HU-E2` `/health` + Docker Compose, `HU-E3` selects dependientes) e historial de commits |
| `ia/planes/` | [`03-auditoria-e2e-playwright.md`](./planes/03-auditoria-e2e-playwright.md) | Reporte técnico de la auditoría E2E en Chromium (`7/7` aprobados, aislamiento `NEXT_DIST_DIR`, puertos `3100`/`3101`, limpieza BD y commit `fd2e5b3`) |
| `ia/planes/` | [`04-mejoras-produccion.md`](./planes/04-mejoras-produccion.md) | Auditoría de versiones instaladas vs `latest` estable, migración RSC/PPR + TanStack Query y endurecimiento Backend/Frontend para producción |

> [!NOTE]
> **Auditoría de paso a producción:** La entrega actual priorizó estabilidad comprobada (`Next.js 15.5.29`, `NestJS 11.2.12`, `Prisma 6.19.3`, `TypeScript 5.9.3`) para asegurar compatibilidad en una prueba acotada. La hoja de ruta hacia las ramas `latest` estables (`Next.js 16.5.1`, `React 19.3.1`, `NestJS 12.6.3`, `Prisma 7.10.1`, `TypeScript 7.0.2`), la refactorización de `ProductsCatalog` (`RSC + PPR` y `TanStack Query`) y el endurecimiento de seguridad/observabilidad están documentados en [`04-mejoras-produccion.md`](./planes/04-mejoras-produccion.md).
