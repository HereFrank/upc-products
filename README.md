# Catálogo de Productos UPC

Sistema full-stack de gestión de catálogo de productos identificados por código **UPC-A de 12 dígitos**, con autenticación **JWT (HS256)**, control de acceso basado en roles (**RBAC**: `admin` y `manager`), auditoría derivada en servidor, healthcheck de API/BD (`GET /health`) y carga inicial idempotente desde `data/productos.csv`.

> [!NOTE]
> **Estado de pruebas:**
> - **Unitarias e integración API (`pnpm test`):** **12 suites passed / 71 tests passed** (cobertura HTTP + DI de seguridad, trampas del PO, RBAC, CRUD UPC-A, ETL CSV y `GET /health`).
> - **End-to-End en navegador (`pnpm test:e2e`):** **7/7 escenarios E2E aprobados en Chromium** contra PostgreSQL + NestJS + Next.js (`apps/web/e2e/`, commit `fd2e5b3`).

---

## 1. Stack tecnológico

| Capa | Tecnología | Puerto | Ubicación |
|---|---|---|---|
| **Backend API** | **NestJS 11** + **Prisma ORM 6** + `class-validator` + `passport-jwt` + `bcryptjs` | `3000` | `apps/api` |
| **Frontend Web** | **Next.js 15 (App Router)** + **React 19** + **Tailwind CSS 4** (patrón BFF) | `3001` | `apps/web` |
| **Base de datos** | **PostgreSQL 16** (`postgres:16-alpine` vía Docker Compose) | `5432` | [`docker-compose.yml`](./docker-compose.yml) |
| **Monorepo** | **pnpm workspaces** (`pnpm@12.4.1`) | — | [`package.json`](./package.json) |
| **API contenedorizada (opcional)** | **NestJS 11** (`--profile app` con healthcheck en `/health`) | `3000` | [`apps/api/Dockerfile`](./apps/api/Dockerfile) |
| **Cliente DB (opcional)** | **Adminer 4.8.1** (`--profile tools`) | `8080` | [`docker-compose.yml`](./docker-compose.yml) |

> [!NOTE]
> La trazabilidad completa del análisis técnico, prompts, planes por fase y decisiones de ingeniería frente a los requerimientos del Product Owner está documentada en [`ia/README.md`](./ia/README.md).

---

## 2. Requisitos previos

- **Node.js** `20 LTS` o `22 LTS` (`>=20.0.0`).
- **pnpm** `12.x` (`corepack enable` o instalación global de `pnpm`).
- **Docker Desktop** / **Docker Compose v2** en ejecución.
- **Puertos locales disponibles:**
  - `5432`: PostgreSQL 16
  - `3000`: API NestJS (`@upc/api`, local con `pnpm dev:api` o contenedorizada con `--profile app`)
  - `3001`: Aplicación Next.js (`@upc/web`)
  - `8080`: Adminer (solo si se habilita `--profile tools`)

---

## 3. Variables de entorno y decisión de seguridad

Por buenas prácticas de seguridad (**OWASP**), el archivo local `.env` con secretos reales **NO se versiona en el repositorio público** (está excluido explícitamente en [`.gitignore`](./.gitignore)). En su lugar se distribuye la plantilla de referencia [`.env.example`](./.env.example); basta con copiarla a `.env` antes de levantar Docker y las aplicaciones.

| Variable | Servicio | Descripción |
|---|---|---|
| `POSTGRES_DB` | PostgreSQL / Compose | Nombre de la base de datos (por defecto `productos_upc`). |
| `POSTGRES_USER` | PostgreSQL / Compose | Usuario de base de datos (por defecto `prueba`). |
| `POSTGRES_PASSWORD` | PostgreSQL / Compose | Contraseña local de desarrollo para PostgreSQL. |
| `POSTGRES_PORT` | Compose | Puerto expuesto en host hacia PostgreSQL (por defecto `5432`). |
| `DATABASE_URL` | `apps/api` (Prisma) | Cadena de conexión PostgreSQL usada por Prisma Migrate, Prisma Client y el seed CLI. |
| `JWT_SECRET` | `apps/api` | Secreto HMAC-SHA256 exclusivamente **server-side** (en producción exige >= 32 caracteres). Nunca se expone al navegador ni se acepta por headers. |
| `JWT_EXPIRES_IN` | `apps/api` | Tiempo de vida del token JWT (por defecto `1h`). |
| `CORS_ORIGIN` | `apps/api` | Lista blanca de orígenes permitidos separados por coma (por defecto `http://localhost:3001`; rechaza `*`). |
| `PORT` | `apps/api` | Puerto HTTP de NestJS (por defecto `3000`). |
| `API_URL` | `apps/web` (BFF) | URL base del backend consumida exclusivamente por los Route Handlers / Server Components de Next.js (por defecto `http://localhost:3000`). |

---

## 4. Puesta en marcha desde cero

Ejecuta los siguientes comandos en la raíz del repositorio:

### 4.1 Configurar variables de entorno

```bash
cp .env.example .env
```

### 4.2 Levantar PostgreSQL 16 y verificar conectividad

```bash
docker compose up -d
docker compose ps
docker exec -it prueba-upc-db psql -U prueba -d productos_upc -c "SELECT 1;"
```

El contenedor `prueba-upc-db` debe aparecer como `healthy` y la consulta debe retornar `1`. Con `docker compose up -d` únicamente se levanta PostgreSQL en `:5432`, manteniendo libre el puerto `:3000` para desarrollo local con `pnpm dev:api`.

### 4.3 Instalar dependencias, migrar esquema y ejecutar carga inicial

```bash
pnpm install
pnpm db:migrate
pnpm db:seed
```

**Comportamiento del seed (`pnpm db:seed`):**
- Lee [`data/productos.csv`](./data/productos.csv) con un parser RFC 4180 (120 filas de datos).
- Es **100 % idempotente**: ejecutar `pnpm db:seed` dos veces seguidas no duplica categorías, subcategorías, productos ni usuarios (`skippedExisting` omite los existentes).
- Imprime un resumen JSON auditable con:
  - **106 productos válidos** importados en PostgreSQL.
  - **5 categorías** (`BEB`, `LAC`, `LIM`, `PAN`, `SNK`) y **17 subcategorías**.
  - **2 usuarios** de prueba con contraseñas hasheadas con `bcrypt` (cost `10`).
  - **14 filas rechazadas** reportadas con número de línea, `sourceId`, `upcCode` y motivo específico (sin corromper la base de datos).

### 4.4 Levantar Backend y Frontend en desarrollo

En dos terminales desde la raíz:

```bash
# Terminal 1 — API NestJS (http://localhost:3000)
pnpm dev:api

# Terminal 2 — Frontend Next.js (http://localhost:3001)
pnpm dev:web
```

### 4.5 Pruebas automatizadas y compilación (`HU-E1`)

```bash
pnpm test
pnpm build
```

- `pnpm test` ejecuta la suite Jest de `@upc/api` ubicada en `apps/api/src/test/` (espejando la estructura de `apps/api/src/`, **12 suites, 71 pruebas**):
  - **Validación y reglas de producto:** campos obligatorios en creación/actualización (`POST /products`, `PUT /products/:id`), formato UPC-A de 12 dígitos preservando ceros iniciales, dígito verificador módulo 10, pertenencia Categoría → SubCategoría y unicidad (`409 Conflict`).
  - **Autenticación y sesiones:** login (`POST /auth/login`), protección contra enumeración (`401` genérico idéntico para correo inexistente y contraseña incorrecta), emisión y verificación mediante cookies `HttpOnly` (`SameSite=Lax`) y header `Authorization: Bearer <token>`.
  - **Rechazo de trampas del PO:** bloqueo de `GET /auth/login` (`404`), rechazo de `X-Jwt-Secret`, tokens `alg=none` y `HS384`, rechazo de campos de auditoría/token enviados en el body (`400`) y bloqueo de `GET /products/:id/delete` (`404`).
  - **RBAC por rol:** acceso completo para `admin` vs solo lectura para `manager` (`403 Forbidden` en `POST`, `PUT`, `PATCH`, `DELETE`).
  - **ETL CSV e infraestructura:** parser RFC 4180 (`106` válidos / `14` rechazados), fechas UTC ISO-8601, filtro global `AllExceptionsFilter` con `X-Request-Id` y pruebas de `GET /health` (`200` / `503` sanitizado).
- `pnpm build` compila tanto `@upc/api` (`nest build`) como `@upc/web` (`next build`).

#### Pruebas End-to-End (Playwright en Chromium)

```bash
# Primera vez: instalar el navegador Chromium administrado por Playwright
pnpm --filter @upc/web exec playwright install chromium

# Ejecutar la auditoría E2E completa (7 escenarios en Chromium contra PostgreSQL + NestJS + Next.js)
pnpm test:e2e
```

La suite en `apps/web/e2e/` verifica **7 escenarios E2E** de punta a punta sobre navegador real (**PostgreSQL + API NestJS + Frontend Next.js BFF**), limpiando sus registros de prueba en `beforeAll`/`afterAll` para conservar intactos los **106 productos** del seed:

- **`apps/web/e2e/auth-and-security.spec.ts` (4 escenarios):**
  - Redirección sin sesión de `/products` hacia `/login`.
  - Respuesta `401` genérica e idéntica sin enumeración de cuentas ante correo inexistente vs contraseña incorrecta.
  - Persistencia de sesión mediante cookie `HttpOnly` tras recarga de página manteniendo `window.localStorage` y `document.cookie` limpios, más cierre de sesión efectivo (`logout`) con bloqueo posterior de `/products`.
  - Verificación en vivo de `GET /health` (`200` con `status: "ok"`, `api: "up"`, `database: "up"`) y rechazo de la trampa `GET /auth/login` (`404`).
- **`apps/web/e2e/products-admin-crud.spec.ts` (2 escenarios):**
  - Búsqueda exacta del UPC con cero a la izquierda (`010433218194`), inspección de detalle con auditoría UTC y vista `404` para ID inexistente.
  - Validación de campos obligatorios en formulario, selección dependiente Categoría → SubCategoría (**HU-E3**), manejo de duplicado `409 Conflict` y ciclo completo **crear → editar → recargar → eliminar con modal de confirmación**.
- **`apps/web/e2e/manager-rbac.spec.ts` (1 escenario):**
  - Control RBAC para el rol `manager`: ocultamiento de controles de creación, edición y eliminación en la UI, bloqueo de acceso directo a `/products/new` (`403`) y rechazo `403` en los endpoints de escritura del BFF/API (`POST` y `DELETE`).

### Opcional: API contenedorizada con healthcheck (`HU-E2`), Adminer y reinicio limpio

```bash
# Levantar PostgreSQL + API NestJS contenedorizada con healthcheck (http://localhost:3000/health)
docker compose --profile app up -d --build

# Levantar Adminer en http://localhost:8080 (servidor: db)
docker compose --profile tools up -d

# Reiniciar base de datos desde cero (borra volumen pgdata)
docker compose down -v
```

> [!TIP]
> El servicio `api` en [`docker-compose.yml`](./docker-compose.yml) usa `profiles: ["app"]`, por lo que `docker compose up -d` sigue levantando solo PostgreSQL en desarrollo local y `docker compose --profile app up -d --build` construye e inicia `prueba-upc-api` (`apps/api/Dockerfile`) esperando a que `db` esté `healthy` y verificando su salud contra `http://127.0.0.1:3000/health`.

---

## 5. Credenciales de prueba, guía de la API (`curl`) y Frontend (`HU-E2` / `HU-E3`)

### Usuarios precargados

| Email | Contraseña | Rol | Permisos |
|---|---|---|---|
| `admin@prueba.local` | `Admin123!` | `admin` | Lectura (`GET`) y mutaciones (`POST`, `PUT`, `PATCH`, `DELETE`) |
| `manager@prueba.local` | `Manager123!` | `manager` | Solo lectura (`GET`); cualquier mutación responde `403 Forbidden` |

### Ejemplos con `curl`

#### 1) Healthcheck público (`GET /health` — `HU-E2`)

Endpoint público sin autenticación que ejecuta `SELECT 1` sobre PostgreSQL:

```bash
curl -i http://localhost:3000/health
```

- **Base de datos operativa (`200 OK`):**

```json
{
  "status": "ok",
  "api": "up",
  "database": "up",
  "timestamp": "2026-12-09T20:00:00Z"
}
```

- **Base de datos inaccesible (`503 Service Unavailable`, sin filtrar detalles internos):**

```json
{
  "status": "error",
  "api": "up",
  "database": "down",
  "timestamp": "2026-12-09T20:00:00Z"
}
```

#### 2) Iniciar sesión (`POST /auth/login`)

```bash
TOKEN=$(curl -s -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@prueba.local","password":"Admin123!"}' \
  | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.accessToken);")

echo "$TOKEN"
```

#### 3) Listar productos con paginación y filtros (`GET /products`)

```bash
# Listado general (página 1, límite 10)
curl -s "http://localhost:3000/products?page=1&limit=10" \
  -H "Authorization: Bearer $TOKEN"

# Búsqueda por texto/UPC y filtro por categoría
curl -s "http://localhost:3000/products?search=Leche&categoryCode=LAC" \
  -H "Authorization: Bearer $TOKEN"
```

#### 4) Consultar categorías y subcategorías (`GET /categories`)

```bash
# Todas las categorías
curl -s http://localhost:3000/categories \
  -H "Authorization: Bearer $TOKEN"

# Subcategorías de una categoría específica
curl -s http://localhost:3000/categories/BEB/subcategories \
  -H "Authorization: Bearer $TOKEN"
```

#### 5) Crear producto (`POST /products` — solo `admin`)

```bash
curl -s -X POST http://localhost:3000/products \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "upcDescription": "Agua Natural Sin Gas 1L",
    "upcCode": "012345678905",
    "categoryCode": "BEB",
    "subCategoryCode": "BEB-AGU"
  }'
```

#### 6) Actualizar producto (`PUT /products/:id` — solo `admin`)

```bash
curl -s -X PUT http://localhost:3000/products/1 \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "upcDescription": "Agua Natural Sin Gas 1L Edición Especial",
    "upcCode": "012345678905",
    "categoryCode": "BEB",
    "subCategoryCode": "BEB-AGU"
  }'
```

#### 7) Eliminar producto (`DELETE /products/:id` — solo `admin`)

```bash
curl -s -X DELETE http://localhost:3000/products/1 \
  -H "Authorization: Bearer $TOKEN"
```

### Selección dependiente Categoría → SubCategoría en Frontend (`HU-E3`)

Tanto el formulario de creación/edición de producto (`apps/web/src/components/product-form.tsx`) como los filtros del catálogo (`apps/web/src/components/products-catalog.tsx`) implementan selección en cascada **Categoría → SubCategoría**:

- Al cambiar la **Categoría**, la interfaz limpia inmediatamente la **SubCategoría** seleccionada previamente y vacía las opciones anteriores para evitar combinaciones inconsistentes.
- Consulta dinámicamente `GET /categories/:categoryCode/subcategories` (a través del proxy BFF de Next.js) y deshabilita el selector de SubCategoría mientras no haya categoría elegida o mientras la carga esté en curso.
- Controla peticiones concurrentes mediante identificador incremental de solicitud (`subCategoryRequestIdRef`), descartando respuestas obsoletas si el usuario cambia rápidamente de categoría, y reinicia la paginación (`page = 1`) en el catálogo.

---

## 6. Supuestos y decisiones

Las especificaciones originales del Product Owner en `PruebaTecnica_Productos_UPC.pdf` incluían peticiones propias de un perfil no técnico que comprometían la seguridad, la semántica HTTP o la integridad de los datos. A continuación se documentan las correcciones técnicas adoptadas:

### 6.1 Seguridad, HTTP, modelado y arquitectura (16 correcciones al PO)

| # | Solicitud original del PO | Decisión técnica implementada | Motivo de ingeniería |
|---|---|---|---|
| 1 | `GET /auth/login?username=...&password=...` | **`POST /auth/login`** con JSON en el cuerpo | Evita exponer credenciales en URLs, historial del navegador, logs de proxy y cabeceras `Referer`. |
| 2 | Header `X-Jwt-Secret` / `NEXT_PUBLIC_JWT_SECRET` desde el cliente | **`JWT_SECRET` exclusivamente server-side** en `apps/api` | Aceptar el secreto desde el cliente permite falsificar tokens y escalar a rol `admin`; `NEXT_PUBLIC_*` filtra secretos al bundle. |
| 3 | JWT sin fecha de expiración | **Expiración explícita** vía `JWT_EXPIRES_IN` (default `1h`) | Limita la ventana de exposición ante un token comprometido. |
| 4 | Guardar el JWT en `localStorage` | **Patrón BFF en Next.js con cookie `HttpOnly`** (`SameSite=Lax`, `Path=/`) | Impide que scripts ejecutados vía XSS lean o exfiltren el token de sesión. |
| 5 | Enviar `token` dentro del body en crear/editar/eliminar | **Header estándar `Authorization: Bearer <token>`** (y soporte de cookie `HttpOnly`) | Separa el mecanismo de autenticación de los DTOs de dominio. |
| 6 | Guardar contraseñas legibles para soporte | **Hash unidireccional con `bcrypt`** (cost `10`) | Una lectura no autorizada de la base no expone credenciales en texto claro. |
| 7 | `401` diferenciando usuario inexistente vs contraseña errónea | **Mensaje genérico `401 Unauthorized`** (`"Invalid credentials"`) con comparación `bcrypt` constante | Previene ataques de enumeración de cuentas y fugas por timing. |
| 8 | `GET /products/:id/delete` para eliminar | **`DELETE /products/:id`** protegido por JWT + rol `admin` + confirmación en UI | Respeta la semántica segura e idempotente de `GET` y previene CSRF/prefetch destructivo. |
| 9 | CORS abierto a cualquier origen (`*`) | **Whitelist explícita** vía `CORS_ORIGIN` (`http://localhost:3001` por defecto) | Bloquea solicitudes cross-origin desde orígenes arbitrarios. |
| 10 | `UpcCode` como campo numérico | **`VARCHAR(12)`** (`String` en Prisma) con validación `^\d{12}$` y checksum UPC-A módulo 10 | Preserva ceros a la izquierda (ej. `010433218194`) y evita truncamiento o notación científica. |
| 11 | Validar unicidad trayendo todo el catálogo al navegador | **Restricción `UNIQUE` en PostgreSQL** (`upc_code`) + respuesta **`409 Conflict`** | Garantiza atomicidad ante concurrencia y evita transferir todo el catálogo al cliente. |
| 12 | Enviar `DateAdded`, `AddedBy`, `UpdatedDate`, `ModifiedBy` desde el cliente | **Auditoría server-derived** (`currentUser.email` + reloj UTC del servidor) | Evita suplantación de autoría y manipulación de marcas temporales (el seed conserva las fechas históricas válidas del CSV). |
| 13 | Exponer stack trace y detalles SQL en respuestas `500` | **Filtro global `AllExceptionsFilter`** con `requestId` (`X-Request-Id`) y respuesta `500` sanitizada | Registra el detalle completo solo en logs de servidor y entrega un identificador trazable al cliente. |
| 14 | Subir `.env` con credenciales al repositorio Git | **`.env` excluido en `.gitignore`**; se versiona únicamente `.env.example` | Cumple con OWASP evitando exposición de secretos en un repositorio público. |
| 15 | Exponer `POST /load` público sin autenticación | **Comando CLI idempotente (`pnpm db:seed`)** | Elimina una superficie pública de re-ingesta no autenticada. |
| 16 | Cargar todas las filas de `data/productos.csv` sin validar | **Pipeline RFC 4180 + normalización segura + rechazo trazable** | Impide que datos corruptos rompan restricciones de integridad o contaminen el catálogo. |

### 6.2 Modelo de datos 3NF, fechas UTC y tratamiento de `data/productos.csv`

- **Modelo normalizado 3NF ([`apps/api/prisma/schema.prisma`](./apps/api/prisma/schema.prisma)):**
  - `Category` (`id`, `code` único, `name`) -> `SubCategory` (`id`, `code` único, `name`, `categoryId`) -> `Product` (`id` PK, `sourceId` trazable opcional, `upcDescription`, `upcCode` único `VARCHAR(12)`, `subCategoryId`, `dateAdded`, `updatedDate`, `addedBy`, `modifiedBy`).
  - `User` (`id`, `email` único, `passwordHash`, `role` enum `admin | manager`).
  - Integridad referencial con `onDelete: Restrict` y validación en servicio de que `subCategoryCode` pertenezca al `categoryCode` enviado.
- **Fechas UTC ISO 8601:** Todas las marcas de tiempo se almacenan como `TIMESTAMPTZ` en PostgreSQL (UTC configurado en `docker-compose.yml`) y se serializan en formato estricto `YYYY-MM-DDTHH:mm:ssZ`.
- **Tratamiento de las 20 anomalías de `data/productos.csv` (120 filas de datos -> 106 válidas, 14 rechazadas):**
  - **Aceptadas y preservadas/normalizadas (6 casos):**
    - `Id=102` (L24): UPC `010433218194` con cero inicial preservado como texto.
    - `Id=107` (L54): UPC `" 863794026546 "` saneado con `trim()`.
    - `Id=108` (L62): códigos `lac` / `lac-yog` normalizados a mayúsculas (`LAC` / `LAC-YOG`).
    - `Id=109` (L67) e `Id=110` (L72): descripciones con comas internas y comillas dobles escapadas procesadas correctamente mediante parser RFC 4180 (`csv-parse`).
    - `Id=50` (L96): aunque repite el `Id` de origen `50` de L59, corresponde a un producto distinto (`Té Helado Limón 500ml`, UPC `641395376723` válido y único). Al ser `id` autoincremental la clave primaria y `upcCode` el identificador único de negocio, se preserva `sourceId` como metadato y no se pierde el producto válido.
  - **Rechazadas con reporte por línea y motivo (14 filas):**
    - Duplicados de `UpcCode` en CSV (`L11` `Id=101`, `L17` `Id=2`).
    - UPC inválido (`L32` `Id=103` 11 dígitos, `L39` `Id=104` notación científica `4.24E+11`, `L45` `Id=105` letra `O`, `L49` `Id=106` checksum UPC-A inválido).
    - Campos obligatorios vacíos (`L76` `Id=111` descripción vacía, `L86` `Id=113` categoría vacía, `L91` `Id=114` subcategoría vacía).
    - Incoherencia jerárquica (`L81` `Id=112` `BEB` con subcategoría `LAC-LEC`).
    - Fechas inválidas o invertidas (`L101` `Id=115` `2026-02-30`, `L106` `Id=116` formato `15/03/2026 10:00` sin estándar ISO-8601 UTC explícito, `L111` `Id=117` `UpdatedDate < DateAdded`).
    - Error estructural de columnas (`L116` `Id=118` coma sin comillas que produce 10 columnas en vez de 9).

### 6.3 Mejoras recomendadas para paso a producción

La implementación actual prioriza estabilidad comprobada para el alcance de la prueba técnica (`Next.js 15.5.29`, `React 19.3.1`, `NestJS 11.2.12`, `Prisma 6.19.3`, `TypeScript 5.9.3`). Para un despliegue productivo continuo, se documentaron las siguientes líneas de evolución en [`ia/planes/04-mejoras-produccion.md`](./ia/planes/04-mejoras-produccion.md):

- **Actualización progresiva de dependencias a ramas `latest` estables:**
  - `Next.js` (`15.5.29` → **`16.5.1`** con `cacheComponents: true` / PPR estable), `React` (`^19.1.0` alineado a **`19.3.1`**), `NestJS` (`11.2.12` → **`12.6.3`**), `Prisma / @prisma/client` (`6.19.3` → **`7.10.1`** con `prisma.config.ts`, evitando `prisma@8.0.0-rc.42`), `TypeScript` (`5.9.3` → **`7.0.2`**) y `csv-parse` (`5.6.0` → **`7.0.3`**).
- **Arquitectura Frontend (RSC/PPR, waterfalls, caché y gestión de estado):**
  - Mover la carga inicial de sesión (`cookies()`), categorías y primera página en [`apps/web/src/app/products/page.tsx`](./apps/web/src/app/products/page.tsx) a **React Server Components** con `<Suspense>` y PPR (`cacheComponents: true`), eliminando los 3 `useEffect` de fetch inicial en [`ProductsCatalog`](./apps/web/src/components/products-catalog.tsx) y los **waterfalls secuenciales** de detalle ([`product-detail.tsx`](./apps/web/src/components/product-detail.tsx): `getCurrentUser()` → `getProduct()`) y edición ([`product-form.tsx`](./apps/web/src/components/product-form.tsx): 3 pasos encadenados).
  - Evitar `cache: "no-store"` en endpoints de referencia casi estáticos como `/categories` (tanto en [`api-client.ts`](./apps/web/src/lib/api-client.ts) como en el BFF [`route.ts`](./apps/web/src/app/api/catalog/%5B...path%5D/route.ts)), aplicando revalidación controlada para mejorar el LCP.
  - Reducir los `19 useState` y re-renders excesivos de `ProductsCatalog` mediante una **alternativa nativa recomendada sin librerías externas (0 dependencias nuevas)**:
    - **URL `searchParams` + Server Components:** mover `search`, `category`, `subCategory` y `page` a la URL para que el Server Component resuelva el fetch en servidor y `router.push(...)` dispare streaming sin `useEffect` ni estado duplicado.
    - **`useReducer` para transiciones atómicas de UI:** unificar estados acoplados (ej. modal de borrado `{ status: 'idle' | 'confirming' | 'deleting' | 'error', target, error }`) evitando renders intermedios.
    - **Composición por responsabilidad:** extraer `CatalogFilters`, `ProductsTable`, `CatalogPagination` y [`DeleteConfirmModal`](./apps/web/src/components/delete-confirm-modal.tsx) para aislar el radio de re-render (tipear en el buscador no re-renderiza las filas de la tabla).
    - **Custom hooks + `AbortController` nativo:** encapsular la carga dependiente de subcategorías con cancelación estándar en lugar de `useRef` manuales (`subCategoryRequestIdRef`).
  - **Librerías opcionales (no obligatorias, según contexto y complejidad):** **TanStack Query** y **TanStack Table** solo se justifican si el proyecto crece hacia caché compartida entre múltiples vistas, *optimistic updates*, *polling*, ordenamiento multi-columna o virtualización; como alternativas intermedias opcionales también aplican **SWR** (revalidación/deduplicación liviana) o **Zustand** con selectores atómicos (estado compartido entre varios paneles en cliente).
  - Optimizar bundle y seguridad: cargar [`DeleteConfirmModal`](./apps/web/src/components/delete-confirm-modal.tsx) con `next/dynamic`, definir `output: 'standalone'` en [`apps/web/next.config.ts`](./apps/web/next.config.ts), agregar `error.tsx` / `loading.tsx` por segmento de ruta, validación CSRF (`Origin`/`Referer`) en Route Handlers BFF mutables y cabeceras HTTP de seguridad (`CSP`, `X-Frame-Options`, `Referrer-Policy`).
- **Endurecimiento Backend (NestJS + Prisma + PostgreSQL):**
  - Incorporar `compression` (gzip/brotli), `helmet()`, `@nestjs/throttler` (especialmente en `POST /auth/login`) y `app.enableShutdownHooks()` (para drenar HTTP y cerrar `PrismaService` ante `SIGTERM`) en [`apps/api/src/main.ts`](./apps/api/src/main.ts), además de refresh tokens rotativos con revocación (`jti`/sesiones) frente al access token único de `1h`.
  - Optimizar consultas e índices en [`apps/api/prisma/schema.prisma`](./apps/api/prisma/schema.prisma) y [`apps/api/src/products/products.service.ts`](./apps/api/src/products/products.service.ts): añadir índice sobre `updatedDate` (`@@index([updatedDate(sort: Desc)])`), índice GIN + `pg_trgm` para búsquedas `ILIKE '%term%'`, y reemplazar `include` anidados por un `select` acotado a los campos del contrato REST.
  - Sumar logging estructurado JSON (`nestjs-pino`) correlacionado con `X-Request-Id`, contratos OpenAPI (`@nestjs/swagger`), migración de `package.json#prisma` a `prisma.config.ts`, paginación por cursor para catálogos masivos y pruebas de integración contra PostgreSQL efímero (Testcontainers).
- **Contenedores y despliegue (Docker / Compose):**
  - Añadir `.dockerignore` en la raíz (evitando arrastrar `node_modules` y `dist` locales en `COPY apps/api`), incorporar `apps/web/Dockerfile` (`output: 'standalone'`), fijar `NODE_ENV=production` sin fallbacks inseguros de `JWT_SECRET`/`DATABASE_URL` y definir límites de CPU y memoria en [`docker-compose.yml`](./docker-compose.yml).

---

## 7. Documentación relacionada (`ia/`)

- [`ia/README.md`](./ia/README.md) — Bitácora general del uso de IA, matriz de criterio y hallazgos durante la implementación.
- [`ia/prompts/00-prompt-inicial.md`](./ia/prompts/00-prompt-inicial.md) — Prompts iniciales y aprobación de Prisma / Fase 0.
- [`ia/prompts/01-fase-0-y-fase-1.md`](./ia/prompts/01-fase-0-y-fase-1.md) — Registro de aprobaciones de Fase 0, resolución de puerto PostgreSQL y ejecución de Fase 1.
- [`ia/prompts/02-fase-2-extras.md`](./ia/prompts/02-fase-2-extras.md) — Autorización de Fase 2 y alcance de las historias extra (`HU-E1` a `HU-E3`).
- [`ia/prompts/03-ajustes-finales.md`](./ia/prompts/03-ajustes-finales.md) — Reorganización de pruebas de la API en `apps/api/src/test/` y documentación del flujo `Gentle Shell` + Full Orquestación + `ODD`.
- [`ia/prompts/04-auditoria-e2e-playwright.md`](./ia/prompts/04-auditoria-e2e-playwright.md) — Solicitud de auditoría E2E con Playwright sobre rutas críticas y confirmación del candidato (`ok si procede`).
- [`ia/prompts/05-mejoras-produccion.md`](./ia/prompts/05-mejoras-produccion.md) — Observaciones del candidato sobre versiones `latest`, estado/fetch en Frontend y mejoras de arquitectura para paso a producción.
- [`ia/planes/00-analisis-y-plan-inicial.md`](./ia/planes/00-analisis-y-plan-inicial.md) — Auditoría completa del PDF y del CSV, más roadmap inicial.
- [`ia/planes/01-implementacion-fase-1.md`](./ia/planes/01-implementacion-fase-1.md) — Resumen técnico de la arquitectura implementada en Fase 1 (`HU-01..HU-04`).
- [`ia/planes/02-extras-fase-2.md`](./ia/planes/02-extras-fase-2.md) — Resumen técnico de Fase 2 (`HU-E1` suites HTTP/DI, `HU-E2` `/health` + Docker Compose, `HU-E3` selects dependientes) e historial de commits.
- [`ia/planes/03-auditoria-e2e-playwright.md`](./ia/planes/03-auditoria-e2e-playwright.md) — Reporte técnico de la auditoría E2E en Chromium (`7/7` escenarios verificados, aislamiento de entorno, limpieza de BD y commit `fd2e5b3`).
- [`ia/planes/04-mejoras-produccion.md`](./ia/planes/04-mejoras-produccion.md) — Auditoría verificada de versiones (`installed` vs `latest`), ruta de actualización y mejoras Frontend/Backend para producción.
