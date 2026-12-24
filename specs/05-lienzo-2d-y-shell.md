# SPEC 05 — Fase 4: lienzo 2D y shell

> **Status:** Implemented
> **Depends on:** SPEC 01, SPEC 02, SPEC 04
> **Date:** 2026-12-23
> **Objective:** Montar el shell responsive del editor con un lienzo SVG navegable que renderiza el documento de ejemplo de solo lectura, y verificar carga, render y navegación con smoke E2E en Chromium, Firefox y WebKit.

## Por qué existe esta especificación

Las fases 0 a 3 dejan el tooling, el dominio de puntos, el documento v2 y el grafo de dependencias, pero la aplicación todavía muestra solo un shell mínimo. F4 crea la primera superficie real de UI y fija decisiones que condicionan F5, F11 y F15: layout con paneles colapsables, estado de vista efímero con Zustand, render SVG en coordenadas de pantalla, tokens mínimos de Papel técnico y smoke E2E en tres motores dentro de CI. La especificación evita mezclar esta base visual con edición, selección o persistencia, que pertenecen a fases posteriores.

## Alcance

**Dentro:**

- Dependencias nuevas: `zustand` en `dependencies` y `@playwright/test` en `devDependencies`. Sin Immer, Three.js ni React Three Fiber.
- Shell en `src/app/App.tsx`: barra superior, raíl de herramientas a la izquierda, lienzo SVG central, columna derecha con inspector y panel 3D, y paneles colapsables.
- Layout responsive: en ventanas de 1024 px o más, barra superior, raíl de herramientas, lienzo y columna derecha; por debajo de 1024 px, inspector y Vista 3D se abren como drawers superpuestos desde la barra superior; por debajo de 640 px, el raíl de herramientas pasa a tira horizontal. Sin scroll horizontal de página a 360 px.
- Estado de UI con Zustand solo en memoria: zoom, paneo, tamaño del lienzo, visibilidad de paneles y drawer activo. Sin persistencia entre recargas.
- Documento de ejemplo de solo lectura en `src/features/editor/exampleDocument.ts` como `Document` v2 con siete puntos que cubren los cuatro cuadrantes, PH, PV, LT y un punto en el segundo bisector.
- Modelo de escena 2D puro en `src/features/editor/paperScene.ts`: proyecciones derivadas con `toPaper` de SPEC 02, etiquetas derivadas por orden de punto (`A`…`G`, `a`/`a′`) y bounds de contenido. Sin cambios en el esquema del documento.
- Transformaciones de viewport puras en `src/features/editor/viewport.ts`: papel ↔ pantalla, zoom con ancla, paneo, ajuste de vista y líneas de cuadrícula visibles.
- Lienzo SVG en `src/features/editor/PaperCanvas.tsx` con capas ordenadas de papel, cuadrícula, ejes de referencia, línea de tierra, proyecciones y etiquetas; sin edición ni selección.
- Interacción con Pointer Events: zoom con rueda y pinza anclado al puntero entre 10 % y 3200 %, paneo con botón central o `Espacio` + botón primario, y botón «Ajustar vista». Atajos mínimos: `0` ajusta la vista, `+`/`-` zoom alrededor del centro del lienzo.
- Render de estilos fijos por tipo de proyección mediante tokens del tema Papel técnico definidos en `src/styles/index.css` con `@theme` de Tailwind CSS v4.
- Raíl de herramientas con herramientas futuras deshabilitadas («Punto», «Recta», «Segmento», «Plano») e inspector con estado vacío; panel 3D con texto de marcador.
- Tokens visuales mínimos de Papel técnico en `src/styles/index.css`; sin tema Blueprint ni selector de tema.
- Tests unitarios de escena, viewport y store; test de componente del lienzo y actualización del smoke test de `App`.
- Playwright en `playwright.config.ts` con proyectos `chromium`, `firefox` y `webkit`, script `test:e2e` contra build de producción/preview y smoke E2E en `tests/e2e/smoke.spec.ts`.
- Job `e2e` separado en `.github/workflows/ci.yml` que instala los tres navegadores y ejecuta `npm run test:e2e`.
- Ajustes de tooling para E2E: `tsconfig.e2e.json` referenciado desde `tsconfig.json`, lint type-aware para `playwright.config.ts` y `tests/e2e/**/*.ts`, e ignores de `playwright-report/` y `test-results/` en ESLint y Prettier.
- Actualización de `AGENTS.md`, `README.md` y `docs/WORKFLOW.md` con los comandos E2E y el nuevo job de CI.
- Verificación final con `npm run check` y `npm run test:e2e` en verde.

**Fuera del alcance (para specs futuras):**

- Crear, mover o borrar puntos; selección simple/múltiple; hit-testing; arrastre de proyecciones; inspector numérico; snapping; undo/redo conectado a UI; atajos de edición (F5).
- Rectas, segmentos, planos, trazas, relaciones de pertenencia y su UI (F6-F9).
- Capas, estilos por entidad, etiquetas personalizadas editables, guías 2D y metadatos de documento (F10).
- Escena 3D real, Three.js, React Three Fiber, órbita, plegado del PH y rayos de proyección (F11).
- Persistencia en IndexedDB, archivos `.dihedral`, autoguardado, recuperación y recientes (F12).
- Exportación SVG/PNG y punto de entrada de exportación (F13).
- Tema Blueprint, cambio de tema, ayuda completa de atajos, proyecto de ejemplo definitivo y pulido de estados vacíos/errores (F15).
- Empaquetado Tauri 2 y escritorio (F14).
- QA final, rendimiento con escenas grandes y auditoría completa de accesibilidad (F16).
- Persistencia de zoom, paneo o paneles entre recargas; almacenamiento en `localStorage`; campos `view`, `label` o `style` en el documento.
- Paneo con arrastre primario sobre papel vacío (el gesto primario queda reservado para selección en F5).
- Cambios en `src/domain/`, en el esquema Zod v2 o en las dependencias de dominio.

## Modelo de datos

Esta especificación no modifica el modelo de dominio. `Document` v2 y `PointEntity` de SPEC 04 se consumen en modo lectura. Se añaden estructuras de vista, fixture y configuración de escena en la capa de UI.

```ts
// src/features/editor/exampleDocument.ts
import type { Document } from '../../domain/document';

export const EXAMPLE_DOCUMENT: Document = {
  schemaVersion: 2,
  points: [
    { id: 'point-a', x: 2, y: 3, z: 2 }, // 1.er cuadrante
    { id: 'point-b', x: -2, y: -2, z: 3 }, // 2.º cuadrante
    { id: 'point-c', x: -4, y: -1, z: -2 }, // 3.er cuadrante
    { id: 'point-d', x: 4, y: 2, z: -2 }, // 4.º cuadrante, 2.º bisector
    { id: 'point-e', x: 0, y: 0, z: 0 }, // línea de tierra
    { id: 'point-f', x: -1, y: 0, z: 2 }, // plano vertical
    { id: 'point-g', x: 3, y: 2, z: 0 }, // plano horizontal
  ],
  dependencies: [],
};
```

```ts
// src/features/editor/paperScene.ts
import type { Document, EntityId } from '../../domain/document';
import type { PaperPoint } from '../../domain/point';

export const PROJECTION_KINDS = {
  HORIZONTAL: 'horizontal',
  VERTICAL: 'vertical',
} as const;

export type ProjectionKind = (typeof PROJECTION_KINDS)[keyof typeof PROJECTION_KINDS];

export type SceneProjection = {
  key: string; // `${pointId}:${kind}`
  pointId: EntityId;
  kind: ProjectionKind;
  position: PaperPoint;
  label: string; // 'a' o 'a′'
};

export type SceneBounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

export type PaperScene = {
  projections: SceneProjection[];
};

export function pointLetter(index: number): string;
export function buildPaperScene(document: Document): PaperScene;
export function getSceneBounds(scene: PaperScene): SceneBounds | null;
```

Convenciones de escena y etiquetas:

- **Fixture:** `EXAMPLE_DOCUMENT` es válido según `parseDocument` y usa solo campos v2. No se exporta ni persiste.
- **Etiquetas derivadas:** `pointLetter(index)` usa numeración alfabética base 26 con mayúsculas (`0 -> A`, `25 -> Z`, `26 -> AA`, `702 -> AAA`). Acepta enteros no negativos.
- **Proyecciones:** la horizontal usa la letra minúscula (`a`) y la vertical usa la letra minúscula seguida de prima `′` (U+2032, `a′`). La etiqueta se deriva del índice del punto en `document.points`, nunca de `id`.
- **Orden:** `buildPaperScene` recorre los puntos en orden de documento y emite primero la horizontal y después la vertical de cada punto. `key` es `${pointId}:${kind}`.
- **Posiciones:** se derivan con `toPaper(point)`: la horizontal es `(x, y)` y la vertical es `(x, -z)` en coordenadas de papel.
- **Entidades no soportadas en F4:** solo existen puntos en el documento y solo se proyectan puntos; `dependencies` no afecta al render de F4.
- **Bounds:** `getSceneBounds` devuelve el rectángulo mínimo que contiene todas las proyecciones, o `null` si la escena no tiene proyecciones. Para el ejemplo, `x` va de `-4` a `4` y `y` de `-3` a `3`.

```ts
// src/features/editor/viewport.ts
import type { PaperPoint } from '../../domain/point';
import type { SceneBounds } from './paperScene';

export const BASE_PIXELS_PER_UNIT = 40;
export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 32;
export const FIT_PADDING_PX = 48;
export const ZOOM_STEP_FACTOR = 1.2;
export const WHEEL_ZOOM_SENSITIVITY = 0.0015;
export const MIN_MINOR_GRID_SPACING_PX = 8;

export type CanvasPoint = { x: number; y: number };
export type CanvasSize = { width: number; height: number };

export type ViewportTransform = {
  zoom: number; // 1 = 100 %, limitado a [0.1, 32]
  panX: number; // desplazamiento en px CSS del origen de papel respecto a la esquina superior izquierda del lienzo
  panY: number;
};

export type GridLine = {
  position: number; // px CSS en el lienzo
  major: boolean;
};

export type VisibleGrid = {
  vertical: GridLine[];
  horizontal: GridLine[];
};

export function worldToScreen(point: PaperPoint, viewport: ViewportTransform): CanvasPoint;
export function screenToWorld(point: CanvasPoint, viewport: ViewportTransform): PaperPoint;
export function clampZoom(zoom: number): number;
export function zoomAt(
  viewport: ViewportTransform,
  anchor: CanvasPoint,
  factor: number,
): ViewportTransform;
export function panBy(viewport: ViewportTransform, dx: number, dy: number): ViewportTransform;
export function fitBounds(
  bounds: SceneBounds,
  size: CanvasSize,
  paddingPx?: number,
): ViewportTransform;
export function getVisibleGridLines(
  viewport: ViewportTransform,
  size: CanvasSize,
): VisibleGrid;
```

Convenciones de viewport y cuadrícula:

- **Escala:** `scale = zoom * BASE_PIXELS_PER_UNIT` px por unidad de papel. `worldToScreen` devuelve `{ x: panX + point.x * scale, y: panY + point.y * scale }`. `screenToWorld` es su inversa.
- **Origen y ejes:** el origen de papel `(0, 0)` está en la línea de tierra. La LT es `y = 0` en papel y el eje de referencia perpendicular es `x = 0`. El eje `y` de papel crece hacia abajo, como en SVG.
- **Límite de zoom:** `clampZoom` limita a `[0.1, 32]` y devuelve `1` para valores no finitos.
- **Zoom con ancla:** `zoomAt` multiplica el zoom actual por `factor` y mantiene fijo el punto de papel bajo `anchor` (px CSS del lienzo). Un `factor` no finito o `<= 0` devuelve el viewport sin cambios.
- **Paneo:** `panBy` suma `dx` e `dy` a `panX` y `panY`; valores no finitos devuelven el viewport sin cambios.
- **Ajuste:** `fitBounds` centra los bounds en el área útil del lienzo (tamaño menos `paddingPx` por lado, por defecto `48`), con zoom limitado a `[0.1, 32]`. Un ancho o alto de bounds igual a `0` se trata como `1` unidad de papel. Si el tamaño del lienzo no es positivo, devuelve `{ zoom: 1, panX: 0, panY: 0 }`.
- **Factor de rueda:** el delta de rueda se normaliza a píxeles (`deltaMode` línea = 16, página = 400) y se convierte en factor con `Math.exp(-deltaY * WHEEL_ZOOM_SENSITIVITY)`. El ancla es la posición del puntero dentro del lienzo.
- **Pinza:** con dos punteros táctiles, el factor es la distancia actual dividida por la distancia anterior y el ancla es el punto medio actual; además se aplica el desplazamiento del punto medio como paneo.
- **Cuadrícula:** las líneas siguen unidades de papel enteras. Las menores están en múltiplos de `1` unidad y las mayores en múltiplos de `5`. Las menores se omiten si `scale < 8` px por unidad. Solo se generan líneas visibles dentro del lienzo, con posición en px CSS.
- **Teclado:** `+`/`=` y `-`/`_` aplican `ZOOM_STEP_FACTOR` o su recíproco alrededor del centro del lienzo. `0` aplica `fitBounds`. Los atajos se ignoran en objetivos editables o controles interactivos (`input`, `textarea`, `select`, `button`, `a` y `contenteditable`).

```ts
// src/features/editor/editorStore.ts
import { create } from 'zustand';
import type { StoreApi, UseBoundStore } from 'zustand';
import type { CanvasPoint, CanvasSize, ViewportTransform } from './viewport';
import type { SceneBounds } from './paperScene';

export type PanelId = 'inspector' | 'preview3d';

export type EditorStoreState = {
  viewport: ViewportTransform;
  canvasSize: CanvasSize;
  isNarrow: boolean;
  desktopPanels: Record<PanelId, boolean>;
  activeDrawer: PanelId | null;
  hasInitialFit: boolean;
  setCanvasSize(size: CanvasSize): void;
  setIsNarrow(narrow: boolean): void;
  togglePanel(panel: PanelId): void;
  closeDrawer(): void;
  pan(dx: number, dy: number): void;
  zoomAt(anchor: CanvasPoint, factor: number): void;
  zoomAtCenter(factor: number): void;
  fitView(bounds: SceneBounds): void;
  fitInitialView(bounds: SceneBounds): void;
};

export function createEditorStore(): UseBoundStore<StoreApi<EditorStoreState>>;
export const useEditorStore: UseBoundStore<StoreApi<EditorStoreState>>;
```

Convenciones del store:

- **Estado inicial:** `viewport = { zoom: 1, panX: 0, panY: 0 }`, `canvasSize = { width: 0, height: 0 }`, `isNarrow = false`, `desktopPanels = { inspector: true, preview3d: true }`, `activeDrawer = null` y `hasInitialFit = false`.
- **Sin persistencia:** no se usa middleware `persist` ni almacenamiento del navegador. Recargar reinicia el estado y vuelve al ajuste inicial.
- **`setCanvasSize`:** actualiza el tamaño medido sin reajustar la vista.
- **`setIsNarrow`:** actualiza el modo de layout. Al entrar en estrecho, `activeDrawer` pasa a `null` y se conservan `desktopPanels`. Al volver a ancho, `activeDrawer` pasa a `null` y se conservan `desktopPanels`.
- **`togglePanel`:** en ancho alterna `desktopPanels[panel]`. En estrecho abre `activeDrawer = panel` si estaba cerrado o era otro panel, y lo cierra si ya era el activo. Solo hay un drawer abierto a la vez.
- **`pan`, `zoomAt`, `zoomAtCenter`:** delegan en `viewport.ts`. `zoomAtCenter` usa `{ x: canvasSize.width / 2, y: canvasSize.height / 2 }` y no hace nada si el tamaño no es positivo.
- **`fitView`:** no hace nada si el tamaño del lienzo no es positivo. En otro caso aplica `fitBounds` y marca `hasInitialFit = true`.
- **`fitInitialView`:** solo actúa si `hasInitialFit` es `false` y el tamaño es positivo; aplica `fitBounds` y marca `hasInitialFit = true`. Redimensionar la ventana después del primer ajuste no reajusta la vista.
- **Testabilidad:** `createEditorStore()` devuelve una instancia aislada; `useEditorStore` es la instancia por defecto que consume React.

```css
/* src/styles/index.css — bloque @theme (fragmento) */
@theme {
  --color-paper-bg: #f6f1e7;
  --color-paper-grid: #ddd5c4;
  --color-paper-grid-major: #c4b9a3;
  --color-ink: #1f2933;
  --color-ink-muted: #5b6672;
  --color-ground-line: #1e3a5f;
  --color-reference-axis: #8a5a2b;
  --color-projection-horizontal: #c2410c;
  --color-projection-vertical: #1d4ed8;
  --color-surface: #fffdf7;
  --color-border: #c4b9a3;
  --color-focus: #1d4ed8;
}
```

Convenciones visuales y de DOM:

- **Tokens:** los componentes usan utilidades Tailwind derivadas de los tokens o `var(--color-*)` en atributos SVG. No hay colores hexadecimales sueltos en componentes.
- **Capas SVG:** el SVG contiene grupos en orden `data-layer="paper"`, `"grid"`, `"reference"`, `"ground-line"`, `"projections"` y `"labels"`.
- **Marcadores:** la proyección horizontal es un círculo relleno de radio 4 px con `--color-projection-horizontal`; la vertical es un rombo relleno con semidiagonal 5 px y `--color-projection-vertical`. Ambos mantienen tamaño constante en pantalla independiente del zoom.
- **Etiquetas:** texto de 12 px con `--color-ink`. La etiqueta horizontal se coloca abajo a la derecha del marcador y la vertical arriba a la derecha. Si ambas proyecciones coinciden, ambas etiquetas se dibujan en sus posiciones desplazadas.
- **PV/PH:** texto `PV` encima de la LT y `PH` debajo, cerca del borde izquierdo visible del lienzo, con `--color-ink-muted`. No se dibuja sombreado adicional de cuadrantes; los cuadrantes se comunican mediante las proyecciones.
- **Ejes de referencia:** línea vertical discontinua en `x = 0` con `--color-reference-axis`. La LT es una línea horizontal continua más gruesa en `y = 0` con `--color-ground-line`.
- **Atributos de prueba:** cada marcador y etiqueta lleva `data-point-id` y `data-projection` (`horizontal` o `vertical`). Las etiquetas llevan además `data-label`. El contenedor del lienzo lleva `data-testid="paper-canvas"` y `data-ready="true"` cuando el tamaño es positivo y `hasInitialFit` es verdadero. El nivel de zoom de la barra superior lleva `data-testid="zoom-readout"`.
- **Solo lectura:** el SVG no incluye manejo de clic para seleccionar ni editar entidades en F4.

```ts
// playwright.config.ts (contrato)
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
});
```

Convenciones de E2E:

- **Script:** `"test:e2e": "npm run build && playwright test"` en `package.json`. El test siempre corre contra el build de producción servido por `vite preview`.
- **Configuración TypeScript:** `tsconfig.e2e.json` con `lib: ["ES2023", "DOM"]`, `types: ["node"]` e include de `playwright.config.ts` y `tests/e2e/**/*.ts`; se referencia desde `tsconfig.json`.
- **Lint:** `playwright.config.ts` y `tests/e2e/**/*.ts` entran en la configuración type-aware de ESLint. `playwright-report/` y `test-results/` se ignoran en ESLint y Prettier; `.gitignore` ya los ignora.
- **CI:** job `e2e` independiente en `.github/workflows/ci.yml`, en `ubuntu-latest`, con checkout, Node desde `.nvmrc`, caché npm, `npm ci`, `npx playwright install --with-deps chromium firefox webkit` y `npm run test:e2e`. Sube `playwright-report/` como artefacto cuando el job falla. Los jobs `lint`, `typecheck`, `test` y `build` no cambian.

## Plan de implementación

1. **Dependencias y tokens base.** Añadir `zustand` a `dependencies` y `@playwright/test` a `devDependencies`, añadir el script `test:e2e` y definir los tokens de Papel técnico en `src/styles/index.css` con `@theme`. Mantener el shell actual hasta el paso 7. Verificación: `npm run check` termina con código 0.
2. **Documento de ejemplo y modelo de escena.** Crear `src/features/editor/exampleDocument.ts` con los siete puntos v2 y `src/features/editor/paperScene.ts` con `PROJECTION_KINDS`, `ProjectionKind`, `SceneProjection`, `SceneBounds`, `PaperScene`, `pointLetter`, `buildPaperScene` y `getSceneBounds`. Añadir `src/features/editor/paperScene.test.ts` con validación del fixture mediante `parseDocument`, orden y posiciones de las 14 proyecciones, etiquetas `a`/`a′` hasta `g`/`g′`, `pointLetter` en `0`, `25`, `26` y `702`, documento vacío y bounds del ejemplo `[-4, 4] × [-3, 3]`. Eliminar `src/features/editor/.gitkeep`. Verificación: `npm run test -- src/features/editor/paperScene.test.ts` y `npm run typecheck` pasan.
3. **Transformaciones de viewport.** Crear `src/features/editor/viewport.ts` con las constantes, tipos y funciones del modelo de datos. Añadir `src/features/editor/viewport.test.ts` con ida y vuelta papel ↔ pantalla, `zoomAt` con ancla fija y clamp en 10 % y 3200 %, `panBy`, límites no finitos, `fitBounds` centrado con padding de 48 px y zoom limitado, bounds degenerados, tamaño no positivo y `getVisibleGridLines` con líneas menores omitidas por debajo de 8 px por unidad y mayores cada 5 unidades. Verificación: `npm run test -- src/features/editor/viewport.test.ts` y `npm run typecheck` pasan.
4. **Store de UI con Zustand.** Crear `src/features/editor/editorStore.ts` con `PanelId`, `EditorStoreState`, `createEditorStore` y `useEditorStore`. Añadir `src/features/editor/editorStore.test.ts` cubriendo estado inicial, alternancia de paneles en ancho, apertura exclusiva de drawers en estrecho, conservación de `desktopPanels` al cambiar de modo, paneo, zoom alrededor del centro, `fitView` y `fitInitialView` una sola vez, y ausencia de cambios tras `setCanvasSize` cuando ya hubo ajuste inicial. Verificación: `npm run test -- src/features/editor/editorStore.test.ts` y `npm run typecheck` pasan.
5. **Render SVG de solo lectura.** Crear `src/features/editor/PaperCanvas.tsx` que reciba `scene: PaperScene`, mida el contenedor con `ResizeObserver`, actualice `canvasSize`, llame a `fitInitialView` en el primer tamaño positivo y dibuje el SVG en coordenadas de pantalla con las capas, estilos y atributos de prueba definidos. Añadir `src/features/editor/PaperCanvas.test.tsx` en jsdom con stubs de `ResizeObserver` y `matchMedia`, comprobando las seis capas, las 14 proyecciones con sus `data-point-id` y `data-projection`, las 14 etiquetas, la posición de la LT según `worldToScreen` y `data-ready` tras el primer ajuste. Verificación: `npm run test -- src/features/editor/PaperCanvas.test.tsx` y `npm run typecheck` pasan.
6. **Gestos y atajos del lienzo.** Añadir a `PaperCanvas.tsx` el listener no pasivo de rueda con `preventDefault`, el zoom anclado al puntero, el registro de punteros activos con captura, el paneo con botón central o `Espacio` + primario, la pinza de dos punteros táctiles y los atajos `0`, `+`/`=` y `-`/`_` ignorando objetivos editables o controles interactivos. Añadir `touch-action: none` y cursor de agarre durante paneo. Ampliar `PaperCanvas.test.tsx` con rueda, paneo con botón central, paneo con `Espacio` + primario, arrastre primario sin paneo, pinza, atajos y no interferencia en un `input` o `button`. Verificación: `npm run test -- src/features/editor/PaperCanvas.test.tsx` y `npm run typecheck` pasan.
7. **Shell de escritorio.** Crear `src/features/editor/ToolRail.tsx` con las herramientas deshabilitadas «Punto», «Recta», «Segmento» y «Plano» y `src/features/editor/InspectorPanel.tsx` con el estado vacío «Sin selección» y el texto «La selección y la edición de entidades llegarán en la Fase 5.». Crear `src/features/preview3d/Preview3DPanel.tsx` con el título «Vista 3D» y el texto «La vista 3D con plegado llegará en la Fase 11.»; eliminar `src/features/preview3d/.gitkeep`. Reescribir `src/app/App.tsx` para componer barra superior con «Dihedral», botón «Ajustar vista», lectura de zoom con `data-testid="zoom-readout"` y toggles «Inspector» y «Vista 3D»; raíl, `PaperCanvas` con `buildPaperScene(EXAMPLE_DOCUMENT)` y columna derecha con inspector y panel 3D abiertos por defecto en ancho. Actualizar `src/app/App.test.tsx` con stubs de `matchMedia` y `ResizeObserver` para verificar la estructura, los paneles por defecto, las herramientas deshabilitadas y los textos de marcador. Verificación: `npm run test -- src/app/App.test.tsx` y `npm run dev` muestran el shell con el documento de ejemplo.
8. **Layout estrecho y drawers.** Crear `src/app/useMediaQuery.ts` con `useMediaQuery(query)` basado en `window.matchMedia` y sincronizado con cambios, con guarda para entornos sin `matchMedia`. En `App.tsx`, usar `useMediaQuery('(max-width: 1023px)')` para actualizar `setIsNarrow`; en ancho los paneles se muestran como columnas laterales colapsables, y en estrecho se abren como drawers superpuestos con `Dialog` de `radix-ui`, título accesible, botón «Cerrar» y cierre con `Escape` o clic fuera; por debajo de 640 px el raíl pasa a tira horizontal. Añadir tests en `src/app/App.test.tsx` para modo ancho, modo estrecho con un solo drawer abierto, cierre y cambio de modo, y comprobar manualmente que a 360 × 640 no hay scroll horizontal y el lienzo sigue visible. Verificación: `npm run test -- src/app/App.test.tsx` y `npm run typecheck` pasan.
9. **Playwright y smoke E2E.** Instalar navegadores en local con `npx playwright install chromium firefox webkit`. Crear `playwright.config.ts`, `tsconfig.e2e.json` y `tests/e2e/smoke.spec.ts`; referenciar `tsconfig.e2e.json` en `tsconfig.json`, ampliar ESLint para type-check de `playwright.config.ts` y `tests/e2e/**/*.ts`, ignorar `playwright-report/` y `test-results/` en ESLint y `.prettierignore`, y eliminar `tests/e2e/.gitkeep`. El smoke cubre carga sin errores de consola ni `pageerror`, render de capas, 14 marcadores y etiquetas, PV/PH, zoom con rueda y lectura de zoom, paneo con botón central o `Espacio` + arrastre, ajuste con botón y con `0`, zoom con `+`/`-`, drawers en viewport 800 × 600 y ausencia de scroll horizontal a 360 × 640. Verificación: `npm run test:e2e` pasa en `chromium`, `firefox` y `webkit`, y `npm run check` sigue en verde.
10. **CI E2E.** Añadir el job `e2e` a `.github/workflows/ci.yml` con las etapas y el artefacto de informe definidos en el modelo de datos, sin modificar los cuatro jobs existentes. Verificación: el workflow es válido, `npm run check` y `npm run test:e2e` pasan en local.
11. **Documentación y cierre.** Actualizar `AGENTS.md` con `npm run test:e2e` y la necesidad de navegadores de Playwright; actualizar `README.md` con la puesta en marcha de E2E; actualizar `docs/WORKFLOW.md` indicando que F4 activa el smoke E2E, el job `e2e` y que su inclusión como check requerido en la protección de ramas de GitHub se configura tras el merge. Ejecutar `npm run format` si hace falta, `npm run check` y `npm run test:e2e`. Verificación: lint, typecheck, tests, build y E2E en los tres motores terminan en verde.

## Criterios de aceptación

- [x] `package.json` añade `zustand` como dependencia y `@playwright/test` como dependencia de desarrollo; no añade Immer, Three.js ni React Three Fiber; existe el script `test:e2e` con `npm run build && playwright test`.
- [x] `EXAMPLE_DOCUMENT` valida con `parseDocument`, es `schemaVersion: 2`, tiene los siete puntos `point-a`…`point-g` con las coordenadas indicadas y `dependencies: []`; no cambia el esquema ni el dominio.
- [x] `buildPaperScene(EXAMPLE_DOCUMENT)` devuelve 14 proyecciones en orden de punto y horizontal antes que vertical, con posiciones iguales a `toPaper(point)` y etiquetas `a`/`a′` … `g`/`g′`.
- [x] `pointLetter` devuelve `A`, `Z`, `AA` y `AAA` para `0`, `25`, `26` y `702`; las etiquetas nunca usan el `id` del punto.
- [x] `src/styles/index.css` define los tokens de Papel técnico listados y los componentes de UI y SVG los usan sin colores hexadecimales sueltos.
- [x] En ancho (≥ 1024 px) se muestran barra superior con «Dihedral», «Ajustar vista», zoom y toggles «Inspector» y «Vista 3D»; raíl con «Punto», «Recta», «Segmento» y «Plano» deshabilitados; lienzo central; inspector con estado vacío; panel 3D con texto de marcador; ambos paneles abiertos por defecto.
- [x] Los toggles de paneles en ancho colapsan y expanden inspector y Vista 3D de forma independiente.
- [x] En estrecho (< 1024 px) no se muestra la columna derecha inline; los toggles abren como máximo un drawer superpuesto con rol de diálogo y nombre accesible, que se cierra con «Cerrar», `Escape` o clic fuera; al abrir un drawer se cierra el otro.
- [x] A 360 × 640 no hay scroll horizontal de página, el lienzo es visible y usable, y el raíl de herramientas se muestra como tira horizontal.
- [x] El SVG contiene las capas `paper`, `grid`, `reference`, `ground-line`, `projections` y `labels` en ese orden, con `PV` encima de la LT, `PH` debajo, LT en `y = 0` de papel y eje de referencia en `x = 0`.
- [x] La cuadrícula dibuja líneas menores cada unidad de papel cuando la separación es al menos 8 px y mayores cada 5 unidades; no se generan líneas fuera del área visible.
- [x] El documento de ejemplo renderiza 14 marcadores y 14 etiquetas; los marcadores horizontales son círculos y los verticales son rombos, con tamaño constante independiente del zoom.
- [x] La rueda sobre el lienzo hace zoom anclado al puntero, evita el scroll de página, limita el zoom a 10 %–3200 % y actualiza la lectura de zoom de la barra superior.
- [x] La pinza de dos punteros táctiles hace zoom anclado al punto medio y aplica el desplazamiento del punto medio.
- [x] El botón central o `Espacio` + botón primario panean el lienzo con captura de puntero; el arrastre primario sin `Espacio` no panea ni modifica la vista.
- [x] «Ajustar vista» y la tecla `0` centran el contenido de ejemplo con padding de 48 px; el primer ajuste ocurre una sola vez al medirse el lienzo y redimensionar después no reinicia el zoom ni el paneo del usuario.
- [x] `+`/`=` y `-`/`_` hacen zoom alrededor del centro del lienzo con factor 1,2 o su recíproco; los atajos no actúan cuando el foco está en un `input`, `textarea`, `select`, `button`, `a` o elemento `contenteditable`.
- [x] El estado de zoom, paneo y paneles no se persiste: recargar vuelve al estado inicial y al ajuste de vista inicial.
- [x] `src/features/editor/paperScene.test.ts`, `viewport.test.ts`, `editorStore.test.ts`, `PaperCanvas.test.tsx` y `src/app/App.test.tsx` pasan con `npm run test` y cubren casos normales y límite descritos en el plan.
- [x] `playwright.config.ts` define los proyectos `chromium`, `firefox` y `webkit` contra `vite preview` en el puerto 4173; `tests/e2e/smoke.spec.ts` cubre carga sin errores de consola, render, navegación con rueda/paneo/ajuste/atajos y layout estrecho con drawers y sin scroll horizontal a 360 px.
- [x] `npm run test:e2e` pasa en Chromium, Firefox y WebKit en local.
- [x] `.github/workflows/ci.yml` añade el job `e2e` con instalación de los tres navegadores, ejecución de `npm run test:e2e` y subida del informe en fallo; los jobs `lint`, `typecheck`, `test` y `build` siguen intactos y en verde.
- [x] Existe `tsconfig.e2e.json` referenciado desde `tsconfig.json`; ESLint y Prettier ignoran `playwright-report/` y `test-results/` y no fallan tras ejecutar E2E.
- [x] `AGENTS.md`, `README.md` y `docs/WORKFLOW.md` reflejan `npm run test:e2e`, los navegadores necesarios y el job `e2e`; `docs/WORKFLOW.md` indica que configurar `e2e` como check requerido en GitHub queda fuera del repositorio.
- [x] `npm run check` termina con código 0 y no hay cambios en `src/domain/` ni en el esquema del documento.
- [x] Se eliminan `src/features/editor/.gitkeep`, `src/features/preview3d/.gitkeep` y `tests/e2e/.gitkeep`.

## Decisiones tomadas y descartadas

- **Sí: Zustand solo para estado de vista y UI.** El documento sigue siendo un valor de dominio de solo lectura y el estado de zoom, paneo y paneles es efímero; F5 podrá añadir selección y edición sin rehacer la base.
- **No: instalar Immer en F4.** No hay actualizaciones estructurales de documento desde la UI todavía; añadirlo ahora sería una dependencia sin uso.
- **No: estado solo con `useState`.** El estado de viewport y paneles lo comparten barra superior, lienzo y drawers; un store evita prop drilling y facilita tests aislados.
- **Sí: panel 3D como marcador colapsable.** Reserva el espacio y el lenguaje visual del layout sin introducir Three.js ni React Three Fiber antes de F11.
- **No: escena 3D vacía con Three.js en F4.** Añade peso y dependencias que el roadmap asigna a F11.
- **Sí: etiquetas derivadas por orden de punto y estilos fijos por proyección.** Permite renderizar el ejemplo completo sin tocar el esquema v2; las etiquetas personalizadas y estilos por entidad pertenecen a F10.
- **No: añadir `label` o `style` al documento en F4.** Mezclaría el alcance de F10 en el esquema y obligaría a migrar otra vez.
- **No: usar los `id` como etiquetas visibles.** Los identificadores son técnicos y no se corresponden con la notación diédrica `a`/`a′`.
- **Sí: fixture de siete puntos en `exampleDocument.ts`.** Cubre cuadrantes, PH, PV, LT y proyecciones coincidentes en el segundo bisector, lo que da casos útiles para render y E2E.
- **Sí: raíl con herramientas deshabilitadas e inspector vacío.** Comunica la estructura del editor y el alcance futuro sin simular selección ni edición inexistentes.
- **No: lista de entidades de solo lectura en el inspector.** Puede confundirse con selección real y F5 definirá el inspector con datos editables.
- **Sí: estado en memoria sin persistencia.** Zoom, paneo y paneles se reinician al recargar; la persistencia de vista y preferencias corresponde a F12/F15.
- **No: `localStorage` o campo `view` en el documento.** Evita acoplar la UI a almacenamiento antes de la capa de plataforma y no altera el formato v2.
- **Sí: render SVG en coordenadas de pantalla calculadas con `worldToScreen`.** Mantiene trazos y etiquetas nítidos con tamaño constante, simplifica los tests y evita escalar grupos SVG completos.
- **No: un grupo SVG con `transform` de traslación y escala.** Escala grosores y textos de forma desigual y complica el control de cuadrícula y etiquetas.
- **Sí: rueda y pinza para zoom; botón central o `Espacio` + primario para paneo.** Cubre ratón, trackpad y táctil con Pointer Events y deja libre el gesto primario para la selección de F5.
- **No: paneo con arrastre primario sobre papel vacío.** Chocaría con marcos de selección o futuras herramientas de arrastre.
- **Sí: zoom limitado a 10 %–3200 %, escala base 40 px por unidad y factores 1,2 y sensibilidad 0,0015.** Da un rango práctico para el ejemplo y valores deterministas testeables.
- **Sí: ajuste inicial una sola vez y padding de 48 px.** La ventana puede redimensionarse sin perder el encuadre elegido; el usuario recupera el ajuste con el botón o `0`.
- **Sí: cuadrícula ligada al papel con menores cada unidad y mayores cada 5, ocultando menores por debajo de 8 px.** Mantiene la lectura de escala y evita saturar el SVG al alejar el zoom.
- **Sí: PV y PH como etiquetas de semiplano y sin sombreado de cuatro cuadrantes.** La línea de tierra separa PV y PH; los cuadrantes se muestran mediante las proyecciones de los puntos.
- **Sí: tokens de Papel técnico en `@theme` de Tailwind v4.** Mantiene la configuración CSS-first sin `tailwind.config.js` y deja la puerta abierta al tema Blueprint en F15.
- **No: tema Blueprint, selector de tema o ayuda visual de atajos.** Pertenecen a F15.
- **Sí: Radix `Dialog` para drawers estrechos, usando el paquete `radix-ui` ya instalado.** Aporta rol de diálogo, foco y cierre con `Escape` sin dependencias nuevas.
- **No: instalar paquetes `@radix-ui/react-*` individuales.** Se mantiene la decisión de SPEC 01.
- **Sí: Playwright con `test:e2e` separado de `npm run check` y job `e2e` propio en CI.** `npm run check` sigue siendo rápido en local; CI verifica los tres motores en paralelo con los demás checks.
- **No: ejecutar Playwright dentro del job `test` o de `npm run check`.** Alarga el ciclo local y mezcla tests unitarios con navegadores.
- **Sí: `test:e2e` construye y prueba contra `vite preview`.** Verifica el artefacto de producción y evita diferencias con el servidor de desarrollo.
- **No: probar E2E solo contra `vite dev`.** No refleja el build que se publica.
- **Sí: `tsconfig.e2e.json` independiente.** Evita mezclar tipos DOM de Playwright con `tsconfig.app` o `tsconfig.node` y mantiene `tsc -b` estricto.
- **Sí: actualizar `AGENTS.md`, `README.md` y `docs/WORKFLOW.md`.** Cambian los comandos disponibles y la CI; la documentación operativa debe reflejarlo.
- **No: modificar `docs/ARCHITECTURE.md`.** Las capas de render y el modelo de coordenadas ya descritos siguen siendo válidos.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| jsdom no implementa `ResizeObserver` ni `matchMedia` y los tests de componentes fallan al montar. | Añadir stubs controlados en los tests que montan `PaperCanvas` o `App`; `useMediaQuery` incluye guarda para entornos sin `matchMedia`. |
| El listener de rueda de React puede ser pasivo y no permitir `preventDefault`. | Registrar la rueda con `addEventListener('wheel', handler, { passive: false })` desde un efecto y limpiarlo al desmontar. |
| WebKit y Firefox difieren en captura de punteros, gestos táctiles o eventos de rueda. | Usar Pointer Events con captura y `touch-action: none`, evitar gestos de navegador y cubrir rueda, arrastre y layout con smoke E2E en los tres motores. |
| El arrastre con botón central abre el autoscroll del navegador o el menú contextual. | Prevenir el comportamiento por defecto en `pointerdown`/`auxclick` cuando corresponde y usar captura de puntero. |
| Los atajos de teclado interfieren con botones o futuros campos del inspector. | Ignorar objetivos editables e interactivos y probar explícitamente `input` y `button`; `Espacio` no se captura cuando el foco está en un control. |
| El zoom muy alejado genera cientos de líneas SVG y degrada la fluidez. | Calcular solo líneas visibles y omitir líneas menores cuando la separación es menor de 8 px; el ejemplo tiene 7 puntos. |
| El primer ajuste se repite en cada `ResizeObserver` y pisa el encuadre del usuario. | Guardar `hasInitialFit` en el store y usar `fitInitialView` solo antes del primer ajuste; `setCanvasSize` no reajusta. |
| Los tests E2E son frágiles por tiempos de arranque o animaciones. | Esperar `data-ready="true"`, usar el fixture determinista y atributos de prueba estables, con `webServer` y timeout de 120 s; reintentar una vez en CI. |
| Instalar tres navegadores en CI alarga o rompe el job. | Aislar el coste en un job `e2e` separado con caché de npm y subir el informe HTML en fallo; los checks existentes no se bloquean por el tiempo de E2E. |
| `prettier --check .` o ESLint fallan por artefactos de Playwright. | Ignorar `playwright-report/` y `test-results/` en `.prettierignore` y en `globalIgnores` de ESLint; `.gitignore` ya los excluye. |
| Los drawers estrechos atrapan el foco o no se cierran con teclado. | Usar `Dialog` de Radix con título accesible, botón de cierre y cierre con `Escape`; cubrirlo en test de componente y E2E. |
| El job `e2e` no queda exigido en la protección de ramas de GitHub. | Documentar en `docs/WORKFLOW.md` que debe añadirse como check requerido tras el merge; la configuración de GitHub queda fuera del repositorio. |

## Qué **no** entra en esta especificación

- Edición o selección de puntos, hit-testing, arrastre de proyecciones, inspector numérico, snapping, undo/redo en UI y atajos de edición (F5).
- Rectas, segmentos, planos, trazas y relaciones de pertenencia (F6-F9).
- Capas, estilos por entidad, etiquetas editables, guías 2D y metadatos (F10).
- Escena 3D real, Three.js/R3F, plegado y rayos de proyección (F11).
- Persistencia en IndexedDB, archivos `.dihedral`, autoguardado, recuperación y recientes (F12).
- Exportación SVG/PNG (F13).
- Tema Blueprint, selector de tema, ayuda de atajos y pulido de UX (F15).
- Tauri 2 y escritorio (F14).
- QA final, optimización para escenas grandes y accesibilidad completa (F16).
- Persistencia entre recargas, paneo con arrastre primario y cambios en el esquema del documento.

Cada uno de esos puntos, si aplica, va en su propia spec o fase.
