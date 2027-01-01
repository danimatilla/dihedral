# AGENTS.md

Instrucciones para agentes que trabajen en este repositorio.

## Resumen

- **Proyecto:** Dihedral, editor de dibujo diédrico para web y escritorio (Windows, macOS y Linux).
- **Estado:** F0-F7 implementadas (Hito 1 completado, Hito 2 en curso); siguiente: F8.
- **Objetivo del MVP:** editor libre de fundamentos (punto, recta, plano), con vista 3D sincronizada y persistencia local.
- **Plataformas:** web y escritorio en el MVP. Base preparada para otras plataformas (móvil/tablet) sin empaquetado ni UI táctil específica en el MVP.
- **Idioma:** código, identificadores, comentarios técnicos, mensajes de commit y título y descripción de PR en inglés. Interfaz de usuario y documentación en español.

## Comandos

```bash
npm install
npm run dev          # web dev server (Vite)
npm run build        # typecheck + production build
npm run preview      # preview production build
npm run typecheck    # TypeScript (tsc -b)
npm run lint         # ESLint + Prettier check
npm run format       # Prettier write
npm run test         # Vitest (run once)
npm run test:watch   # Vitest (watch)
npm run test:e2e     # Playwright (Chromium, Firefox y WebKit) contra vite preview
npm run check        # lint + typecheck + test + build
```

Antes de dar un cambio por terminado, ejecutar `npm run check` (o los comandos relevantes si el tooling aún no cubre todo). Para `npm run test:e2e` hay que instalar los navegadores de Playwright en local con `npx playwright install chromium firefox webkit` (en CI, `npx playwright install --with-deps chromium firefox webkit`).

## Flujo de trabajo

- Git-flow completo en GitHub: `main` (releases), `develop` (integración, rama predeterminada), `feature/*`, `release/*`, `hotfix/*`.
- Ramas desde `develop` para trabajo normal: `<tipo>/<slug-corto>` en inglés (`feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `perf`, `build`, `ci`).
- Conventional Commits en inglés: `type(scope): summary`. Scopes: `domain`, `editor`, `preview3d`, `files`, `platform`, `ui`, `tauri`, `docs`, `deps`, `ci`.
- Merges híbridos: squash en `feature/* -> develop`; merge commit en `release/* -> main` y back-merges `main -> develop`; merge commit en hotfixes.
- PRs pequeños (< 400 líneas orientativo), con título y descripción en inglés que resuman todo el PR (todos los commits; qué/por qué/cómo se probó) y checklist (tests, lint, typecheck, build, E2E si aplica, docs). La descripción se actualiza al añadir commits.
- CI activa en GitHub Actions (`.github/workflows/ci.yml`): checks `lint`, `typecheck`, `test`, `build` y job separado `e2e` (smoke en Chromium, Firefox y WebKit) en PRs y pushes a `develop`/`main`. La protección de ramas exige `lint`, `typecheck`, `test` y `build` en `develop` y `main`; `e2e` se añadirá como check requerido tras el merge de F4 (configuración en GitHub).
- Labels automáticos en PRs (`.github/workflows/labels.yml`): `type:*` desde el prefijo del título y `area:*` desde `.github/labeler.yml`.
- Skill de apoyo: skill global `git-flow` y comandos globales `/feature`, `/release`, `/hotfix`.
- Detalle completo en [docs/WORKFLOW.md](./docs/WORKFLOW.md).

## Confirmación obligatoria

- No ejecutar `git commit`, `git push`, creación de PRs, merges, tags ni borrado de ramas sin confirmación explícita del usuario.
- Antes de cualquier operación git/remota con efecto, mostrar el comando exacto y esperar confirmación.
- La creación de ramas locales también requiere confirmación (los scripts de la skill global `git-flow` la piden).

## Estructura prevista

```text
src/
  app/          # shell de aplicación, temas, atajos
  domain/       # geometría, proyecciones, documento, comandos
  features/
    editor/     # lienzo 2D, herramientas, inspector, capas
    preview3d/  # escena 3D y animación de plegado
    files/      # abrir, guardar, exportar, autoguardado
  platform/     # adaptadores web/escritorio (archivos, almacenamiento)
  components/   # vistas React reutilizables
  styles/       # estilos globales y tokens
  test/         # tests unitarios e integración (Vitest), estructura espejo de src/
src-tauri/      # shell de escritorio Tauri 2
tests/          # pruebas end-to-end (Playwright)
docs/           # roadmap, arquitectura y decisiones
```

## Fronteras

- `src/domain/` debe ser código puro: sin imports de React, Three.js, Zustand, DOM o APIs de Tauri.
- La UI consume el dominio; el dominio no conoce la UI.
- La UI no importa APIs de Tauri ni APIs de navegador para archivos/persistencia directamente; usa adaptadores en `src/platform/`.
- La interacción del lienzo usa Pointer Events para mantener compatibilidad con ratón, teclado, lápiz y táctil.
- La geometría y las reglas de documento deben ser deterministas y testeables.
- No introducir backend, cuentas, telemetría ni sincronización en la nube en el MVP.

## Invariantes del dominio

- El modelo 3D es la fuente de verdad. Las proyecciones 2D se derivan, no se almacenan como verdad independiente.
- Coordenadas de punto: `(x, y, z)` donde `x` es distancia sobre la línea de tierra, `y` es alejamiento (positivo delante del PV) y `z` es cota (positiva sobre el PH).
- Proyección vertical en papel: `(x, -z)`.
- Proyección horizontal abatida en papel: `(x, y)`.
- Las operaciones geométricas deben usar tolerancia explícita (`epsilon`) para comparaciones de punto flotante.
- Las dependencias entre entidades forman un grafo dirigido acíclico; no permitir ciclos.
- El documento `.dihedral` debe ser versionado y validado con esquema (Zod).

## Convenciones

- TypeScript estricto; evitar `any`.
- Nombres en inglés para archivos, tipos, funciones y variables.
- UI y documentación del repositorio en español; título y descripción de PR en inglés.
- Preferir funciones pequeñas, puras y nombres claros.
- No duplicar lógica geométrica entre 2D y 3D: centralizar en `domain`.
- Vistas React reutilizables en `src/components/`; `src/features/` contiene la lógica/estado de cada feature (no vistas genéricas).
- Mantener el formato `.dihedral` compatible mediante migraciones de versión.
- No depender de File System Access API como única ruta de archivos; mantener fallback web compatible.
- Mantener el layout usable en ventanas estrechas; la experiencia principal es de escritorio.

## Tests

- Añadir tests unitarios para toda lógica nueva en `src/domain/`.
- Tests unitarios e integración (Vitest) en `src/test/`, con estructura espejo de `src/` (p. ej. `src/domain/foo.ts` -> `src/test/domain/foo.test.ts`).
- Tests end-to-end (Playwright) en `tests/e2e/`.
- Cubrir casos normales y límites: puntos en PH/PV/LT, rectas paralelas/perpendiculares a LT, planos degenerados, pertenencias límite.
- Añadir tests E2E para flujos críticos cuando exista la UI: crear entidades, deshacer/rehacer, guardar/abrir, exportar.
- Ejecutar E2E en Chromium, Firefox y WebKit cuando el flujo esté disponible.

## Definición de hecho

- El cambio cumple el alcance pedido y no rompe invariantes del dominio.
- Hay tests para la lógica nueva o modificada, o justificación clara si no aplica.
- Lint, tests y build pasan cuando el proyecto ya tenga tooling.
- La documentación se actualiza si cambia el comportamiento, la estructura o los comandos.
- Al cerrar una fase, actualizar la spec de la fase (`Status` y criterios verificados), `docs/ROADMAP.md` (estado de la fase y del hito) y la línea de estado de `README.md` y `AGENTS.md` (`docs/WORKFLOW.md` si cambia CI/proceso; `docs/ARCHITECTURE.md` y `docs/DECISIONS.md` si aplica).

## Qué no hacer

- No copiar textos ni imágenes de dibujotecni.com.
- No añadir dependencias innecesarias.
- No meter lógica geométrica en componentes React.
- No guardar estado derivado contradictorio entre 2D y 3D.
- No usar almacenamiento remoto ni servicios externos para datos del usuario.
- No acoplar la UI a una sola plataforma de escritorio.

## Referencias

- [README.md](./README.md)
- [docs/ROADMAP.md](./docs/ROADMAP.md)
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- [docs/DECISIONS.md](./docs/DECISIONS.md)

## graphify (opcional, solo desarrollo)

- Graphify es una herramienta de contexto para agentes, no una dependencia de la aplicación. El grafo se genera en local en `graphify-out/` y está ignorado por git. Si `graphify-out/graph.json` no existe, ignorar esta sección.
- Uso recomendado: solo para preguntas estructurales o transversales (arquitectura, dependencias, quién usa X, impacto de un cambio). Para búsquedas puntuales (dónde está definido algo, leer un archivo concreto) usar grep/Read directamente.
- Consultas con salida acotada: `graphify explain "<concepto>"`, `graphify path "<A>" "<B>"` o `graphify query "<pregunta>" --budget 1000`. No hace falta cargar la skill `/graphify` para consultar el grafo ni repetir esta regla en subagentes.
- Mantenimiento: ejecutar `graphify update .` (solo AST, sin llamadas a modelos) cuando el grafo esté desactualizado, por ejemplo al cerrar una tarea o antes de una consulta estructural, no tras cada edición. Para regenerar desde cero: `graphify extract . --code-only` (sin envío de documentación ni claves API).
- Instalación: `uv tool install graphifyy` y `graphify install --platform opencode --project`. El skill y el plugin de OpenCode están en `.opencode/`; son archivos generados, no editar a mano.
- No versionar `graphify-out/` ni incluirlo en PRs; es un artefacto local y puede quedar desactualizado.
