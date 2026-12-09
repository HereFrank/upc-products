# Registro de Prompts — Fase 0: Análisis y Planificación Inicial

Este documento conserva los prompts iniciales del candidato y las confirmaciones clave que definieron la arquitectura base antes de escribir código de producción.

---

## 1. Prompt inicial del candidato (Análisis de especificaciones y plan de entorno)

**Objetivo:** Establecer las reglas de trabajo, advertir sobre el perfil no técnico del Product Owner en `PruebaTecnica_Productos_UPC.pdf`, inspeccionar `data/productos.csv`, `docker-compose.yml` y `README.md`, y generar un análisis crítico junto con un plan de entorno y estructura antes de implementar.

```text
Estoy realizando una prueba tecnica basada en un catalogo de productos identificados por código UPC:
Ten en cuenta que las historias de usuario están redactadas por un Product Owner (perfil no técnico).
El paquete incluye el PDF con las instrucciones completas, data/productos.csv, docker-compose.yml, dotenv example y README.md.
Requisitos obligatorios. Sin excepciones.
1. Stack obligatorio y no negociable: Backend Node.js con NestJS, Frontend ReactJS con Next.js, Base de datos PostgreSQL usando docker-compose.yml entregado, Repositorio público.
2. Carpeta ia/ en la raíz del repositorio (README.md, prompts/, planes/).
3. Historial de commits incremental (Conventional Commits).
como el product owner es un perfil no tecnico tenemos que estar atentos a las peticiones de la funcionalidades requeridas y que solucion tecnica se plantea y si realmente es la mejor solucion para lo que queremos hacer
como te daras cuentas las especificaciones de lo que tenemos que hacer tambien estan en @PruebaTecnica_Productos_UPC.pdf
haz un analisis detallado y un buen plan para primero preparar nuestro entorno, con una buena estructura de carpetas para lo que queremos construir, que cumpla con las especificaciones.
despues procederemos a la implementacion de los requerimientos que son excluyentes y por ultimo los extras
```

### Resultado obtenido y revisión del candidato

A partir de este prompt, la IA:
1. Extrajo y auditó el contenido completo de `PruebaTecnica_Productos_UPC.pdf`, identificando **16 trampas o anti-patrones** redactados por el PO no técnico (seguridad JWT, HTTP semántico, modelado de `UpcCode`, auditoría, manejo de errores `500`, secretos en Git y carga inicial).
2. Inspeccionó las 121 líneas de `data/productos.csv` e identificó **20 anomalías deliberadas** en los datos de origen.
3. Propuso una estructura de monorepo con `pnpm` (`apps/api`, `apps/web`, `data/`, `ia/`) y presentó la elección de ORM (**Prisma** vs TypeORM) para validación del candidato antes de modificar el repositorio.

---

## 2. Confirmación de ORM y autorización de Fase 0

**Objetivo:** Confirmar el ORM elegido para la capa de persistencia y autorizar la ejecución de la Fase 0 (bootstrap del monorepo, configuración de NestJS + Prisma, Next.js y documentación inicial en `ia/`).

```text
Sí usemos prisma como nuestro ORM y procede con la fase 0 entonces
```

### Alcance autorizado tras la confirmación

- **ORM confirmado:** Prisma (con migraciones versionadas en `apps/api/prisma/` y PostgreSQL 16 vía `docker-compose.yml`).
- **Fase 0 autorizada:**
  - Configuración raíz del monorepo (`pnpm-workspace.yaml`, `package.json`, `.gitignore` protegiendo archivos secretos de entorno).
  - Inicialización de `apps/api` (NestJS + Prisma, puerto `3000`).
  - Inicialización de `apps/web` (Next.js App Router + React + Tailwind CSS, puerto `3001`).
  - Creación de la estructura inicial en `ia/` (`README.md`, `prompts/`, `planes/`).
- **Fases siguientes (pendientes de autorización explícita tras cerrar Fase 0):**
  - **Fase 1:** Historias obligatorias `HU-01` a `HU-04`.
  - **Fase 2:** Historias extra `HU-E1` a `HU-E3`.
