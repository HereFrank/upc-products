# Catálogo de Productos UPC

Sistema full-stack de gestión de catálogo de productos identificados por código **UPC-A de 12 dígitos**, con autenticación **JWT (HS256)**, control de acceso basado en roles (**RBAC**: `admin` y `manager`), auditoría derivada en servidor y carga inicial idempotente desde `data/productos.csv`.

---

## 1. Stack tecnológico

| Capa | Tecnología | Puerto | Ubicación |
|---|---|---|---|
| **Backend API** | **NestJS 11** + **Prisma ORM 6** + `class-validator` + `passport-jwt` + `bcryptjs` | `3000` | `apps/api` |
| **Frontend Web** | **Next.js 15 (App Router)** + **React 19** + **Tailwind CSS 4** (patrón BFF) | `3001` | `apps/web` |
| **Base de datos** | **PostgreSQL 16** (`postgres:16-alpine` vía Docker Compose) | `5432` | [`docker-compose.yml`](./docker-compose.yml) |
| **Monorepo** | **pnpm workspaces** (`pnpm@12.4.1`) | — | [`package.json`](./package.json) |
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
  - `3000`: API NestJS (`@upc/api`)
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

El contenedor `prueba-upc-db` debe aparecer como `healthy` y la consulta debe retornar `1`.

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

### 4.5 Pruebas automatizadas y compilación

```bash
pnpm test
pnpm build
```

- `pnpm test` ejecuta la suite Jest de `@upc/api` (**9 suites, 48 pruebas unitarias** cubriendo importación CSV, validación UPC-A, fechas UTC, autenticación JWT, RBAC, filtro de excepciones, categorías y CRUD de productos).
- `pnpm build` compila tanto `@upc/api` (`nest build`) como `@upc/web` (`next build`).

### Opcional: Adminer y reinicio limpio

```bash
# Levantar Adminer en http://localhost:8080 (servidor: db)
docker compose --profile tools up -d

# Reiniciar base de datos desde cero (borra volumen pgdata)
docker compose down -v
```

---

## 5. Credenciales de prueba y guía de uso de la API (`curl`)

### Usuarios precargados

| Email | Contraseña | Rol | Permisos |
|---|---|---|---|
| `admin@prueba.local` | `Admin123!` | `admin` | Lectura (`GET`) y mutaciones (`POST`, `PUT`, `PATCH`, `DELETE`) |
| `manager@prueba.local` | `Manager123!` | `manager` | Solo lectura (`GET`); cualquier mutación responde `403 Forbidden` |

### Ejemplos con `curl`

#### 1) Iniciar sesión (`POST /auth/login`)

```bash
TOKEN=$(curl -s -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@prueba.local","password":"Admin123!"}' \
  | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.accessToken);")

echo "$TOKEN"
```

#### 2) Listar productos con paginación y filtros (`GET /products`)

```bash
# Listado general (página 1, límite 10)
curl -s "http://localhost:3000/products?page=1&limit=10" \
  -H "Authorization: Bearer $TOKEN"

# Búsqueda por texto/UPC y filtro por categoría
curl -s "http://localhost:3000/products?search=Leche&categoryCode=LAC" \
  -H "Authorization: Bearer $TOKEN"
```

#### 3) Consultar categorías y subcategorías (`GET /categories`)

```bash
# Todas las categorías
curl -s http://localhost:3000/categories \
  -H "Authorization: Bearer $TOKEN"

# Subcategorías de una categoría específica
curl -s http://localhost:3000/categories/BEB/subcategories \
  -H "Authorization: Bearer $TOKEN"
```

#### 4) Crear producto (`POST /products` — solo `admin`)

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

#### 5) Actualizar producto (`PUT /products/:id` — solo `admin`)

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

#### 6) Eliminar producto (`DELETE /products/:id` — solo `admin`)

```bash
curl -s -X DELETE http://localhost:3000/products/1 \
  -H "Authorization: Bearer $TOKEN"
```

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
| 9 | CORS abierto (`*`) | **Whitelist explícita** vía `CORS_ORIGIN` (`http://localhost:3001` por defecto) | Bloquea solicitudes cross-origin desde orígenes arbitrarios. |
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

---

## 7. Documentación relacionada (`ia/`)

- [`ia/README.md`](./ia/README.md) — Bitácora general del uso de IA, matriz de criterio y hallazgos durante la implementación.
- [`ia/prompts/00-prompt-inicial.md`](./ia/prompts/00-prompt-inicial.md) — Prompts iniciales y aprobación de Prisma / Fase 0.
- [`ia/prompts/01-fase-0-y-fase-1.md`](./ia/prompts/01-fase-0-y-fase-1.md) — Registro de aprobaciones de Fase 0, resolución de puerto PostgreSQL y ejecución de Fase 1.
- [`ia/planes/00-analisis-y-plan-inicial.md`](./ia/planes/00-analisis-y-plan-inicial.md) — Auditoría completa del PDF y del CSV, más roadmap inicial.
- [`ia/planes/01-implementacion-fase-1.md`](./ia/planes/01-implementacion-fase-1.md) — Resumen técnico de la arquitectura implementada en Fase 1 (`HU-01..HU-04`).
