# Dihedral

Editor de dibujo diédrico para web y escritorio (Windows, macOS y Linux).

Dihedral es una aplicación para construir y explorar representaciones en Sistema Diédrico Ortogonal. El lienzo 2D muestra las proyecciones sobre el plano vertical y el horizontal; una vista 3D sincronizada muestra la posición real de los elementos y anima el plegado del plano horizontal para explicar cómo se forma el dibujo sobre el papel.

> **Estado:** MVP en planificación. Base técnica de Fase 0 lista (scaffold + CI); la funcionalidad de la aplicación todavía no está implementada.

## Objetivos

- Dibujar puntos, rectas y planos con precisión.
- Comprender la relación entre el espacio 3D y sus dos proyecciones.
- Trabajar sin conexión, sin cuentas y sin enviar datos a servidores.
- Mantener una base extensible para añadir después más métodos y temas de diédrico.
- Mantener una base preparada para otras plataformas en el futuro.

## Funcionalidades previstas (MVP)

- Lienzo diédrico con línea de tierra, cuadrantes, rejilla, zoom, paneo y snapping.
- Entidades de fundamentos: punto, recta, plano, segmento y guías 2D.
- Edición con inspector numérico, dependencias, capas, deshacer/rehacer y comprobaciones de pertenencia.
- Vista 3D sincronizada con animación de plegado del plano horizontal.
- Documentos locales `.dihedral`, autoguardado, recuperación y exportación SVG/PNG.
- Interfaz en español con temas **Papel técnico** y **Blueprint**.
- Base web y escritorio compartida, con interacción preparada para ratón, teclado y puntero.

## Stack

- **Interfaz:** React + TypeScript + Vite
- **2D:** SVG
- **3D:** Three.js + React Three Fiber
- **Estado:** Zustand + Immer
- **Validación:** Zod
- **UI:** Tailwind CSS + Radix UI
- **Escritorio:** Tauri 2
- **Tests:** Vitest + Playwright

## Requisitos

- Node.js 22 o superior (desarrollado con Node 24).
- npm.
- Rust y Cargo para compilar la versión de escritorio.
- En Windows: Build Tools de Visual Studio (MSVC) y WebView2.
- En macOS: Xcode Command Line Tools.
- En Linux: dependencias web del sistema requeridas por Tauri/WebKitGTK.
- Git.

## Puesta en marcha

Requisitos: Node.js 24 recomendado (`.nvmrc`; mínimo `>=22`) y npm.

```bash
npm install
npm run dev          # versión web (Vite)
npm run test         # tests unitarios (Vitest)
npm run lint         # ESLint + Prettier check
npm run typecheck    # TypeScript
npm run build        # typecheck + build web
npm run check        # lint + typecheck + test + build
```

### Tests end-to-end

`npm run test:e2e` compila la aplicación y ejecuta el smoke de Playwright contra `vite preview` (puerto 4173) en Chromium, Firefox y WebKit. Antes de la primera ejecución en local, instala los navegadores:

```bash
npx playwright install chromium firefox webkit
npm run test:e2e
```

En CI, el job `e2e` de `.github/workflows/ci.yml` instala los navegadores con `--with-deps` y sube `playwright-report/` como artefacto si falla. `npm run check` no incluye E2E para mantenerse rápido en local.

> La versión de escritorio (Tauri) llegará en una fase posterior.

## Contexto para agentes (Graphify)

Graphify es una herramienta opcional de desarrollo para que OpenCode y otros agentes consulten un grafo del código. No forma parte de la aplicación ni de CI.

Requisitos: `uv` instalado. Puesta en marcha:

```bash
uv tool install graphifyy
graphify install --platform opencode --project
graphify extract . --code-only
```

`graphify-out/` se genera en local y está ignorado por git. Tras cambios en el código, ejecutar `graphify update .`. Para consultar el grafo: `graphify query "<pregunta>"`, `graphify explain "<concepto>"` o `graphify path "<A>" "<B>"`. El modo `--code-only` analiza solo código en local, sin claves API ni llamadas a modelos.

## Privacidad

Dihedral es local-first:

- No requiere cuenta.
- No incluye telemetría.
- No envía documentos a ningún servidor.
- Los proyectos se guardan en IndexedDB y en archivos locales.

## Documentación

- [AGENTS.md](./AGENTS.md): instrucciones operativas para agentes y convenciones del proyecto.
- [docs/WORKFLOW.md](./docs/WORKFLOW.md): flujo de ramas, commits, PRs y releases.
- [docs/ROADMAP.md](./docs/ROADMAP.md): fases y alcance previsto.
- [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md): modelo geométrico y decisiones técnicas.
- [docs/DECISIONS.md](./docs/DECISIONS.md): registro de decisiones.

## Referencia temática

La referencia temática es [dibujotecni.com](https://dibujotecni.com/category/sistema-diedrico/). Este proyecto no reproduce sus textos ni imágenes: el contenido será original.

## Licencia

[MIT](./LICENSE) © 2026 Dihedral contributors.
