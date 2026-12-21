# SPEC 01 — Fase 0: base técnica

> **Status:** Implemented
> **Depends on:** Ninguna
> **Date:** 2026-12-20
> **Objective:** Dejar un proyecto Vite + React + TypeScript con Tailwind CSS v4, Radix UI, ESLint, Prettier, Vitest y CI que arranca con un shell mínimo y pasa lint, typecheck, test y build en cada PR.

## Por qué existe esta especificación

El repositorio solo contiene documentación y flujo Git. Sin una base ejecutable y verificable en CI, las fases de dominio y UI no tienen dónde apoyarse. Varias decisiones de esta fase condicionan el resto del MVP: Node 24, Tailwind v4 CSS-first, `typecheck` como check requerido y ausencia de hooks locales.

## Alcance

**Dentro:**

- Proyecto Vite + React + TypeScript creado desde la plantilla oficial y limpio de la demo.
- Node fijado con `.nvmrc` (`24`) y `engines.node: ">=22"` en `package.json`.
- TypeScript estricto con flags de seguridad adicionales.
- Tailwind CSS v4 con el plugin `@tailwindcss/vite` y configuración CSS-first en `src/styles/index.css`.
- Radix UI mediante el paquete único `radix-ui`, demostrado con un primitivo `Separator` en el shell.
- ESLint con flat config y reglas type-aware para `src/`, Prettier y scripts npm reales.
- Vitest con entorno `node` por defecto, `jsdom` por archivo y Testing Library.
- Un smoke test de `App` que comprueba el título y el separador de Radix.
- Estructura completa de `src/` según `AGENTS.md` más `tests/e2e/`, con `.gitkeep` en las carpetas vacías.
- Shell mínimo en español: título «Dihedral», una descripción de una línea y un separador Radix.
- CI en `.github/workflows/ci.yml` con jobs `lint`, `typecheck`, `test` y `build`.
- Actualización de `AGENTS.md`, `README.md` y `docs/WORKFLOW.md`.

**Fuera del alcance (para specs futuras):**

- Dominio geométrico, `Point3`, proyecciones y comandos (F1-F2).
- Layout del editor, lienzo SVG, temas Papel técnico/Blueprint y tokens visuales propios (F4, F15).
- Playwright y smoke E2E en navegadores (F4).
- Persistencia, IndexedDB y archivos `.dihedral` (F12).
- Tauri 2, carpeta `src-tauri/` y empaquetado de escritorio (F14).
- Dependencias de fases futuras: Zod, Zustand, Immer, Three.js y React Three Fiber.
- Husky, lint-staged u otros hooks de git.
- Configuración de editor compartida (`.vscode/`).
- Favicon e identidad visual propia.
- Activación de checks obligatorios en la protección de ramas de GitHub (configurada tras el merge, fuera del código del repositorio).
- Git-flow, que ya está operativo.

## Modelo de datos

Esta especificación no introduce estructuras de datos de dominio. Solo añade configuración del proyecto y contratos de scripts:

```jsonc
// package.json (fragmento)
{
  "name": "dihedral",
  "private": true,
  "type": "module",
  "engines": { "node": ">=22" },
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview",
    "typecheck": "tsc -b",
    "lint": "eslint . && prettier --check .",
    "format": "prettier --write .",
    "test": "vitest run",
    "test:watch": "vitest",
    "check": "npm run lint && npm run typecheck && npm run test && npm run build"
  }
}
```

Convenciones y valores fijados:

- **Node:** `.nvmrc` contiene `24`; `engines.node` es `>=22`; la CI usa `node-version-file: .nvmrc`.
- **TypeScript:** `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noUnusedLocals`, `noUnusedParameters` y `verbatimModuleSyntax`. Sin `exactOptionalPropertyTypes`.
- **Prettier:** `singleQuote: true`, `semi: true`, `trailingComma: "all"`, `printWidth: 100`, `tabWidth: 2`.
- **Prettier ignore:** `dist/`, `coverage/`, `package-lock.json` y `*.md`.
- **Imports:** rutas relativas; sin alias `@/*`.
- **Vitest:** `environment: "node"`, `include: ["src/**/*.test.{ts,tsx}"]` y `setupFiles: ["src/test/setup.ts"]`.
- **Checks de CI:** `lint`, `typecheck`, `test`, `build`.

## Plan de implementación

1. **Scaffold de Vite y fijado de Node.** Crear el proyecto con la plantilla oficial `react-ts` sin sobrescribir `README.md`, `AGENTS.md`, `LICENSE`, `.gitignore`, `.gitattributes`, `docs/` ni `.github/`. Ajustar `package.json` (`name: "dihedral"`, `private: true`, `type: "module"`, `engines.node: ">=22"`) y añadir `.nvmrc` con `24`. Verificación: `npm install`, `npm run dev` y `npm run build` funcionan con la plantilla.
2. **Estructura de carpetas y shell mínimo.** Crear `src/app/`, `src/domain/`, `src/features/editor/`, `src/features/preview3d/`, `src/features/files/`, `src/platform/`, `src/components/`, `src/styles/`, `src/test/` y `tests/e2e/`. Las carpetas vacías llevan `.gitkeep`; no se crea `src-tauri/`. Mover el entry a `src/app/main.tsx` y configurar `index.html` con `lang="es"`, `<title>Dihedral</title>` y una meta descripción en español. Sustituir `App.tsx` por el shell: `<main>` a pantalla completa con `<h1>Dihedral</h1>` y el texto «Editor de dibujo diédrico para web y escritorio.». Eliminar assets y estilos de la demo de Vite. Verificación: el navegador muestra el shell y `npm run build` pasa.
3. **TypeScript estricto.** Activar los flags acordados en `tsconfig.app.json` y mantener `tsconfig.node.json` para `vite.config.ts`. Añadir el script `typecheck` y cambiar `build` a `tsc -b && vite build`. Verificación: `npm run typecheck` y `npm run build` pasan.
4. **Tailwind CSS v4.** Instalar `tailwindcss` y `@tailwindcss/vite`, y registrar `tailwindcss()` en `vite.config.ts`. Dejar `src/styles/index.css` con `@import "tailwindcss";` y estilizar el shell con utilidades estándar (centrado vertical y horizontal, fondo y texto neutros). Sin tokens de tema propios ni `tailwind.config.js`. Verificación: el shell se ve centrado en `npm run dev` y el build pasa.
5. **Radix UI.** Instalar el paquete único `radix-ui` y renderizar `Separator` entre el título y la descripción del shell. Verificación: el separador se ve en `npm run dev`.
6. **Vitest y Testing Library.** Instalar `vitest`, `jsdom`, `@testing-library/react`, `@testing-library/dom` y `@testing-library/jest-dom`. Configurar el bloque `test` en `vite.config.ts` con `environment: "node"`, `include` limitado a `src/**/*.test.{ts,tsx}` y `setupFiles: ["src/test/setup.ts"]`. En `src/test/setup.ts` importar `@testing-library/jest-dom/vitest`. Añadir `src/app/App.test.tsx` con `// @vitest-environment jsdom`, que renderiza `App` y comprueba el encabezado «Dihedral» y el rol `separator`. Añadir los scripts `test` y `test:watch`. Verificación: `npm run test` pasa.
7. **ESLint y Prettier.** Instalar `eslint`, `@eslint/js`, `typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`, `eslint-config-prettier` y `prettier`. Crear `eslint.config.js` (flat config, ESM) con `@eslint/js` recommended, reglas type-checked de `typescript-eslint` solo para `src/**/*.{ts,tsx}`, `react-hooks`, `react-refresh` y `eslint-config-prettier` al final; ignorar `dist/` y `coverage/`. Crear `.prettierrc.json` y `.prettierignore` según el modelo de datos. Añadir los scripts `lint` y `format`. Formatear el código nuevo con `npm run format`. Verificación: `npm run lint` pasa.
8. **Gate local.** Añadir el script `check` y ejecutar `npm run check`. Verificación: lint, typecheck, test y build pasan en secuencia.
9. **CI en GitHub Actions.** Crear `.github/workflows/ci.yml` con permisos `contents: read`, triggers `pull_request` y `push` sobre `develop` y `main`, y `concurrency` con `cancel-in-progress: true`. Definir cuatro jobs (`lint`, `typecheck`, `test`, `build`) que hacen checkout, configuran Node con `node-version-file: .nvmrc` y caché de npm, instalan con `npm ci` y ejecutan el script correspondiente (`npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`). Verificación: el PR de la feature ejecuta los cuatro jobs en verde.
10. **Documentación.** Actualizar la sección de comandos de `AGENTS.md` con los scripts reales. Actualizar «Puesta en marcha» de `README.md` con los comandos vigentes y eliminar la nota de pendiente. Actualizar la sección CI de `docs/WORKFLOW.md`: CI activa, checks `lint`, `typecheck`, `test` y `build`, y verificación de los checks exigidos en la protección de ramas tras el merge. Verificación: `npm run check` sigue pasando y los documentos coinciden con `package.json` y `ci.yml`.

## Criterios de aceptación

- [x] `npm ci` instala dependencias sin errores con Node 24.
- [x] `.nvmrc` contiene `24` y `package.json` declara `engines.node` `>=22`.
- [x] `npm run dev` sirve la app y muestra «Dihedral», la descripción en español y un separador de Radix, sin errores en consola ni restos de la demo de Vite.
- [x] `index.html` declara `lang="es"` y `<title>Dihedral</title>`.
- [x] `src/styles/index.css` importa Tailwind y `vite.config.ts` registra `@tailwindcss/vite`; no existe `tailwind.config.js`.
- [x] `npm run lint` ejecuta ESLint y `prettier --check .` y termina con código 0.
- [x] `npm run typecheck` termina con código 0 con los flags estrictos acordados.
- [x] `npm run test` ejecuta el smoke test de `App` en jsdom y pasa.
- [x] `npm run build` genera `dist/` y termina con código 0.
- [x] `npm run check` ejecuta lint, typecheck, test y build y termina con código 0.
- [x] `.github/workflows/ci.yml` define los jobs `lint`, `typecheck`, `test` y `build` y se dispara en PRs y pushes a `develop` y `main`.
- [x] El PR de la feature muestra los cuatro checks en verde.
- [x] Existen las carpetas de `src/` de `AGENTS.md` más `tests/e2e/`, las vacías tienen `.gitkeep`, y no existe `src-tauri/`, `.vscode/` ni alias `@/*`.
- [x] `package.json` no incluye Zod, Zustand, Immer, Three.js, React Three Fiber, Playwright, Husky ni lint-staged.
- [x] `AGENTS.md`, `README.md` y `docs/WORKFLOW.md` reflejan los scripts, el arranque y la CI reales.

## Decisiones tomadas y descartadas

- **Sí: Node 24 en `.nvmrc` y CI, con `engines.node >=22`.** Coincide con el entorno local (v24.22.0) y con el README; `>=22` mantiene compatibilidad con el mínimo declarado.
- **No: fijar Node 22 en CI.** Obligaría a mantener dos versiones sin ganancia para el MVP.
- **Sí: Tailwind v4 con `@tailwindcss/vite` y configuración CSS-first.** Es la integración recomendada y elimina `tailwind.config.js` y PostCSS.
- **No: Tailwind v3 con PostCSS.** Añade configuración y usa la versión anterior.
- **Sí: paquete único `radix-ui` con un `Separator` en el shell.** Una sola dependencia y el smoke test demuestra que Radix funciona en el render.
- **No: instalar primitivas `@radix-ui/react-*` una a una.** Se pospone hasta que la UI real lo justifique.
- **Sí: solo dependencias de Fase 0.** Evita dependencias sin uso; Zod, Zustand, Immer y Three.js entran en las fases que los necesitan.
- **No: instalar el stack completo ahora.** Aumenta instalación y superficie de actualización sin beneficio inmediato.
- **Sí: TypeScript `strict` + flags de seguridad, sin `exactOptionalPropertyTypes`.** Aporta precisión en índices y parámetros sin la fricción de ese flag con tipos de React y Radix.
- **Sí: imports relativos; sin alias `@/*`.** Evita duplicar la configuración del alias en TypeScript y Vite.
- **Sí: Vitest con entorno `node` por defecto y `jsdom` por archivo.** El dominio futuro se prueba sin DOM y el smoke test de UI declara el entorno que necesita.
- **No: `jsdom` global.** Penaliza tests puros de dominio que llegarán en F1.
- **No: `passWithNoTests`.** Un smoke test real verifica el shell y Radix desde el primer día.
- **Sí: `@testing-library/jest-dom` en `setupFiles`.** Aporta matchers de DOM legibles con configuración mínima.
- **Sí: `lint` ejecuta ESLint y `prettier --check .`; `format` escribe.** Un solo comando de verificación y sin `eslint-plugin-prettier`.
- **No: `eslint-plugin-prettier` ni script separado `format:check`.** Menos piezas y sin reglas de formato duplicadas en ESLint.
- **No: Prettier sobre Markdown.** Evita reformatear la documentación existente en esta fase; `.prettierignore` excluye `*.md`.
- **Sí: ESLint flat config con reglas type-checked solo en `src/`.** `vite.config.ts` y la configuración no quedan acoplados a reglas type-aware.
- **Sí: sin hooks locales (Husky/lint-staged).** `npm run check` y la CI son la puerta de calidad, con menos dependencias y fricción en commits.
- **Sí: CI con cuatro jobs separados y `typecheck` como check requerido.** Feedback paralelo y granularidad por responsabilidad; `docs/WORKFLOW.md` se actualiza para listarlo.
- **No: tres jobs con `typecheck` dentro de `lint`.** Mezcla responsabilidades y hace más lento el check de lint.
- **Sí: CI en `pull_request` y `push` a `develop` y `main`, con cancelación de ejecuciones obsoletas y `contents: read`.** Cubre PRs y la rama de integración con permisos mínimos.
- **Sí: tags de versión mayor vigentes para `actions/checkout` y `actions/setup-node`.** Simplicidad para un desarrollador único; se actualizan dentro de la misma major.
- **Sí: CI usa `node-version-file: .nvmrc`.** Una sola fuente para la versión de Node.
- **No: `.vscode/` compartido.** Cada desarrollador mantiene su editor; el repo no impone extensiones.
- **No: favicon ni identidad visual en Fase 0.** Se eliminan los assets de la demo y la identidad visual llega con los temas.
- **No: Playwright en Fase 0.** El roadmap lo incorpora en F4 con la primera UI interactiva.
- **No: activar la protección de ramas desde el repositorio.** Es configuración de GitHub; el spec deja los nombres de los checks y la actualización de `docs/WORKFLOW.md`.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| La plantilla de Vite se genera en un directorio no vacío y puede sobrescribir archivos existentes. | Generar el scaffold en un directorio temporal o añadir solo los archivos nuevos; no tocar `README.md`, `AGENTS.md`, `LICENSE`, `.gitignore`, `.gitattributes`, `docs/` ni `.github/`. |
| `prettier --check .` falla por Markdown existente que no sigue Prettier. | `.prettierignore` excluye `*.md` y `package-lock.json`; Prettier solo valida código y configuración. |
| Las reglas type-aware de ESLint fallan en archivos fuera de `tsconfig.app.json`. | Aplicarlas solo a `src/**/*.{ts,tsx}`; `vite.config.ts` queda en `tsconfig.node.json` y sin reglas type-aware. |
| Vitest recoge tests de `tests/e2e` cuando se añada Playwright en F4. | `test.include` se limita a `src/**/*.test.{ts,tsx}` desde Fase 0. |
| Los checks obligatorios no protegen los merges hasta configurarlos en GitHub. | Validar los cuatro jobs en el PR de la feature y configurar la protección de ramas con esos checks tras el merge; `docs/WORKFLOW.md` lo documenta. |

## Qué **no** entra en esta especificación

- Dominio geométrico y proyecciones (F1-F2).
- Layout del editor, lienzo y temas (F4, F15).
- Playwright y E2E (F4).
- Persistencia y archivos (F12).
- Tauri y escritorio (F14).
- Dependencias futuras (Zod, Zustand, Immer, Three.js, React Three Fiber).
- Hooks de git, configuración de editor compartida y favicon.
- Protección de ramas en GitHub y git-flow.

Cada uno de esos puntos, si aplica, va en su propia spec o fase.
