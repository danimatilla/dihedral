# SPEC 06 — Fase 5: edición de puntos y snapping

> **Status:** Implemented
> **Depends on:** SPEC 01, SPEC 02, SPEC 03, SPEC 04, SPEC 05
> **Date:** 2026-12-24
> **Objective:** Convertir el documento de ejemplo en un documento editable con creación, selección, arrastre de proyecciones, inspector numérico, borrado seguro, historial reversible y snapping coherente con el modelo 3D.

## Por qué existe esta especificación

F4 entrega un lienzo SVG navegable sobre un documento de solo lectura y deja reservado el gesto primario para la selección. F5 cierra la decisión pendiente de SPEC 02 y del roadmap sobre cómo inicializar la coordenada no determinada al crear un punto en papel, conecta los comandos puros de SPEC 03 y el grafo de SPEC 04 con la UI y completa el primer flujo vertical usable del MVP: crear, seleccionar, mover, borrar y deshacer puntos con precisión. La spec fija también la semántica del snapping y del estado de edición para que F6-F9 puedan reutilizar hit-testing, selección, preview e historial sin rehacer la base.

## Alcance

**Dentro:**

- Store de documento en memoria `src/features/editor/documentStore.ts` con Zustand: `document` inicializado con `EXAMPLE_DOCUMENT`, `history` creada con `createHistory()`, `selectedIds`, `activeTool`, `snapEnabled`, `dragPreview` y `errorMessage`. Sin persistencia entre recargas.
- Herramientas en `src/features/editor/ToolRail.tsx`: «Seleccionar» activa por defecto y «Punto» habilitada; «Recta», «Segmento» y «Plano» siguen deshabilitadas. Punto permanece activa tras crear y `Escape` vuelve a Seleccionar.
- Creación de punto desde un clic en papel con la regla del semiplano pulsado: encima de la LT se crea en PV (`y = 0`, `z` desde la proyección vertical del cursor); debajo de la LT se crea en PH (`z = 0`, `y` desde la proyección horizontal del cursor); sobre la LT se crea en LT (`y = 0`, `z = 0`). En los tres casos la otra proyección arranca sobre la LT con el mismo `x`.
- Si un clic con la herramienta Punto cae sobre una proyección existente, selecciona o desapila ese punto en lugar de crear un duplicado accidental.
- Hit-testing en coordenadas de mundo a partir de `screenToWorld`, con radio de 10 px convertido a unidades de papel según el zoom y orden de candidatos por distancia y orden de documento.
- Selección simple con clic, selección múltiple con Shift/Ctrl/Meta-clic alternando pertenencia, y marco rectangular con arrastre primario sobre papel vacío en la herramienta Seleccionar.
- Desapilado de marcadores coincidentes: insignia con el número de puntos apilados y selector accesible con las etiquetas derivadas para elegir el punto cuando no hay uno ya seleccionado entre los empatados.
- Arrastre de proyecciones con Pointer Events tras un umbral de 3 px: la horizontal actualiza `x` e `y` conservando `z`, la vertical actualiza `x` y `z` conservando `y`, y la otra proyección sigue el `x` compartido mediante `withHorizontalProjection` y `withVerticalProjection` de SPEC 02.
- Arrastre de selección múltiple: mueve todos los puntos seleccionados con el mismo desplazamiento en papel, calculando el snapping sobre la proyección agarrada y aplicando un único `batch` de `move-point` al soltar.
- Snapping activo por defecto con interruptor «Imán» en la barra superior y supresión temporal mientras se mantiene `Alt` durante la creación o el arrastre.
- Prioridad de snapping Proyecciones > LT > rejilla: ajuste a la proyección existente del mismo tipo, alineación de `x` con cualquier proyección existente, ajuste a la LT y redondeo a la rejilla entera, con radio de 10 px y excluyendo siempre los puntos que se arrastran.
- Guías visuales de snapping y preview de arrastre en el SVG, sin ejecutar comandos de dominio hasta soltar el puntero; `Escape` o `pointercancel` cancela el gesto sin tocar documento ni historial.
- Inspector numérico en `src/features/editor/InspectorPanel.tsx`: campos editables `X`, `Y` y `Z` solo con selección simple, commit con `Enter` o `blur`, validación de números finitos, un paso de historial por edición y visualización en vivo del preview durante el arrastre.
- Inspector con selección múltiple: recuento de puntos seleccionados y botón «Borrar selección», sin edición numérica conjunta.
- Borrado con `Delete`/`Backspace` y botón «Borrar selección» mediante `delete-entity` con política `reject`: un `batch` por borrado múltiple, un paso de historial y aviso en español sin cascada si el dominio devuelve `HAS_DEPENDENTS`.
- Botones «Deshacer» y «Rehacer» en la barra superior, deshabilitados según `history.past` y `history.future`, y atajos `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z` y `Ctrl+Y`; la selección se depura contra el documento resultante tras deshacer o rehacer.
- Capas y tokens nuevos para selección, marco, stack y guías de snap, conservando el orden relativo de las seis capas de SPEC 05.
- Atributos de prueba estables para herramientas, toggle de imán, historial, inspector, selección, marco, apilados y guías de snap.
- Tests unitarios de snapping, hit-testing, store de documento, componentes y actualización de `App.test.tsx`; E2E en `tests/e2e/points.spec.ts` para Chromium, Firefox y WebKit.
- Verificación final con `npm run check` y `npm run test:e2e` en verde.

**Fuera del alcance (para specs futuras):**

- Persistencia en IndexedDB, archivos `.dihedral`, autoguardado, recuperación y recientes (F12).
- Rectas, segmentos, planos, trazas, pertenencias y propagación geométrica real de dependientes (F6-F9).
- Capas, estilos por entidad, etiquetas personalizadas editables, guías 2D y metadatos de documento (F10).
- Vista 3D real, Three.js, React Three Fiber, órbita y plegado del PH (F11).
- Exportación SVG/PNG (F13), empaquetado Tauri 2 (F14), temas y ayuda completa de atajos (F15), QA final y rendimiento con escenas grandes (F16).
- Fusionar puntos al soltar, borrado en cascada, confirmación modal de borrado, edición numérica conjunta de selección múltiple y marcos de selección con lasso libre.
- Cambios en `src/domain/`, en el esquema Zod v2 o en las dependencias de `package.json`.

## Modelo de datos

`Document` v2, `History`, `Command`, `PointEntity` y `DEFAULT_HISTORY_LIMIT = 100` se consumen desde SPEC 03 y SPEC 04 sin modificarlos. Los identificadores se generan en la capa de UI, nunca en `src/domain/`.

```ts
// src/features/editor/documentStore.ts
import type { Document, EntityId, History } from '../../domain/document';
import type { ProjectionKind } from './paperScene';
import type { Point3 } from '../../domain/point';

export const EDITOR_TOOLS = {
  SELECT: 'select',
  POINT: 'point',
} as const;

export type EditorTool = (typeof EDITOR_TOOLS)[keyof typeof EDITOR_TOOLS];

export type DragPreview = {
  pointIds: EntityId[];
  kind: ProjectionKind;
  origin: Point3;
  to: Point3;
};

export type EditorDocumentState = {
  document: Document;
  history: History;
  selectedIds: EntityId[];
  activeTool: EditorTool;
  snapEnabled: boolean;
  dragPreview: DragPreview | null;
  errorMessage: string | null;
  setTool(tool: EditorTool): void;
  toggleSnap(): void;
  setSelection(pointIds: EntityId[]): void;
  toggleSelection(pointId: EntityId): void;
  clearSelection(): void;
  createPoint(point: Point3): void;
  setDragPreview(preview: DragPreview | null): void;
  commitDrag(): void;
  updatePointCoordinates(pointId: EntityId, to: Point3): void;
  deleteSelected(): void;
  undo(): void;
  redo(): void;
  clearError(): void;
};

export function applyDragPreview(document: Document, preview: DragPreview | null): Document;
export function createDocumentStore(options?: {
  initialDocument?: Document;
  createId?: () => EntityId;
}): UseBoundStore<StoreApi<EditorDocumentState>>;
export const useDocumentStore: UseBoundStore<StoreApi<EditorDocumentState>>;
```

Convenciones del store de documento:

- **Inicialización:** `initialDocument` por defecto es `EXAMPLE_DOCUMENT`; `history` se crea con `createHistory()`, `selectedIds = []`, `activeTool = 'select'`, `snapEnabled = true`, `dragPreview = null` y `errorMessage = null`. Recargar restaura exactamente ese estado.
- **IDs:** `createId` por defecto usa `crypto.randomUUID()`; los tests pueden inyectar una fábrica determinista. `createPoint` rechaza un ID duplicado devolviendo el error de dominio como `errorMessage`.
- **Ejecución:** toda mutación usa `executeCommand`, `undo` o `redo` de `src/domain/document.ts`. Un resultado `ok: false` no modifica documento ni historial y escribe `errorMessage` en español. Un `NO_OP_COMMAND` se ignora sin error ni paso de historial.
- **Creación:** `create-point` con IDs explícitos y sin política de colisión; deja el punto nuevo como única selección y conserva `activeTool`.
- **Preview:** `setDragPreview` no toca documento ni historial. `applyDragPreview` deriva un documento temporal con las posiciones resultantes del `batch` visual sin validar colisiones; la escena y el inspector lo consumen mientras el gesto está activo. `commitDrag` ejecuta un único `move-point` si hay un solo punto, o un `batch` plano de `move-point` con `collision: 'keep-both'` si hay varios, y limpia `dragPreview`.
- **Edición numérica:** `updatePointCoordinates` ejecuta un único `move-point` con `collision: 'keep-both'` y conserva la selección.
- **Borrado:** `deleteSelected` construye un `batch` de `delete-entity` sin `onDependents` (`reject`) para todos los seleccionados, en orden de documento. Un fallo aborta todo el lote, muestra `errorMessage` y conserva la selección; un éxito limpia `selectedIds`.
- **Historial:** `undo` y `redo` aplican el resultado de dominio y filtran `selectedIds` para conservar solo IDs presentes en el documento resultante. No hay re-selección automática de entidades recreadas.
- **Selección:** `setSelection` y `toggleSelection` deduplican IDs y los ordenan según el orden de `document.points`.

```ts
// src/features/editor/snapping.ts
import type { EntityId } from '../../domain/document';
import type { PaperPoint } from '../../domain/point';
import type { ProjectionKind, SceneProjection } from './paperScene';
import type { ViewportTransform } from './viewport';

export const SNAP_RADIUS_PX = 10;

export type SnapGuide =
  | { kind: 'projection'; position: PaperPoint }
  | { kind: 'x-alignment'; x: number }
  | { kind: 'ground-line'; y: 0 };

export type SnapResult = {
  position: PaperPoint;
  guides: SnapGuide[];
};

export function snapPaperPoint(
  cursor: PaperPoint,
  viewport: ViewportTransform,
  projections: readonly SceneProjection[],
  kind: ProjectionKind,
  options: {
    enabled: boolean;
    excludePointIds?: readonly EntityId[];
  },
): SnapResult;
```

Convenciones de snapping:

- **Espacio de medida:** `SNAP_RADIUS_PX` se compara en píxeles de pantalla; la equivalencia en papel es `SNAP_RADIUS_PX / (zoom * BASE_PIXELS_PER_UNIT)`. Las comparaciones usan `<=` sobre distancias euclídeas o diferencias absolutas por eje, según el caso.
- **Prioridad 1, proyección del mismo tipo:** entre las proyecciones no excluidas con `projection.kind === kind`, se elige la más cercana dentro del radio y se fijan ambas coordenadas de papel a `projection.position`. Emite una guía `projection`.
- **Prioridad 2, alineación de `x`:** si no hubo ajuste de proyección completa, se busca la `x` más cercana entre todas las proyecciones no excluidas dentro del radio horizontal y se fija solo `x`. Emite una guía `x-alignment`.
- **Prioridad 3, línea de tierra:** si no hubo ajuste de proyección completa y `|paper.y|` está dentro del radio, se fija `paper.y = 0` (equivalente a `y = 0` en H o `z = 0` en V). Emite una guía `ground-line`.
- **Prioridad 4, rejilla entera:** cada coordenada que siga libre se redondea al entero más cercano solo si la distancia a esa línea de rejilla es `<= SNAP_RADIUS_PX`. No emite guía adicional.
- **Combinación:** la alineación de `x`, la LT y la rejilla pueden combinarse en ejes distintos; la proyección completa prevalece sobre todas. Los desempates de distancia se resuelven por orden de `projections`.
- **Supresión:** `enabled: false` devuelve `cursor` sin guías. `Alt` durante el gesto pasa `enabled: false`.

```ts
// src/features/editor/hitTesting.ts
import type { EntityId } from '../../domain/document';
import type { ProjectionKind, SceneProjection } from './paperScene';
import type { CanvasPoint, ViewportTransform } from './viewport';

export const HIT_TEST_RADIUS_PX = 10;
export const DRAG_THRESHOLD_PX = 3;
export const MARQUEE_MIN_SIZE_PX = 4;

export type HitCandidate = {
  pointId: EntityId;
  kind: ProjectionKind;
  distancePx: number;
};

export function hitTestProjections(
  point: CanvasPoint,
  viewport: ViewportTransform,
  projections: readonly SceneProjection[],
): HitCandidate[];

export function getMarqueeSelection(
  start: CanvasPoint,
  end: CanvasPoint,
  viewport: ViewportTransform,
  scene: PaperScene,
): EntityId[];
```

Convenciones de hit-testing y marco:

- **Distancia:** `hitTestProjections` convierte cada `projection.position` con `worldToScreen` y calcula la distancia en px CSS al puntero; devuelve los candidatos con `distancePx <= HIT_TEST_RADIUS_PX` ordenados por `distancePx` ascendente y, en empate, por el orden en que aparecen en `projections`.
- **Desapilado:** la selección final agrupa candidatos por `pointId`. Si todos los candidatos de distancia mínima pertenecen a un único punto, ese punto es el elegido. Si hay varios `pointId` empatados en la distancia mínima y exactamente uno está en `selectedIds`, se elige ese. En cualquier otro empate se abre `stack-selector` con las etiquetas de los puntos empatados en orden de documento.
- **Marco:** `getMarqueeSelection` convierte las esquinas a coordenadas de papel, normaliza el rectángulo y selecciona todo punto con al menos una de sus dos proyecciones dentro, bordes incluidos. Devuelve IDs en orden de documento. Un rectángulo con ancho o alto menor que `MARQUEE_MIN_SIZE_PX` devuelve `[]`.

```ts
// src/features/editor/pointCreation.ts
import type { Point3 } from '../../domain/point';
import type { CanvasPoint, ViewportTransform } from './viewport';
import type { SceneProjection } from './paperScene';

export function pointFromPaperClick(
  canvasPoint: CanvasPoint,
  viewport: ViewportTransform,
  projections: readonly SceneProjection[],
  options: { snapEnabled: boolean },
): Point3;
```

Convenciones de creación:

- **Semiplano inicial:** con `raw = screenToWorld(canvasPoint, viewport)`, si el snapping está habilitado y `|raw.y|` está dentro del radio de snap se trata como clic sobre la LT. En otro caso, `raw.y < 0` elige proyección `vertical` (PV) y `raw.y > 0` elige `horizontal` (PH).
- **Conversión tras snap:** se llama a `snapPaperPoint` con la proyección elegida y `excludePointIds: []`. Si el resultado tiene `position.y === 0`, el punto creado es `(position.x, 0, 0)`. Para `vertical` es `(position.x, 0, -position.y)`. Para `horizontal` es `(position.x, position.y, 0)`.
- **Coincidencia:** la otra proyección se deriva siempre con `toPaper` del modelo 3D, por lo que arranca en `(x, 0)` sobre la LT y se mantiene alineada en `x`.

```css
/* src/styles/index.css — adiciones a @theme */
--color-selection: #1d4ed8;
--color-selection-fill: #dbeafe;
--color-snap-guide: #0f766e;
```

Convenciones visuales y de DOM:

- **Capas SVG:** orden completo `paper`, `grid`, `reference`, `ground-line`, `snap-guides`, `projections`, `labels`, `selection`, `marquee`, `stack-badges`. Se conserva el orden relativo de las seis capas de SPEC 05.
- **Selección:** halo con `--color-selection` y relleno `--color-selection-fill` alrededor de ambas proyecciones de cada punto seleccionado, con tamaño constante en pantalla; los marcadores y etiquetas de los puntos seleccionados llevan `data-selected="true"`.
- **Guías de snap:** círculo en `--color-snap-guide` para `projection` y línea discontinua para `x-alignment` y `ground-line`; el contenedor del lienzo expone `data-snap-active="true"` mientras haya guías visibles.
- **Marco y apilados:** rectángulo discontinuo con `--color-selection` para `marquee`; insignia circular con `--color-selection` y texto en `--color-surface` para `stack-badges`, situada a la derecha del marcador coincidente.
- **Selector de apilados:** `Popover` de `radix-ui` con `data-testid="stack-selector"`, título accesible «Elegir punto» y un botón por etiqueta derivada (`a`, `a′`, …) en orden de documento.
- **Atributos de prueba:** `data-testid="select-tool"`, `"point-tool"`, `"snap-toggle"`, `"undo-button"`, `"redo-button"`, `"delete-selection"`, `"inspector-x"`, `"inspector-y"`, `"inspector-z"`, `"marquee"`, `"stack-selector"` y `"editor-error"`. El toggle expone `data-snap-enabled="true|false"`; el botón activo de herramienta expone `aria-pressed="true"`. Se conservan `data-point-id`, `data-projection` y `data-label` de SPEC 05.
- **Idioma:** herramientas, botones, mensajes de error y estados vacíos del inspector en español, siguiendo la convención del repositorio.

## Plan de implementación

1. **Store de documento e historial.** Crear `src/features/editor/documentStore.ts` con `EDITOR_TOOLS`, `EditorTool`, `DragPreview`, `EditorDocumentState`, `applyDragPreview`, `createDocumentStore` y `useDocumentStore`, usando `EXAMPLE_DOCUMENT`, `createHistory`, `executeCommand`, `undo` y `redo`. Conectar `App.tsx` al documento del store manteniendo el render actual y añadir `src/features/editor/documentStore.test.ts` para inicialización, ID inyectable, creación con `create-point`, edición con `move-point`, borrado con `delete-entity` y `batch`, `HAS_DEPENDENTS`, undo/redo y depuración de selección. Verificación: `npm run test -- src/features/editor/documentStore.test.ts` y `npm run typecheck` pasan.
2. **Snapping puro.** Crear `src/features/editor/snapping.ts` con `SNAP_RADIUS_PX`, `SnapGuide`, `SnapResult` y `snapPaperPoint`. Añadir `src/features/editor/snapping.test.ts` con prioridad de proyección del mismo tipo, alineación de `x`, LT, rejilla entera, combinación de ejes, radio exacto, exclusión del punto arrastrado, `enabled: false` y desempate determinista. Verificación: `npm run test -- src/features/editor/snapping.test.ts` y `npm run typecheck` pasan.
3. **Hit-testing y selección.** Crear `src/features/editor/hitTesting.ts` con `HIT_TEST_RADIUS_PX`, `DRAG_THRESHOLD_PX`, `MARQUEE_MIN_SIZE_PX`, `HitCandidate`, `hitTestProjections` y `getMarqueeSelection`. Añadir `src/features/editor/hitTesting.test.ts` con tolerancia dependiente del zoom, orden por distancia, desempate por orden de documento, empates apilados y marco con proyecciones dentro/fuera. Activar «Seleccionar» y «Punto» en `ToolRail.tsx` sin acciones aún. Verificación: `npm run test -- src/features/editor/hitTesting.test.ts` y `npm run typecheck` pasan.
4. **Creación de puntos.** Crear `src/features/editor/pointCreation.ts` con `pointFromPaperClick` y `src/features/editor/pointCreation.test.ts` cubriendo PV, PH, LT, snap a proyección/x/LT/rejilla y desactivación por `Alt`. En `PaperCanvas.tsx`, gestionar `pointerdown`/`pointerup` primarios con la herramienta Punto: si hay hit-testing previo, seleccionar o abrir desapilado; si no, crear el punto al soltar sin superar `DRAG_THRESHOLD_PX`. Verificación: `npm run test -- src/features/editor/pointCreation.test.ts` y `PaperCanvas.test.tsx` pasan.
5. **Arrastre de proyecciones.** Ampliar `PaperCanvas.tsx` con estado de arrastre tras `DRAG_THRESHOLD_PX`, `snapPaperPoint` sobre la proyección agarrada, `setDragPreview` con `applyDragPreview` en el render y `commitDrag` al soltar. Aplicar `withHorizontalProjection`/`withVerticalProjection` para un punto y desplazamiento común en papel para selección múltiple; cancelar con `Escape` o `pointercancel`. Mantener paneo con botón central/`Espacio` y pinza de F4 con prioridad sobre arrastre y marco. Ampliar `PaperCanvas.test.tsx` con arrastre H, arrastre V, arrastre múltiple, snapping, Alt y cancelación. Verificación: `npm run test -- src/features/editor/PaperCanvas.test.tsx` y `npm run typecheck` pasan.
6. **Marco, visuales y desapilado.** Añadir marco rectangular en `PaperCanvas.tsx` con `getMarqueeSelection`, capas `selection`, `snap-guides`, `marquee` y `stack-badges`, tokens nuevos en `src/styles/index.css` y `stack-selector` con `Popover` de `radix-ui`. Verificación: `npm run test -- src/features/editor/PaperCanvas.test.tsx`, `npm run typecheck` y revisión visual en `npm run dev` pasan.
7. **Inspector numérico y herramientas.** Reescribir `InspectorPanel.tsx` con estado vacío, edición de `X`/`Y`/`Z` para selección simple (commit en `Enter`/`blur`, rechazo de no finitos, `Escape` revierte y `data-testid` por eje), recuento y «Borrar selección» para selección múltiple, y `errorMessage` con `role="alert"`. Añadir `src/features/editor/InspectorPanel.test.tsx` y actualizar `ToolRail.test.tsx`. Verificación: `npm run test -- src/features/editor/InspectorPanel.test.tsx` y `npm run typecheck` pasan.
8. **Borrado, undo/redo y atajos.** Añadir botones «Deshacer» y «Rehacer» en `App.tsx` conectados a `useDocumentStore`, y en `PaperCanvas.tsx` los atajos `Delete`/`Backspace`, `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z`, `Ctrl+Y` y `Escape`, ignorando objetivos editables o interactivos para los atajos globales y preservando `0`, `+`/`-` y `Espacio` de SPEC 05. Mostrar aviso cuando `HAS_DEPENDENTS` bloquee el borrado. Actualizar `src/app/App.test.tsx` y `PaperCanvas.test.tsx`. Verificación: `npm run test` y `npm run typecheck` pasan.
9. **E2E de edición.** Crear `tests/e2e/points.spec.ts` y ejecutar `npm run test:e2e` en `chromium`, `firefox` y `webkit`: crear en PH/PV/LT, snap con rejilla/LT/proyección y supresión con `Alt`, selección simple/múltiple y marco, arrastre H/V con `x` compartida, arrastre múltiple, edición numérica, desapilado, borrado seguro, deshacer/rehacer y reinicio al recargar. Verificación: los tres proyectos pasan sin errores de consola ni `pageerror`.
10. **Cierre de calidad.** Revisar exports, limpiar código muerto, confirmar que no hay cambios en `src/domain/`, esquema v2 ni `package.json`, ejecutar `npm run format` si hace falta y verificar `npm run check` y `npm run test:e2e`. Verificación: ambos comandos terminan con código 0.

## Criterios de aceptación

- [x] `src/features/editor/documentStore.ts` mantiene `document` inicializado con `EXAMPLE_DOCUMENT`, `history` de dominio, `selectedIds`, `activeTool`, `snapEnabled`, `dragPreview` y `errorMessage`, sin persistencia entre recargas.
- [x] `App.tsx` deriva `PaperScene` y `SceneBounds` del documento del store en lugar de una constante de solo lectura.
- [x] La herramienta «Seleccionar» está activa por defecto, «Punto» está habilitada, «Recta»/«Segmento»/«Plano» siguen deshabilitadas y `Escape` devuelve a «Seleccionar».
- [x] Un clic con «Punto» encima de la LT crea un punto en PV (`y = 0`, `z > 0`) con su H sobre la LT en el mismo `x`; debajo crea en PH (`z = 0`, `y > 0`) con su V sobre la LT; sobre la LT crea `(x, 0, 0)`.
- [x] Un clic con «Punto» sobre una proyección existente no crea un punto duplicado: selecciona o abre el selector de apilados.
- [x] El ID del punto creado se genera fuera de `src/domain/`, es único y `create-point` falla con `DUPLICATE_ID` sin modificar documento ni historial si se repite.
- [x] `hitTestProjections` usa tolerancia de 10 px convertida a coordenadas de mundo, ordena por distancia y luego por orden de documento, y devuelve todos los puntos empatados en un marcador apilado.
- [x] Un clic sobre un marcador único selecciona el punto y resalta ambas proyecciones y etiquetas con `data-selected="true"`.
- [x] Shift/Ctrl/Meta-clic alterna la pertenencia de un punto a la selección múltiple y `selectedIds` queda ordenado por documento sin duplicados.
- [x] Arrastrar sobre papel vacío con «Seleccionar» dibuja `marquee` y selecciona los puntos con alguna proyección dentro; un clic en vacío limpia la selección; un marco menor que 4 px no selecciona nada.
- [x] Con marcadores coincidentes, la insignia muestra el número de puntos apilados y `stack-selector` permite elegir por etiqueta; si uno de los apilados ya estaba seleccionado, el clic lo conserva y permite arrastrarlo.
- [x] Arrastrar la proyección horizontal actualiza `x` e `y` y conserva `z`; arrastrar la vertical actualiza `x` y `z` y conserva `y`; en ambos casos la otra proyección sigue el `x` compartido.
- [x] Con selección múltiple, arrastrar una proyección mueve todos los seleccionados con el mismo desplazamiento en papel, calculando el snap solo sobre la proyección agarrada.
- [x] El arrastre muestra preview en lienzo e inspector sin ejecutar comandos hasta `pointerup`; `Escape` o `pointercancel` cancela el gesto sin cambios en documento ni historial.
- [x] Cada arrastre con cambio efectivo genera un único paso de historial (`move-point` o `batch` plano), no un paso por `pointermove`; un arrastre sin cambio no añade historial.
- [x] El toggle «Imán» está activo por defecto, expone `data-snap-enabled` y cambia el estado en memoria; mantener `Alt` suprime el snapping durante creación y arrastre.
- [x] `snapPaperPoint` aplica en orden proyección del mismo tipo, alineación de `x` con cualquier proyección, LT y rejilla entera, con radio de 10 px y excluyendo los puntos arrastrados.
- [x] Las guías de snap se dibujan en `snap-guides` y el lienzo expone `data-snap-active="true"` cuando hay al menos una guía.
- [x] El SVG conserva el orden relativo `paper`, `grid`, `reference`, `ground-line`, `projections`, `labels` y añade `snap-guides`, `selection`, `marquee` y `stack-badges` sin colores hexadecimales sueltos en componentes.
- [x] Con selección simple el inspector muestra y permite editar `X`, `Y` y `Z`; `Enter` o `blur` valida números finitos, ejecuta un `move-point` y añade un paso de historial; un valor inválido muestra error y no modifica el documento; `Escape` revierte la edición en curso.
- [x] Los campos del inspector reflejan en vivo el `dragPreview` del punto seleccionado durante un arrastre.
- [x] Con selección múltiple el inspector muestra el recuento y «Borrar selección», sin campos numéricos editables conjuntos; sin selección muestra «Sin selección».
- [x] `Delete`, `Backspace` y «Borrar selección» ejecutan `delete-entity` con `reject` en un único `batch`, limpian la selección y añaden un paso de historial.
- [x] Si el borrado devuelve `HAS_DEPENDENTS`, documento, historial y selección quedan intactos y se muestra `editor-error` en español sin iniciar cascada.
- [x] Los botones «Deshacer» y «Rehacer» reflejan `history.past` y `history.future`, y los atajos `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z` y `Ctrl+Y` ejecutan las mismas acciones.
- [x] Los atajos globales de edición y navegación se ignoran cuando el foco está en `input`, `textarea`, `select`, `button`, `a` o `contenteditable`; `Escape` dentro del inspector cancela la edición numérica sin cambiar herramienta.
- [x] Tras `undo` o `redo`, `selectedIds` contiene solo IDs existentes en el documento resultante, sin re-seleccionar automáticamente entidades recreadas.
- [x] «Ajustar vista» y `0` siguen centrando el contenido derivado del documento actual; con documento vacío, «Ajustar vista» restablece el viewport inicial.
- [x] Los tests unitarios nuevos cubren `documentStore`, `snapping`, `hitTesting`, `pointCreation`, `PaperCanvas`, `InspectorPanel`, `ToolRail` y `App`, incluyendo casos límite de PH/PV/LT, radio exacto, apilados, marco vacío, no finitos y `HAS_DEPENDENTS`.
- [x] `tests/e2e/points.spec.ts` cubre crear, seleccionar, marcar, arrastrar, snap con y sin `Alt`, editar en inspector, borrar, deshacer y rehacer en Chromium, Firefox y WebKit sin errores de consola ni `pageerror`.
- [x] `npm run check` y `npm run test:e2e` terminan con código 0, sin cambios en `src/domain/`, esquema v2 ni dependencias de `package.json`.

## Decisiones tomadas y descartadas

- **Sí: documento editable inicializado con `EXAMPLE_DOCUMENT`.** Mantiene continuidad con F4 y ofrece puntos en los cuatro cuadrantes y en posiciones límite desde el primer arranque; recargar restaura el ejemplo al no existir persistencia.
- **No: arrancar con documento vacío ni añadir un botón de carga de ejemplo en F5.** El ejemplo ya cumple ese papel y una acción de nuevo/abrir llega con F12.
- **Sí: cerrar la creación de punto con el semiplano pulsado.** Resuelve la decisión pendiente de SPEC 02 y del roadmap sin pedir dos clics: PV fija `y = 0` y deriva `z` de la vertical, PH fija `z = 0` y deriva `y` de la horizontal, LT fija ambos a cero.
- **No: dos clics independientes ni iniciar siempre en la LT.** Dificultan el flujo básico y obligan a dos gestos para cada punto nuevo.
- **Sí: arrastre libre con `x` compartida.** `withHorizontalProjection` y `withVerticalProjection` de SPEC 02 ya definen esta semántica; mover un marcador mantiene la alineación vertical de ambas proyecciones.
- **No: limitar H a `y` y V a `z` ni bloquear `x` con modificador.** Obligar a editar `x` en el inspector rompe la fluidez del arrastre diédrico.
- **Sí: añadir «Seleccionar» y dejar «Punto» activa tras crear.** Permite encadenar creaciones y volver a selección con `Escape`; un clic con «Punto» sobre un marcador existente selecciona en vez de duplicar.
- **No: volver automáticamente a «Seleccionar» tras cada creación ni crear siempre sobre marcadores existentes.** Lo primero añade un clic por punto; lo segundo genera duplicados accidentales.
- **Sí: selección con clic, Shift/Ctrl/Meta alternando y marco rectangular.** Cubre selección simple y múltiple con el gesto primario que F4 dejó reservado.
- **No: lasso libre ni selección múltiple solo por tecla.** El marco rectangular es determinista, fácil de testear y suficiente para el MVP.
- **Sí: `keep-both` siempre con insignia y selector de apilados.** Respeta la guía de SPEC 03 y permite coincidencias geométricas reales sin pérdida de datos ni decisiones implícitas.
- **No: fusionar puntos al soltar ni impedir duplicados.** La fusión altera entidades de forma destructiva y bloquear duplicados contradice la política `keep-both` del dominio.
- **Sí: arrastre conjunto de la selección múltiple en un único `batch`.** Hace coherente el marco de selección con la edición y conserva una sola entrada de historial.
- **No: mover solo el punto agarrado ni deshabilitar el arrastre con selección múltiple.** Dejaría la selección múltiple limitada al borrado y obligaría a re-seleccionar antes de cada movimiento.
- **Sí: inspector numérico solo para selección simple.** Evita definir qué significa editar una coordenada común en puntos dispares y mantiene el commit atómico por campo.
- **No: edición numérica conjunta ni inspector de solo lectura.** La primera pertenece a una ampliación posterior; la segunda no cumple el alcance de F5.
- **Sí: snapping activo por defecto con toggle «Imán» y supresión con `Alt`.** `Alt` es el modificador habitual para gestos libres y no choca con Shift (selección), Espacio (paneo) ni Ctrl/Cmd (historial).
- **No: snapping inactivo por defecto ni supresión con Ctrl/Cmd.** Un editor técnico necesita precisión desde el primer clic y Ctrl/Cmd interfere con el historial del sistema.
- **Sí: jerarquía Proyecciones (mismo tipo y alineación de `x`) > LT > rejilla entera con radio de 10 px.** Prioriza las referencias geométricas explícitas sobre la cuadrícula y permite posiciones libres entre líneas de rejilla cuando el zoom amplía la separación.
- **No: ajustar a cualquier marcador H o V sin distinguir tipo.** Mezclar coordenadas de papel de distinta naturaleza produciría puntos difíciles de interpretar en el modelo 3D.
- **Sí: borrado seguro con `reject` y aviso si hay dependientes.** F5 solo edita puntos, pero el dominio de SPEC 04 ya puede tener aristas; bloquear sin cascada evita borrados destructivos antes de tener diálogo de resolución.
- **No: borrado en cascada ni confirmación modal.** La cascada y sus confirmaciones pertenecen a las herramientas de entidades derivadas (F7/F9).
- **Sí: comandos y preview separados en el store.** El preview actualiza el render en vivo sin contaminar documento ni historial, y cada gesto se convierte en un único comando verificable.
- **No: ejecutar `move-point` en cada `pointermove` ni guardar snapshots de documento en historial.** Multiplicaría entradas de undo y duplicaría la lógica de reversibilidad ya resuelta por el dominio.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El clic con «Punto» cerca de un marcador existente crea puntos apilados por error. | Ejecutar hit-testing antes de crear: si hay un marcador dentro del radio, seleccionar o abrir `stack-selector` en lugar de ejecutar `create-point`. |
| El arrastre con selección múltiple produce desplazamientos distintos según la proyección agarrada. | Calcular un único delta en coordenadas de papel aplicando snap solo a la proyección agarrada y derivar `dx`/`dy`/`dz` para todo el `batch`; tests con H y V en selección múltiple. |
| `move-point` devuelve `NO_OP_COMMAND` al soltar tras un arrastre mínimo o una edición numérica sin cambios. | Ignorar `NO_OP_COMMAND` sin escribir `errorMessage` ni añadir entrada de historial; comprobarlo en tests de store. |
| La captura de puntero de SPEC 05 compite con arrastre, marco y pinza táctil. | Mantener precedencia explícita: paneo con botón central o `Espacio`, pinza de dos punteros táctiles y después gesto primario de edición; liberar captura en `pointerup`/`pointercancel`. |
| Mantener `Alt` durante un arrastre no actualiza el preview si el navegador no repite eventos de puntero. | Escuchar `keydown`/`keyup`/`blur` de `Alt` además de leer `event.altKey` en cada `pointermove`, y recalcular el snap con el estado vigente. |
| Los atajos de borrado o deshacer se activan mientras se escribe en el inspector. | Aplicar la guarda `isInteractiveTarget` de SPEC 05 a `Delete`, `Backspace`, `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z` y `Ctrl+Y`; gestionar `Enter` y `Escape` dentro del campo numérico. |
| El borrado múltiple falla a mitad de lote por dependientes y deja estado inconsistente. | `batch` de dominio es atómico: un `HAS_DEPENDENTS` aborta todo el lote sin tocar documento ni historial y conserva la selección. |
| Los marcadores coincidentes son indistinguibles y bloquean la selección. | Insignia de recuento, desempate por selección previa y `stack-selector` con etiquetas derivadas, con tests unitarios y E2E. |
| Los tests E2E de snap dependen del zoom inicial calculado por `fitBounds`. | Usar `data-testid` y atributos de prueba estables, esperar `data-ready="true"` y verificar coordenadas a través del inspector en lugar de píxeles absolutos. |
| WebKit y Firefox difieren en `Alt`, captura de puntero o `blur` de inputs numéricos. | Cubrir creación, arrastre, snap con `Alt` y edición numérica en los tres motores de Playwright desde F5. |

## Qué **no** entra en esta especificación

- Persistencia local, archivos `.dihedral`, autoguardado, recuperación y recientes (F12).
- Rectas, segmentos, planos, trazas, pertenencias y actualización geométrica de dependientes (F6-F9).
- Capas, estilos por entidad, etiquetas editables, guías 2D y metadatos (F10).
- Vista 3D real, Three.js/R3F, plegado y rayos de proyección (F11).
- Exportación SVG/PNG (F13), Tauri 2 y escritorio (F14), tema Blueprint y ayuda de atajos (F15), QA final y optimización para escenas grandes (F16).
- Fusión de puntos, borrado en cascada, confirmación modal de borrado, edición numérica conjunta y lasso libre.
- Cambios en `src/domain/`, en el esquema Zod v2 ni nuevas dependencias en `package.json`.

Cada uno de esos puntos, si aplica, va en su propia spec o fase.
