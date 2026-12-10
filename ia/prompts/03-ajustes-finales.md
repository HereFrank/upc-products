# Registro de Prompts — Ajustes Finales (Pruebas en `src/test/` y Flujo IA)

Este documento registra los ajustes finales solicitados por el candidato tras completar la Fase 2 (`HU-E1` a `HU-E3`), enfocados en ordenar la ubicación de las pruebas de la API y documentar con precisión el flujo real de trabajo asistido por IA.

---

## Prompts literales del candidato

> perfecto ya que tenemos todo practicamente listo creo que faltan unos detalles primero creo que podemos estructurar mejor los test para que esten agrupados todos dentro de src/test no te parece?
>
> obviamente podremos ubicar a que archivo pertenece la prueba porque estara exactamente ubicada dentro de test tal como lo hace su archivo al cual esta probando.
>
> ademas de eso creo en la parte de ia no fuiste muy especifico es decir dijiste que uso gemini como mi ia, pero creo que seria bueno que explicaras algo asi como que como uso el entorno gentle-shell, trabajado con un orquestador y sub agentes, muchas veces trabajo en modo full orquestacion donde uso un muy buen modelo (pero con mayor costes por token) como orquestador en este caso para el proyecto use neon en hight como orquestador y como subagente ejecutor uso gemini hydrogen en hight ademas creo seria un poco aclarativo que expliques que mi entorno gentle-shell tambien hace uso de la metodologia odd, para asegurarse llevar a cabo las tareas de la mejor forma, siguiendo un proceso que se hace solo cuando es realmente necesario por lo que podemos explorar informacion, verificarla y demas con un modelo diferente y en paralelo, en mi caso la configuracion actual que tengo es siempre orquestar con neon y al delegar trabajar con hydrogen generalmente en hight

---

## Extracto de criterio (qué se aceptó, modificó o descartó)

| Decisión | Detalle y motivo |
|----------|------------------|
| **Aceptado** | Mover los `12` archivos `*.spec.ts` a `apps/api/src/test/**` espejando `src/`, y documentar en [`ia/README.md`](../README.md) el flujo real `Gentle Shell` + Full Orquestación (`Gemini Neon High` como orquestador + `Gemini Hydrogen High` como subagente ejecutor) + metodología `ODD` (con exploración y verificación en paralelo). |
| **Modificado** | Se ajustó `apps/api/jest.config.ts` (`testRegex`), `apps/api/tsconfig.build.json` (`exclude` con `src/test`) y la ruta relativa hacia `data/productos.csv` en `csv-import.spec.ts` para que el compilado `dist/` no empaque archivos de prueba. |
| **Descartado** | Mantener las pruebas unitarias/HTTP colocadas junto al código fuente en `apps/api/src/**` y conservar en `ia/README.md` una descripción genérica de IA sin especificar roles, modelos ni `ODD`. |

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
