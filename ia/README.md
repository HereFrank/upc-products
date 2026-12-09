# Documentación del Uso de IA — Catálogo de Productos UPC

Esta carpeta registra de forma transparente las herramientas de inteligencia artificial utilizadas, los prompts ejecutados, los planes técnicos elaborados y el criterio de ingeniería aplicado durante el desarrollo de la prueba técnica **Catálogo de Productos UPC**.

> [!NOTE]
> El documento refleja el estado al cierre de la **Fase 0 (Preparación de entorno y estructura)**. La matriz de criterio y los registros de prompts/planes se actualizarán incrementalmente al finalizar la **Fase 1** y la **Fase 2**.

---

## 1. Herramientas utilizadas

| Categoría | Herramienta / Tecnología | Rol en el flujo de trabajo |
|---|---|---|
| **Asistente agéntico** | **Pi / Gentle Shell** (flujo agéntico estructurado con delegación y verificación) | Orquestación de tareas por fases, lectura de especificaciones, auditoría técnica y ejecución controlada |
| **Modelo de lenguaje** | **Gemini** | Razonamiento arquitectónico, detección de anti-patrones del PO, diseño de plan y generación guiada de documentación y código |
| **Entorno de ejecución** | **Node.js 22**, **pnpm** (monorepo workspaces) | Gestión de paquetes y scripts unificados entre API y frontend |
| **Infraestructura local** | **Docker** + **PostgreSQL 16** (`docker-compose.yml`) | Base de datos relacional aislada y reproducible |
| **Stack de aplicación** | **NestJS**, **Prisma ORM**, **Next.js (App Router)** | Backend REST + acceso tipado a datos + frontend con patrón BFF |

---

## 2. Cómo se utilizó la IA

El uso de IA se estructuró como una herramienta dirigida por criterio humano (el candidato valida cada decisión arquitectónica antes de pasar a código):

1. **Auditoría crítica de especificaciones (`PruebaTecnica_Productos_UPC.pdf`):** Dado que las historias de usuario fueron redactadas por un Product Owner (PO) sin perfil técnico, la IA se empleó para detectar requerimientos que introducían vulnerabilidades de seguridad, inconsistencias HTTP o pérdida de integridad de datos, proponiendo alternativas alineadas con estándares de producción.
2. **Inspección automatizada de datos (`data/productos.csv`):** Se analizaron las 120 filas de datos (121 líneas con encabezado) para identificar las 20 anomalías reales del archivo origen y diseñar reglas determinísticas de normalización frente a rechazo trazable.
3. **Planificación arquitectónica antes de implementar:** Se definió la estructura del monorepo (`apps/api`, `apps/web`), la elección de Prisma ORM y un roadmap por fases (Fase 0 entorno, Fase 1 obligatorios `HU-01..HU-04`, Fase 2 extras `HU-E1..HU-E3`) con historial incremental de commits.
4. **Desarrollo incremental con revisión humana:** Cada fase requiere aprobación explícita del candidato tras revisar las decisiones técnicas propuestas.

---

## 3. Matriz de criterio (Qué se aceptó, modificó y descartó)

### 3.1 Arquitectura y entorno

| Decisión | Estado | Justificación |
|---|---|---|
| Stack obligatorio: NestJS + Next.js + PostgreSQL 16 (`docker-compose.yml`) | **Aceptado** | Requisito excluyente de la evaluación. Se mantiene intacto `docker-compose.yml` para PostgreSQL 16 (puerto `5432`). |
| Monorepo con `pnpm workspaces` (`apps/api`, `apps/web`, `data/`, `ia/`) | **Aceptado** | Mantiene API (puerto `3000`) y Front (puerto `3001`) desacoplados pero con scripts y tooling unificados en un solo repositorio. |
| **Prisma ORM** con migraciones y cliente tipado | **Aceptado** | Elegido y confirmado sobre TypeORM por su esquema declarativo, migraciones reproducibles y tipado fuerte end-to-end en TypeScript. |
| Next.js App Router como **BFF (Backend for Frontend)** | **Modificado / Elevado** | En lugar de que el navegador almacene secretos o tokens en `localStorage`, los Route Handlers del servidor Next.js gestionan la sesión mediante cookies `HttpOnly`. |

### 3.2 Trampas y anti-patrones del PO en `PruebaTecnica_Productos_UPC.pdf` (16 hallazgos)

| # | Propuesta del PO en el PDF | Decisión | Alternativa adoptada y motivo técnico |
|---|---|---|---|
| 1 | `GET /auth/login?username=...&password=...` | **Descartado -> Modificado** | `POST /auth/login` con JSON en body. Evita exponer contraseñas en URL, logs de servidor/proxy, historial y `Referer`. |
| 2 | `X-Jwt-Secret` / `NEXT_PUBLIC_JWT_SECRET` enviado por el cliente | **Descartado** | `JWT_SECRET` vive exclusivamente en el servidor (`apps/api`). Aceptar el secreto desde el cliente permite falsificar cualquier token y rol. |
| 3 | JWT sin expiración | **Descartado -> Modificado** | Token con expiración explícita (`JWT_EXPIRES_IN`, ej. `1h`–`8h`). Un token sin caducidad compromete la sesión indefinidamente ante una fuga. |
| 4 | Guardar el JWT en `localStorage` | **Descartado -> Modificado** | Sesión gestionada en cookie `HttpOnly` (`SameSite=Lax`, `Path=/`) desde el BFF de Next.js, mitigando robo por XSS. |
| 5 | Enviar `token` dentro del body en crear/editar/eliminar | **Descartado -> Modificado** | Header estándar `Authorization: Bearer <token>` (inyectado por el BFF hacia NestJS), separando transporte de autenticación del payload de dominio. |
| 6 | Contraseñas legibles en BD para soporte | **Descartado** | Hash unidireccional con `bcrypt` (cost >= 10). Almacenar contraseñas en texto plano expone todas las credenciales ante cualquier lectura no autorizada. |
| 7 | `401` diferenciando "usuario no existe" vs "contraseña incorrecta" | **Descartado -> Modificado** | Respuesta `401` genérica e idéntica para ambos casos, evitando ataques de enumeración de usuarios. |
| 8 | `GET /products/:id/delete` para eliminar desde un enlace | **Descartado -> Modificado** | `DELETE /products/:id` con confirmación explícita en UI. `GET` debe ser seguro e idempotente; eliminar por `GET` abre la puerta a CSRF trivial y prefetch accidental. |
| 9 | CORS abierto a cualquier origen (`*`) | **Descartado -> Modificado** | Lista blanca explícita vía `CORS_ORIGINS` (por defecto `http://localhost:3001`), evitando peticiones cruzadas desde orígenes arbitrarios. |
| 10 | Guardar `UpcCode` como campo numérico | **Descartado -> Modificado** | `VARCHAR(12)` (`String` en Prisma) con validación `^\d{12}$`. Preserva ceros a la izquierda (ej. `010433218194`) y evita truncamiento o notación científica. |
| 11 | Validar unicidad trayendo todo el catálogo al Front | **Modificado** | Restricción `UNIQUE` en PostgreSQL sobre `upc_code` con respuesta `409 Conflict` en la API (evita race conditions y sobrecarga de red/memoria). |
| 12 | Enviar `DateAdded`, `AddedBy`, `UpdatedDate`, `ModifiedBy` desde el Front | **Descartado -> Modificado** | Auditoría **server-derived**: la API deriva autoría del usuario autenticado en el JWT y marcas de tiempo UTC del servidor (conservando histórico solo durante el seed del CSV). |
| 13 | Exponer mensaje técnico completo y detalle interno en errores `500` | **Descartado -> Modificado** | Filtro global de excepciones que registra el detalle completo en logs del servidor con un `requestId` y devuelve al cliente un error `500` sanitizado con dicho `requestId`. |
| 14 | Incluir `.env` real dentro del repositorio Git | **Descartado** | `.gitignore` excluye archivos `.env` secretos; se versiona únicamente `.env.example` y se documenta el arranque en `README.md`. |
| 15 | Exponer `POST /load` público sin autenticación | **Descartado -> Modificado** | Sustituido por un comando CLI idempotente (`seed`) ejecutable desde terminal y documentado en `README.md`, evitando superficie pública de re-ingesta sin auth. |
| 16 | Cargar todas las filas del CSV "tal como vienen" | **Modificado** | Parser RFC 4180 + normalización determinística segura + rechazo con reporte trazable de filas corruptas (ver sección 3.3). |

### 3.3 Anomalías en `data/productos.csv` (20 hallazgos)

El archivo contiene **121 líneas** (1 encabezado + 120 filas: IDs `1..100`, `101..118` y 2 filas con `Id` repetido `2` y `50`). Se definió una frontera estricta entre saneamiento seguro y rechazo trazable:

- **Aceptadas mediante parser RFC 4180 y normalización determinística segura (5 casos):**
  - `Id=102` (lín. 24): UPC con cero a la izquierda (`010433218194`) -> preservado intacto como `VARCHAR(12)`.
  - `Id=107` (lín. 54): UPC con espacios laterales (` 863794026546 `) -> `trim()` a `863794026546`.
  - `Id=108` (lín. 62): códigos en minúsculas (`lac`, `lac-yog`) -> normalización a mayúsculas (`LAC`, `LAC-YOG`).
  - `Id=109` (lín. 67): descripción entrecomillada con comas (`"Galletas de Avena, Pasas y Miel 300g"`) -> lectura correcta mediante parser RFC 4180.
  - `Id=110` (lín. 72): descripción entrecomillada con comillas escapadas (`"Agua ""Premium"" Alcalina 600ml"`) -> lectura correcta mediante parser RFC 4180.
  - *(Nota sobre `Id=116`, lín. 106)*: fecha `15/03/2026 10:00` (`DD/MM/YYYY HH:mm`) puede normalizarse de forma determinística a UTC ISO 8601 (`2026-03-15T10:00:00Z`) bajo supuesto documentado, o reportarse como advertencia.
- **Rechazadas con reporte detallado en el resumen del seed (sin corromper PostgreSQL):**
  - Duplicados de `UpcCode` o `Id` (`Id=101` lín. 11, `Id=2` duplicado lín. 17, `Id=50` colisión de `Id` lín. 96).
  - UPC malformados o con pérdida de datos (`Id=103` lín. 32 de 11 dígitos y colisión potencial con `Id=102`; `Id=104` lín. 39 notación científica `4.24E+11`; `Id=105` lín. 45 letra `O`; `Id=106` lín. 49 dígito verificador UPC-A inválido).
  - Campos obligatorios vacíos o incoherencia referencial (`Id=111` lín. 76 descripción vacía; `Id=112` lín. 81 `BEB` vs `LAC-LEC`; `Id=113` lín. 86 categoría vacía; `Id=114` lín. 91 subcategoría vacía).
  - Fechas inválidas o invertidas y estructura rota (`Id=115` lín. 101 `2026-02-30`; `Id=117` lín. 111 `UpdatedDate < DateAdded`; `Id=118` lín. 116 coma sin comillas que genera 10 columnas).

> [!IMPORTANT]
> El detalle completo de cada trampa, cada línea del CSV y el plan de implementación por fases se encuentra en [00-analisis-y-plan-inicial.md](./planes/00-analisis-y-plan-inicial.md).

---

## 4. Índice de documentos en `ia/`

| Carpeta | Archivo | Contenido |
|---|---|---|
| `ia/prompts/` | [00-prompt-inicial.md](./prompts/00-prompt-inicial.md) | Prompt inicial del candidato con contexto del PO no técnico, análisis previo y confirmación de Prisma / Fase 0 |
| `ia/planes/` | [00-analisis-y-plan-inicial.md](./planes/00-analisis-y-plan-inicial.md) | Auditoría exhaustiva de las 16 trampas del PDF, las 20 anomalías del CSV, arquitectura del monorepo y plan por fases |
