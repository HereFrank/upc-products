# Registro de Prompts — Ajustes Finales (Pruebas en `src/test/` y Flujo IA)

Este documento registra los ajustes finales solicitados por el candidato tras completar la Fase 2 (`HU-E1` a `HU-E3`), enfocados en ordenar la ubicación de las pruebas de la API y documentar con precisión el flujo real de trabajo asistido por IA.

---

## 1. Reorganización de pruebas de la API (`apps/api/src/test/`)

El candidato solicitó reorganizar todas las suites Jest de la API (`12` archivos `*.spec.ts`) para centralizarlas bajo `apps/api/src/test/`, manteniendo la misma jerarquía de carpetas del código fuente (`apps/api/src/`):

- **Estructura espejo objetivo en `apps/api/src/test/`:**
  - `src/test/app.controller.spec.ts`
  - `src/test/auth/` (`auth.http.spec.ts`, `auth.service.spec.ts`, `roles.guard.spec.ts`)
  - `src/test/categories/` (`categories.service.spec.ts`)
  - `src/test/common/filters/` (`all-exceptions.filter.spec.ts`)
  - `src/test/common/import/` (`csv-import.spec.ts`)
  - `src/test/common/validation/` (`date.validator.spec.ts`, `upc.validator.spec.ts`)
  - `src/test/health/` (`health.controller.spec.ts`)
  - `src/test/products/` (`products.http.spec.ts`, `products.service.spec.ts`)
- **Ajustes técnicos vinculados:** actualización de rutas de importación relativas, ruta de lectura de `data/productos.csv` en `csv-import.spec.ts`, `rootDir` / `testRegex` en `apps/api/jest.config.ts` y exclusión de `src/test` en `apps/api/tsconfig.build.json` para no empaquetar pruebas en el artefacto `dist/`.

---

## 2. Documentación explícita del flujo con IA (`Gentle Shell` + Full Orquestación + `ODD`)

El candidato solicitó ampliar [`ia/README.md`](../README.md) para reflejar con exactitud las herramientas, la estrategia de modelos y la metodología empleadas durante todo el proyecto:

1. **Entorno y modo de operación:** `Gentle Shell` (harness **el Gentleman / Pi**) trabajando en modo **Full Orquestación** (orquestador principal + subagentes especializados).
2. **Estrategia de modelos y optimización de costos:**
   - **Orquestador — Gemini Neon (High):** modelo de mayor capacidad de razonamiento (y mayor costo por token), reservado para planificación, auditoría crítica de las trampas del Product Owner, diseño arquitectónico, coordinación de tareas, verificación y toma de decisiones.
   - **Subagente ejecutor — Gemini Hydrogen (High):** modelo delegado para la implementación acotada por unidad de trabajo con superficies de edición explícitas.
   - **Exploración y verificación en paralelo:** uso de subagentes dedicados (`gentle-ai-explore` para lectura/mapeo del código y `gentle-ai-verify` para auditoría independiente de seguridad y comportamiento) que permiten validar información y ejecutar tareas en paralelo sin saturar la ventana de contexto del orquestador.
3. **Metodología ODD (Organic Driven Development):** cómo `Gentle Shell` aplica ODD para asegurar calidad y orden — dimensionando cada tarea según su riesgo real, evitando ceremonias innecesarias en cambios simples y activando seguimiento estructurado, verificación independiente y TDD solo donde realmente aporta valor.

---

## 3. Alineación documental y validación de enlaces

Como cierre del ajuste, se actualizó la documentación en [`README.md`](../../README.md), [`ia/README.md`](../README.md) e [`ia/planes/02-extras-fase-2.md`](../planes/02-extras-fase-2.md) para reflejar el layout `apps/api/src/test/`, enlazar este documento y validar que todos los enlaces relativos Markdown en `README.md` e `ia/**/*.md` resuelvan sin enlaces rotos.
