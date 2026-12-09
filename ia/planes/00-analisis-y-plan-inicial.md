# Análisis Técnico y Plan Inicial — Catálogo de Productos UPC

Este documento consolida la auditoría técnica de los artefactos entregados (`PruebaTecnica_Productos_UPC.pdf` y `data/productos.csv`), la arquitectura del monorepo con NestJS, Prisma, PostgreSQL y Next.js, y el plan incremental por fases.

---

## 1. Resumen ejecutivo

- **Stack obligatorio:** NestJS (`apps/api`, puerto `3000`), Next.js App Router (`apps/web`, puerto `3001`), PostgreSQL 16 (`docker-compose.yml`, puerto `5432`) y **Prisma ORM**.
- **Hallazgos críticos:** El PDF contiene **16 solicitudes anti-patrón** propias de un PO no técnico (en seguridad JWT, HTTP, tipos de datos, auditoría, errores y gestión de secretos), y `data/productos.csv` incluye **20 anomalías de datos** entre las filas `101..118` y los IDs duplicados `2` y `50`.
- **Principio rector:** Cumplir al 100% la intención de negocio de `HU-01` a `HU-04` (y luego `HU-E1` a `HU-E3`) aplicando prácticas de ingeniería seguras, sin reproducir vulnerabilidades ni corromper la base de datos.

---

## 2. Auditoría de las 16 trampas / anti-patrones del PO en `PruebaTecnica_Productos_UPC.pdf`

| # | Solicitud en el PDF (ubicación) | Riesgo técnico / de seguridad | Solución adoptada |
|---|---|---|---|
| **1** | **Login por `GET` con credenciales en query string** (`GET /auth/login?username=...&password=...`, sec. 7, HU-03, sec. 9) | Expone contraseñas en texto plano en historial del navegador, logs de acceso de proxies/servidores y cabeceras `Referer`. | **`POST /auth/login`** enviando `{ email, password }` (o `{ username, password }`) en el cuerpo JSON sobre TLS/HTTP. |
| **2** | **Secreto JWT enviado por el Front en cada request** (`X-Jwt-Secret` / `NEXT_PUBLIC_JWT_SECRET`, sec. 7, HU-03, sec. 9) | Vulnerabilidad crítica: cualquier atacante puede firmar un JWT con `role: admin` usando su propio `X-Jwt-Secret`; además `NEXT_PUBLIC_*` filtra el secreto al bundle cliente. | **`JWT_SECRET` exclusivamente server-side** en `apps/api`. La API nunca lee secretos desde headers ni el Front conoce la clave de firma. |
| **3** | **Token JWT sin expiración** (sec. 7, HU-03 DoD) | Un token comprometido otorga acceso perpetuo sin ventana de caducidad. | **Expiración explícita** en el JWT (`expiresIn` configurable vía `JWT_EXPIRES_IN`, ej. `1h`–`8h`). |
| **4** | **Almacenar el JWT en `localStorage`** (sec. 7, HU-03 #4) | Cualquier script ejecutado vía XSS puede leer `localStorage` y exfiltrar la sesión. | **Patrón BFF en Next.js:** Route Handlers (`/api/*`) guardan el JWT en una cookie **`HttpOnly`**, `SameSite=Lax`, `Path=/` (`Secure` en producción). |
| **5** | **Enviar `token` dentro del body en crear/editar/eliminar** (sec. 7, HU-02 #9, sec. 9) | Mezcla transporte de autenticación con DTOs de dominio, dificulta validación estricta de payloads y aumenta riesgo de fuga en logs de errores. | **Header `Authorization: Bearer <token>`** en todas las llamadas protegidas hacia `apps/api` (inyectado desde la cookie `HttpOnly` en el BFF). |
| **6** | **Contraseñas legibles en base de datos para soporte** (sec. 7) | Una lectura o respaldo filtrado compromete todas las credenciales en texto claro. | **Hashing con `bcrypt`** (cost factor >= 10). El soporte nunca consulta contraseñas en claro; la recuperación requiere restablecimiento. |
| **7** | **Diferenciar en `401` si falló el usuario o la contraseña** (HU-03 #2) | Permite enumeración de cuentas válidas del sistema. | **Mensaje genérico `401 Unauthorized`** idéntico (`"Credenciales inválidas"`) ante usuario inexistente o contraseña incorrecta. |
| **8** | **Eliminar productos mediante `GET /products/:id/delete`** (sec. 9) | Viola la semántica segura de `GET` en HTTP; habilita borrados accidentales por prefetching/crawlers y CSRF trivial (ej. `<img src="...">`). | **`DELETE /products/:id`** protegido por autenticación, rol `admin` y modal de confirmación explícita en el Front. |
| **9** | **CORS abierto a cualquier origen (`*`)** (HU-03 Notas) | Expone la API a solicitudes cross-origin desde cualquier dominio malicioso. | **Whitelist explícita** configurada mediante `CORS_ORIGINS` (por defecto `http://localhost:3001`). |
| **10** | **Almacenar `UpcCode` como tipo numérico** (HU-01 Notas) | Destruye ceros a la izquierda (ej. `010433218194` en línea 24 del CSV) y provoca imprecisiones o notación científica (`4.24E+11`). | **`VARCHAR(12)` en PostgreSQL** (`String` en Prisma) con validación estricta `^\d{12}$` para garantizar exactamente 12 dígitos numéricos. |
| **11** | **Validar unicidad de `UpcCode` descargando todo el catálogo al Front** (HU-02 #5) | No escala si el catálogo crece y sufre condiciones de carrera entre dos administradores editando simultáneamente. | **Índice `UNIQUE` en PostgreSQL** sobre `upc_code` manejado en `apps/api` devolviendo **`409 Conflict`** de forma atómica. |
| **12** | **Enviar `DateAdded`, `AddedBy`, `UpdatedDate` y `ModifiedBy` desde el cliente** (HU-02 #7) | Permite suplantar al autor y manipular timestamps de auditoría desde el navegador. | **Auditoría server-derived:** la API asigna `addedBy`/`modifiedBy` desde el usuario autenticado en el JWT y `dateAdded`/`updatedDate` en UTC desde el reloj del servidor (solo el seed inicial conserva las fechas históricas del CSV). |
| **13** | **Devolver el detalle técnico completo del error en `500`** (HU-02 #10) | Expone stack traces, consultas SQL, rutas internas y versiones de dependencias. | **Filtro global de excepciones:** registra el error completo con un **`requestId`** en logs del servidor y responde al cliente un JSON `500` sanitizado con `requestId` para trazabilidad con soporte. |
| **14** | **Subir el archivo `.env` al repositorio Git** (sec. 10) | Expone secretos y credenciales en un repositorio público de Git. | **`.gitignore` excluye archivos `.env` secretos**; se versiona únicamente `.env.example` y se documenta el arranque en `README.md`. |
| **15** | **Exponer `POST /load` sin autenticación** (HU-01 Notas, sec. 9) | Deja un endpoint público de ingesta expuesto a ejecuciones repetidas o abuso sin credenciales. | **Comando CLI idempotente** (`seed` ejecutado con `pnpm`), documentado en `README.md` y protegido del acceso web público. |
| **16** | **Cargar todas las filas del CSV "tal como vienen"** (sec. 6, HU-01 #3) | El archivo contiene 20 anomalías deliberadas que romperían llaves únicas, tipos de fecha e integridad referencial. | **Pipeline con parsing RFC 4180**, normalización determinística segura y **rechazo con reporte trazable** para registros corruptos o ambiguos. |

---

## 3. Auditoría exacta de las 20 anomalías en `data/productos.csv`

El archivo `data/productos.csv` consta de **121 líneas** (encabezado en línea 1 + 120 filas de datos). Las 100 filas limpias (`Id` `1..100`) conviven con **20 anomalías** distribuidas entre los IDs `101..118` y dos colisiones de `Id` (`2` y `50`).

### 3.1 Estrategia de clasificación

1. **Normalización determinística segura (se importan sin pérdida ni ambigüedad):** cuando la intención del dato es inequívoca y reversible/estándar (parsing RFC 4180, recorte de espacios en `UpcCode`, mayúsculas en códigos de categoría/subcategoría, preservación de ceros iniciales como texto).
2. **Rechazo con reporte trazable (se omiten de la inserción y se listan con línea, `Id` y motivo):** cuando existe corrupción irreversible, duplicidad conflictiva, campos obligatorios faltantes, incoherencia jerárquica o violación estructural del CSV.

### 3.2 Inventario completo de las 20 anomalías

| # | Línea | `Id` | Valor observado | Diagnóstico | Acción en el seed |
|---|---|---|---|---|---|
| 1 | L11 | `101` | `UpcCode=731135748917` (*Jugo de Naranja Natural 1L*) | **`UpcCode` duplicado**: ya pertenece a `Id=9` en L10 (*Jugo de Naranja 1L Pack 6*). | **Rechazar** (conflicto `UNIQUE` UPC) |
| 2 | L17 | `2` | `2,Leche Entera 1L,778100434956,...` | **Fila duplicada exacta** de L2 (`Id=2`, mismo UPC `778100434956`). | **Rechazar / Omitir** (idempotencia) |
| 3 | L24 | `102` | `UpcCode=010433218194` | **Cero a la izquierda** en UPC de 12 dígitos (*Agua Mineral 1.5L*). | **Aceptar** (`VARCHAR(12)` lo preserva) |
| 4 | L32 | `103` | `UpcCode=10433218194` (*Agua Mineral 1.5L Pack 6*) | **11 dígitos** (falta dígito); incluso rellenando con `0` inicial colisionaría con `Id=102` (L24). | **Rechazar** (formato inválido y colisión) |
| 5 | L39 | `104` | `UpcCode=4.24E+11` | **Notación científica de Excel**: pérdida irreversible de los últimos 9 dígitos. | **Rechazar** (dato corrupto) |
| 6 | L45 | `105` | `UpcCode=32871O122691` | **Carácter no numérico**: letra `O` mayúscula en lugar de dígito `0`. | **Rechazar** (no se asume corrección sobre identificador único) |
| 7 | L49 | `106` | `UpcCode=600133890832` | **Dígito verificador UPC-A inválido**: para `60013389083`, el checksum esperado es `9`, no `2` (único caso en todo el CSV). | **Rechazar** (checksum UPC-A inválido) |
| 8 | L54 | `107` | `UpcCode=" 863794026546 "` | **Espacios en blanco** al inicio y final del UPC. | **Normalizar (`trim`) y aceptar** (`863794026546`, checksum válido) |
| 9 | L62 | `108` | `CategoryCode=lac`, `SubCategoryCode=lac-yog` | **Minúsculas inconsistentes** respecto al catálogo estándar (`LAC`, `LAC-YOG`). | **Normalizar (`toUpperCase`) y aceptar** |
| 10 | L67 | `109` | `"Galletas de Avena, Pasas y Miel 300g"` | **Comas internas entrecomilladas** (RFC 4180 válido; rompe `split(',')`). | **Aceptar** vía parser CSV RFC 4180 |
| 11 | L72 | `110` | `"Agua ""Premium"" Alcalina 600ml"` | **Comillas dobles escapadas** (RFC 4180 válido). | **Aceptar** vía parser CSV RFC 4180 |
| 12 | L76 | `111` | `UpcDescription=""` | **Descripción vacía** (`111,,276483503059,...`). | **Rechazar** (campo obligatorio vacío) |
| 13 | L81 | `112` | `CategoryCode=BEB`, `SubCategoryCode=LAC-LEC` | **Incoherencia categoría/subcategoría** (*Leche Deslactosada 1L* asignada a `BEB` con subcategoría de `LAC`). | **Rechazar** (viola regla jerárquica) |
| 14 | L86 | `113` | `CategoryCode=""` (`LIM-PAP`) | **`CategoryCode` vacío**. | **Rechazar** (campo obligatorio vacío) |
| 15 | L91 | `114` | `SubCategoryCode=""` (`SNK`) | **`SubCategoryCode` vacío**. | **Rechazar** (campo obligatorio vacío) |
| 16 | L96 | `50` | `50,Té Helado Limón 500ml,641395376723,...` | **`Id` duplicado (`50`)** con distinto producto que L59 (`Bebida Energizante 250ml Pack 6`, `779694383828`). | **Rechazar** (ambigüedad de `Id` origen) |
| 17 | L101 | `115` | `DateAdded=2026-02-30T10:00:00Z` | **Fecha de calendario imposible** (30 de febrero de 2026 no existe). | **Rechazar** (fecha inválida) |
| 18 | L106 | `116` | `DateAdded=15/03/2026 10:00` | **Formato de fecha no ISO 8601** (`DD/MM/YYYY HH:mm` sin sufijo UTC `Z`). | **Normalizar** a `2026-03-15T10:00:00Z` con advertencia o **rechazar** según política estricta (se documentará la decisión explícita en el seed de Fase 1) |
| 19 | L111 | `117` | `DateAdded=2026-06-20T10:00:00Z`, `UpdatedDate=2026-01-05T09:00:00Z` | **Inconsistencia cronológica**: `UpdatedDate` es anterior a `DateAdded`. | **Rechazar** (inconsistencia temporal) |
| 20 | L116 | `118` | `118,Cereal Maíz Azucarado 500g, Pack 2,930103105183,...` | **Coma sin comillas en `UpcDescription`**: genera **10 columnas** en lugar de 9. | **Rechazar** (error estructural de columnas) |

---

## 4. Arquitectura del monorepo y elección de Prisma

### 4.1 Estructura objetivo de carpetas

```text
upc-products/
├── apps/
│   ├── api/                 # NestJS + Prisma ORM (puerto 3000)
│   │   ├── prisma/          # schema.prisma, migrations/, seed.ts
│   │   └── src/
│   │       ├── auth/        # Login POST, JWT HS256, Guards, Roles (RBAC)
│   │       ├── categories/  # Lectura de categorías y subcategorías
│   │       ├── products/    # CRUD de productos + validaciones + 409/404/400
│   │       ├── common/      # Exception filter (500 con requestId), pipes, decorators
│   │       └── prisma/      # PrismaService global
│   └── web/                 # Next.js App Router + React + Tailwind (puerto 3001)
│       └── src/
│           ├── app/
│           │   ├── api/     # Route Handlers BFF (login/logout/session + proxy Bearer)
│           │   ├── login/   # Pantalla de autenticación
│           │   └── products/# Listado, detalle y formularios según rol
│           └── components/  # UI desacoplada por dominio y control de rol
├── data/
│   └── productos.csv        # Fuente oficial de carga inicial (solo lectura)
├── ia/                      # Documentación obligatoria de uso de IA
│   ├── README.md
│   ├── prompts/
│   └── planes/
├── docker-compose.yml       # PostgreSQL 16 (puerto 5432) + Adminer opcional (8080)
├── .env.example             # Plantilla de variables sin secretos reales
├── .gitignore               # Excluye .env, node_modules, dist, .next, artefactos internos
├── pnpm-workspace.yaml      # Workspaces: apps/*
└── package.json             # Scripts raíz (dev, build, test, seed)
```

### 4.2 Justificación de Prisma ORM

Se eligió **Prisma** (confirmado por el candidato) frente a TypeORM por:
1. **Integridad declarativa:** El `schema.prisma` define explícitamente `Category -> SubCategory -> Product` y `User`, claves foráneas estrictas y restricciones `UNIQUE` (`upcCode`, `code`, `email`), generando migraciones SQL reproducibles.
2. **Seguridad de tipos en tiempo de compilación:** El cliente generado previene desajustes entre el esquema de PostgreSQL y los servicios NestJS.
3. **Ergonomía para seed idempotente y manejo de errores:** Permite `upsert` limpios en el seed CLI y detección determinística de códigos de error Prisma (`P2002` -> `409 Conflict`, `P2025` -> `404 Not Found`).

---

## 5. Plan incremental por fases y estrategia de commits

### Fase 0 — Entorno, monorepo y documentación inicial `ia/`
- Configurar raíz del monorepo (`pnpm-workspace.yaml`, `package.json`, `.gitignore` sin secretos).
- Levantar y verificar PostgreSQL 16 con `docker-compose.yml` (`healthy`, `SELECT 1`).
- Crear esqueletos base de `apps/api` (NestJS + Prisma, puerto `3000`) y `apps/web` (Next.js App Router, puerto `3001`).
- Crear `ia/README.md`, `ia/prompts/00-prompt-inicial.md` y `ia/planes/00-analisis-y-plan-inicial.md`.

### Fase 1 — Requerimientos obligatorios (`HU-01` a `HU-04`)
1. **HU-01 (Modelo + Seed CLI idempotente):** `schema.prisma` + migración inicial + script de carga desde `data/productos.csv` con reporte de aceptados/normalizados/rechazados y creación de usuarios (`admin@prueba.local` y `manager@prueba.local` con `bcrypt`).
2. **HU-03 y HU-04 (Auth + RBAC + Filtro de errores):** `POST /auth/login` con JWT HS256 con expiración, secret server-only, `401` genérico, guards JWT + `@Roles('admin')`, y filtro global `500` sanitizado con `requestId`.
3. **HU-02 (Endpoints de catálogo):** `GET /categories`, `GET /categories/:categoryCode/subcategories` y CRUD completo en `/products` (`GET`, `GET /:id`, `POST`, `PUT/PATCH /:id`, `DELETE /:id`) con auditoría server-derived, validación `^\d{12}$` y `409` ante `UpcCode` duplicado.
4. **Frontend Next.js + `README.md`:** BFF con cookies `HttpOnly`, login/logout, tabla y detalle de productos, formularios de alta/edición/eliminación restringidos al rol `admin`, vista de solo lectura para `manager`, y `README.md` completo con instrucciones de arranque y supuestos.

### Fase 2 — Requerimientos extra (`HU-E1` a `HU-E3`)
1. **HU-E3 (Select dependiente Categoría -> SubCategoría):** Recarga dinámica de subcategorías al cambiar categoría limpiando la selección previa.
2. **HU-E1 (Pruebas unitarias con Jest):** Pruebas automatizadas de reglas de negocio de productos, autenticación JWT y permisos por rol ejecutables desde CLI.
3. **HU-E2 (Monitoreo de salud):** Endpoint `GET /health` verificando estado de la API y conectividad real con PostgreSQL, integrado con healthcheck en `docker-compose.yml` (respetando la configuración base entregada).

### Estrategia de commits (Conventional Commits)
Cada unidad lógica de trabajo se registrará de forma incremental (nunca un solo commit monolítico), siguiendo el formato:
- `chore(workspace): ...` — configuración inicial del monorepo y entorno
- `docs(ia): ...` — documentación de IA, análisis y planes
- `feat(db): ...` — esquema Prisma, migraciones y seed idempotente
- `feat(auth): ...` — autenticación JWT y control de acceso por roles
- `feat(products): ...` — endpoints de categorías y CRUD de productos
- `feat(web): ...` — interfaz Next.js y BFF con cookies HttpOnly
- `test(api): ...` — pruebas unitarias en Jest (`HU-E1`)
