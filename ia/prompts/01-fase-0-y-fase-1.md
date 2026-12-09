# Registro de Prompts — Cierre de Fase 0 y Ejecución de Fase 1

Este documento registra las confirmaciones e intervenciones operativas del candidato desde el cierre de la Fase 0 hasta la implementación de los requerimientos obligatorios de la Fase 1 (`HU-01` a `HU-04`).

---

## 1. Confirmación previa de ORM y arranque de Fase 0

Tras revisar la auditoría del PDF y el plan de entorno propuesto en [`00-analisis-y-plan-inicial.md`](../planes/00-analisis-y-plan-inicial.md), el candidato aprobó el uso de **Prisma ORM** y autorizó la ejecución de la Fase 0:

```text
Sí usemos prisma como nuestro ORM y procede con la fase 0 entonces
```

**Resultado en Fase 0:**
- Se inicializó el monorepo `pnpm workspaces` con `.gitignore`, `apps/api` (NestJS 11 + Prisma 6 + Jest) y `apps/web` (Next.js 15 + React 19 + Tailwind CSS 4).
- Se dejó documentada la base inicial en `ia/` (`commits`: `14fc5c9`, `d7682a4`, `2598111`, `fc5589c`).
- Al levantar `docker compose up -d`, se detectó que otro proyecto local (`employee-record-dev-postgres-1`) ocupaba el puerto `5432` del host, impidiendo enlazar `prueba-upc-db`.

---

## 2. Resolución de conflicto en puerto `5432` y autorización de Fase 1

El candidato liberó el puerto `5432` deteniendo el contenedor externo en conflicto y autorizó continuar con la **Fase 1** (implementación de las historias de usuario obligatorias `HU-01` a `HU-04`):

```text
ya frene employee-record-dev-postgress-1  puedes continuar
```

**Verificación inmediata tras la autorización:**
- Se recreó y levantó el contenedor `prueba-upc-db` (`postgres:16-alpine`) en `0.0.0.0:5432->5432/tcp` con estado `healthy`.
- Se validó conectividad real mediante `SELECT 1 AS db_ok` retornando `1`.

---

## 3. Progresión ejecutada en Fase 1 (`HU-01` a `HU-04`)

Con la base de datos operativa y la autorización de Fase 1 activa, se ejecutaron secuencialmente las unidades de trabajo obligatorias:

1. **Modelo 3NF y Seed Idempotente (`HU-01`, commit `3ab3a63`):** Creación de `schema.prisma`, migración inicial `20261209191523_init_catalog_and_users` y comando `pnpm db:seed` sobre `data/productos.csv` + usuarios `bcrypt` (verificado con doble ejecución idempotente).
2. **Autenticación JWT, RBAC y Filtro Global de Excepciones (`HU-03` y `HU-04`, commit `f672a4d`):** Implementación de `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, guards JWT + `@Roles(...)` y `AllExceptionsFilter` con `requestId`, validados por pruebas unitarias y 12 sondas HTTP independientes.
3. **Endpoints de Categorías y CRUD de Productos (`HU-02` y `HU-04`, commit `c1d5f71`):** Implementación de lectura de categorías/subcategorías, CRUD completo de `/products`, validación UPC-A y auditoría server-derived, además de la corrección del script `start` en `apps/api/package.json`.
4. **Documentación completa y capa Frontend BFF (`HU-02`..`HU-04`):** Actualización integral de [`README.md`](../../README.md) e `ia/` junto con la interfaz web en `apps/web`.
