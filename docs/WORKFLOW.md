# Flujo de trabajo

Flujo de Git para Dihedral: **git-flow completo**, desarrollador único, GitHub, merges híbridos y `develop` como rama predeterminada.

> **Estado:** CI de Fase 0 y Fase 4 activa en GitHub Actions (`.github/workflows/ci.yml`): checks `lint`, `typecheck`, `test`, `build` y job separado `e2e`. Los checks `lint`, `typecheck`, `test` y `build` están exigidos en la protección de ramas de GitHub de `develop` y `main`; el check `e2e` se configurará como requerido tras el merge de F4 (fuera del repositorio).

## Ramas

| Rama | Se crea desde | Se integra en | Merge | Se borra |
|---|---|---|---|---|
| `feature/<slug>` | `develop` | `develop` | Squash | Sí |
| `release/<version>` | `develop` | `main` y `develop` | Merge commit | Sí |
| `hotfix/<version>` | `main` | `main` y `develop` | Merge commit | Sí |
| `main` | — | — | Solo releases etiquetadas | No |
| `develop` | `main` | — | Integración | No |

- `main`: solo versiones publicadas. Cada release queda etiquetada.
- `develop`: integración continua y rama predeterminada en GitHub.
- `feature/*`: una rama por cambio coherente. Nombre corto en inglés, por ejemplo `feature/point-tool`.
- `release/*`: congelación de alcance antes de publicar, por ejemplo `release/0.1.0`.
- `hotfix/*`: corrección urgente sobre una versión publicada, por ejemplo `hotfix/0.1.1`.
- No se usan ramas `support/*` en el MVP.

## Nombres de rama

Formato: `<tipo>/<slug-corto>`.

Tipos permitidos: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `perf`, `build`, `ci`.

Ejemplos:

```text
feat/point-tool
fix/snap-ground-line
docs/workflow
chore/tauri-setup
```

Para releases y hotfixes se usa la versión:

```text
release/0.1.0
hotfix/0.1.1
```

## Commits

- Conventional Commits en inglés.
- Formato: `type(scope): summary`.
- Cuerpo opcional solo para explicar el porqué.
- Commits atómicos; evitar `WIP` en el historial compartido.

Scopes previstos: `domain`, `editor`, `preview3d`, `files`, `platform`, `ui`, `tauri`, `docs`, `deps`, `ci`.

Ejemplos:

```text
feat(domain): derive point projections from 3d coordinates
fix(editor): keep projections aligned while dragging
docs(workflow): define branch and pr conventions
```

## Pull requests

- Un PR por cambio coherente. Tamaño orientativo: menos de 400 líneas de diff.
- Título y descripción en inglés. Título en formato Conventional Commit; en PRs de feature, será el mensaje del squash y debe representar todo el PR.
- PR en borrador mientras el trabajo esté en curso.
- La descripción resume todo el PR (todos los commits y áreas afectadas), no solo los cambios más recientes, y se actualiza cuando se añaden commits:
  - qué cambia;
  - por qué;
  - cómo se probó;
  - capturas si hay cambios de UI.
- Antes de abrir o actualizar un PR, revisar `git log <base>..HEAD` y `git diff --stat <base>...HEAD` para comprobar que no falta ningún cambio en la descripción.
- Checklist antes de marcar listo:
  - tests pasan;
  - lint pasa;
  - typecheck pasa;
  - build pasa;
  - E2E pasa si aplica;
  - documentación actualizada si aplica; en PRs de cierre de fase: spec de la fase marcada como verificada, estado de la fase y del hito en `docs/ROADMAP.md`, y línea de estado en `README.md` y `AGENTS.md`.

## Política de merge

| Caso | Método | Motivo |
|---|---|---|
| `feature/*` → `develop` | Squash merge | Historial lineal y un commit por cambio |
| PR interno a `release/*` | Squash merge | Mantener limpia la rama de release |
| `release/*` → `main` | Merge commit | Conservar la release como hito |
| `main` → `develop` (back-merge) | Merge commit | Preservar la relación entre ramas |
| `hotfix/*` → `main` | Merge commit | Trazabilidad de la corrección publicada |
| `main` → `develop` tras hotfix | Merge commit | Sincronizar la corrección |

Reglas:

- Nunca hacer rebase sobre `main`, `develop` o `release/*`.
- La rama remota se borra automáticamente al mergear el PR (`.github/workflows/delete-merged-branch.yml`). `main` y `develop` nunca se borran porque están protegidas.
- El mensaje de squash usa el título del PR.

## Confirmaciones

Antes de ejecutar operaciones con efecto, el agente debe mostrar el comando exacto y pedir confirmación explícita al usuario.

Requieren confirmación:

- `git commit`
- `git push`
- crear PR (`gh pr create`)
- merge de PR / merge local
- crear o empujar tags
- borrar ramas locales/remotas
- crear el repositorio remoto o cambiar su configuración
- cualquier operación destructiva (`reset --hard`, `clean`, force push — estos últimos siguen prohibidos)

## Labels de pull requests

Los PRs se etiquetan automáticamente con `.github/workflows/labels.yml` al abrirse, editarse, actualizarse o reabrirse.

- **Tipo** (`type:*`): se deduce del prefijo Conventional Commit del título (`feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `perf`, `build`, `ci`). Al cambiar el título se retiran los `type:*` anteriores. Si no hay prefijo válido, el workflow avisa y no aplica ningún label de tipo.
- **Área** (`area:*`): se deduce de las rutas modificadas según `.github/labeler.yml`: `domain`, `editor`, `preview3d`, `files`, `platform`, `ui`, `docs`, `deps`, `ci`, `tauri`. Con `sync-labels: true` se retiran las áreas que dejan de estar en el diff.

Los labels deben existir en GitHub antes de que el workflow pueda aplicarlos. El workflow solo actúa en PRs del propio repositorio; en forks se omite porque el `GITHUB_TOKEN` no tiene permisos de escritura.

## Borrado de ramas mergeadas

`.github/workflows/delete-merged-branch.yml` borra la rama head de un PR cuando se mergea.

- Se activa con `pull_request: closed` cuando `merged == true`.
- Usa `contents: write` y la API de Git refs con `GITHUB_TOKEN`.
- Solo actúa en PRs del propio repositorio; los forks se omiten porque el `GITHUB_TOKEN` no tiene permisos sobre sus ramas.
- Omite ramas protegidas (`main`, `develop`) y ramas ya borradas, para no afectar a los back-merges ni fallar si el borrado se hizo desde la CLI.
- El back-merge tras una release o un hotfix sigue siendo `main` → `develop`, así que las ramas `release/*` y `hotfix/*` pueden borrarse al mergear el PR hacia `main`.
- La limpieza de la rama local sigue siendo manual: `git fetch --prune` y `git branch -D <rama>` tras un squash merge, solo con confirmación y habiendo verificado que el PR está `MERGED`.

## Protección de ramas (GitHub)

### `develop` (rama predeterminada)

- Requiere pull request antes de merge.
- 0 aprobaciones requeridas (modo desarrollador único).
- Requiere historial lineal.
- No permite force push ni borrado.
- Checks requeridos: `lint`, `typecheck`, `test`, `build` (configurados en la protección de ramas de GitHub); `e2e` pendiente de exigir tras el merge de F4.

### `main`

- Requiere pull request antes de merge.
- Convención: solo PRs desde `release/*` o `hotfix/*` (la restricción por patrón de rama se revisará cuando haya CI/rulesets avanzados).
- No requiere historial lineal, porque usa merge commits.
- No permite force push ni borrado.
- Checks requeridos: `lint`, `typecheck`, `test`, `build` (configurados en la protección de ramas de GitHub); `e2e` pendiente de exigir tras el merge de F4.

### Tags

- Tags `v*` protegidos contra borrado.

## CI

Configurada en `.github/workflows/ci.yml` (Fase 0 y Fase 4 activas).

- **Triggers:** `pull_request` y `push` a `develop` y `main`.
- **Jobs (checks):** `lint`, `typecheck`, `test`, `build` y `e2e` (separados, en paralelo).
- **Node:** versión de `.nvmrc` (`node-version-file`), con caché de npm.
- **Instalación:** `npm ci`.
- **E2E (`e2e`, Fase 4):** instala los tres navegadores con `npx playwright install --with-deps chromium firefox webkit`, ejecuta `npm run test:e2e` contra el build servido por `vite preview` y sube `playwright-report/` como artefacto cuando falla. En local, instalar primero los navegadores con `npx playwright install chromium firefox webkit`.

La CI crece con el proyecto:

- **Fase 0:** `lint`, `typecheck`, `test` y `build` web en cada PR/push a `develop` y `main`.
- **Fase 4:** smoke E2E en Chromium, Firefox y WebKit para los flujos con UI (job `e2e`).
- **Fase 14:** build y artefactos de Tauri en Windows, macOS y Linux.
- **Fase 16:** artefactos de release en tags `v*`.

Los checks `lint`, `typecheck`, `test` y `build` están exigidos en `develop` y `main` (`strict: false`, configurados con la API de GitHub). Añadir `e2e` como check requerido en la protección de ramas queda fuera del repositorio y se hace tras el merge de F4.

## Flujo diario (feature)

```bash
git switch develop
git pull --ff-only
git switch -c feat/point-tool

# trabajo y commits atómicos
git push -u origin feat/point-tool
gh pr create --base develop --fill --draft

# cuando CI pasa
gh pr ready
# auto-merge squash al pasar CI
```

## Flujo de release

1. Crear `release/0.1.0` desde `develop` al congelar el alcance.
2. En la rama de release solo entran fixes, documentación y ajustes de versión.
3. Abrir PR `release/0.1.0` → `main` con título `chore(release): v0.1.0`.
4. Hacer merge commit cuando la verificación aplicable esté en verde (CI cuando exista).
5. Crear tag anotado en `main`:

```bash
git switch main
git pull --ff-only
git tag -a v0.1.0 -m "v0.1.0"
git push origin v0.1.0
```

6. Abrir PR de back-merge `main` → `develop` con merge commit.
7. La rama remota `release/0.1.0` se borra automáticamente al mergear el PR; limpiar la copia local si existe.

## Flujo de hotfix

1. Crear `hotfix/0.1.1` desde `main`.
2. Aplicar la corrección y abrir PR → `main`.
3. Hacer merge commit y crear tag `v0.1.1`.
4. Hacer back-merge `main` → `develop`.
5. La rama remota `hotfix/0.1.1` se borra automáticamente al mergear el PR; limpiar la copia local si existe.

## Arranque (Fase 0)

1. `git init -b main` y commit inicial `chore: initialize project`.
2. Crear repositorio en GitHub y hacer push de `main`.
3. Crear `develop` desde `main` y hacerla rama predeterminada.
4. Configurar protección de `main` y `develop`.
5. Añadir `.github/pull_request_template.md` y, cuando exista el scaffold, `.github/workflows/ci.yml`.
6. Verificar que la CI esté configurada y que sus checks estén exigidos en la protección de ramas.
7. Mantener este documento actualizado cuando cambie el flujo.
