# SPEC 07 — Fase 7: herramientas de rectas y segmentos

> **Status:** Implemented
> **Depends on:** SPEC 01, SPEC 02, SPEC 03, SPEC 04, SPEC 05, SPEC 06
> **Date:** 2026-12-29
> **Objective:** Implementar en el editor las herramientas Recta y Segmento para crearlas entre puntos existentes, con renderizado de proyecciones y trazas en el lienzo 2D, selección y edición derivada, borrado seguro con confirmación e inspector de solo lectura.

## Por qué existe esta especificación

F6 dejó lista la geometría pura de rectas y segmentos en `src/domain/line.ts` y `src/domain/segment.ts`, pero el documento sigue siendo v2 (`points` y `dependencies`) y la interfaz solo permite crear y editar puntos. F7 conecta esa geometría con el modelo de documento versionado, el historial de comandos, el grafo de dependencias y el lienzo 2D.

Las rectas y los segmentos son entidades derivadas. Su verdad geométrica reside en sus dos puntos base (`pointIds`), nunca en coordenadas copiadas ni en proyecciones guardadas. Por eso el documento solo persiste referencias y aristas de dependencia, y las proyecciones, trazas y clasificaciones se recalculan desde el dominio en cada render o consulta.

Esta frontera condiciona tres decisiones estructurales. Primera: crear una recta exige dos puntos existentes y dos clics sobre sus proyecciones, sin inventar puntos nuevos al hacer clic en papel vacío. Segunda: editar una recta o un segmento consiste en mover sus puntos base, y mover un punto base no puede dejar degenerada a una recta; esa validación debe ser atómica en dominio para cubrir arrastre, inspector, merge y propagación. Tercera: borrar puntos base puede arrastrar rectas y segmentos dependientes, así que el borrado con dependientes externos exige confirmación modal y se ejecuta como un único paso de historial reversible.

## Alcance

**Dentro:**

- Documento `schemaVersion: 3` (`DocumentV3`, alias `Document`) con `lines: LineEntity[]` y `segments: SegmentEntity[]` en `src/domain/document.ts`, manteniendo `DocumentV1` y `DocumentV2` exportados.
- Esquema Zod v3 estricto en `src/domain/document-schema.ts`, `documentV2Schema` para migración, y `migrateDocument` desde v1 y v2 hacia v3 sin pérdida de `points` ni `dependencies`.
- `EXAMPLE_DOCUMENT` en `src/features/editor/exampleDocument.ts` actualizado a `schemaVersion: SCHEMA_VERSION` (3) con `lines: []`, `segments: []` y `dependencies: []`, conservando sus 7 puntos, IDs y coordenadas.
- Comandos `create-line`, `create-segment` y `set-entity-points` en `src/domain/document.ts`, código de error `DEGENERATE_LINE`, inversas exactas para `undo`/`redo` y soporte de líneas/segmentos en `move-point` (incluido merge), `set-dependencies` y `delete-entity` (`reject` y `cascade`).
- Handler de propagación `recomputeDependentEntity` en `src/domain/document.ts` que valida la no degeneración de las rectas dependientes sin guardar geometría en el documento.
- Store `src/features/editor/documentStore.ts` con herramientas `line` y `segment` en `EDITOR_TOOLS`, estado `anchorPointId` y `pendingDelete`, creación por dos clics con aristas `dependsOn` a ambos puntos base en un solo `batch`, y borrado en cascada con confirmación mediante raíces efectivas.
- `src/features/editor/paperScene.ts` con `lineLabel`, `SceneLine`, `SceneSegment`, `SceneTrace`, campos `lines`, `segments` y `traces` en `PaperScene`, `clipLineProjectionToRect` (Liang–Barsky) y `getSceneBounds` sin extremos infinitos.
- `src/features/editor/hitTesting.ts` con `StrokeHitCandidate` y `hitTestStrokes` (radio `HIT_TEST_RADIUS_PX = 10` en pantalla), manteniendo `hitTestProjections` y `getMarqueeSelection` (solo puntos) sin cambios.
- `src/components/ToolRail.tsx` con `Recta` y `Segmento` habilitados (`line-tool`, `segment-tool`) y solo `Plano` deshabilitado.
- `src/components/PaperCanvas.tsx` con 12 capas ordenadas (`strokes` y `traces` nuevas), dibujo de proyecciones de rectas infinitas recortadas al lienzo visible, marcadores para proyecciones colapsadas, trazas `Hr`/`Vr` en su plano, etiquetas `r`/`r′` y `Hr`/`Vr`, halos de selección de trazos, preview de creación entre punto ancla y punto bajo el cursor, creación por clic en punto, selección de trazos con prioridad de punto, marco solo de puntos, y cadena de `Escape`.
- `src/components/InspectorPanel.tsx` con inspector de solo lectura para recta (etiqueta, tipo, puntos base, trazas y pertenencias a PH/PV) y para segmento (puntos base, longitud e indicador de longitud cero), recuento mixto en selección múltiple y bloqueo de inputs salvo en punto único.
- Diálogo modal de confirmación de borrado en `src/app/App.tsx` con `Dialog` de `radix-ui` (`delete-confirm-dialog`, `delete-confirm-cancel`, `delete-confirm-accept`) conectado a `pendingDelete`, `confirmDelete` y `cancelDelete`.
- Tests unitarios y de componente en rutas espejo bajo `src/test/` actualizados o nuevos para toda la lógica anterior, y nueva spec E2E `tests/e2e/lines-and-segments.spec.ts` ejecutada en Chromium, Firefox y WebKit.
- Cierre documental de fase en `README.md`, `AGENTS.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md`, `docs/ARCHITECTURE.md` y en esta spec (`Status` `Implemented` y criterios marcados), ejecutado solo en la fase de implementación.

**Fuera del alcance (para specs futuras):**

- Crear rectas haciendo clic en papel vacío con creación implícita de puntos, o introducir una recta por ecuación o por coordenadas directas.
- Arrastrar directamente trazos de rectas o segmentos en el lienzo, o editar sus `pointIds` manualmente desde el inspector; el store siempre usa `collision: 'keep-both'` para puntos y no expone UI de merge.
- Selector de pila (`stack-selector`) para trazos o popover para elegir qué recta apilada crear; en herramientas de creación se elige `hits[0]` y los badges se ocultan.
- Dibujar trazas `none` o `contained` sobre papel o línea de tierra; esos estados solo aparecen como texto en el inspector.
- Planos, creación de planos, trazas de plano, relaciones punto-plano y recta-plano (F8-F9).
- Vista 3D real (`Preview3DPanel.tsx` sigue como placeholder), Three.js, React Three Fiber, plegado y animación (F11).
- Capas configurables por el usuario, estilos editables por entidad, etiquetas personalizadas renombrables y guías 2D nuevas (F10).
- Abrir/guardar archivos `.dihedral` en disco o IndexedDB, autoguardado, diálogos de archivo y recuperación (F12); F7 solo prepara esquema y migración en dominio.
- Exportación SVG/PNG (F13), Tauri (F14), temas y ayuda completa de atajos (F15), QA final y optimización de rendimiento a gran escala (F16).
- Intersecciones, paralelismo, perpendicularidad, distancias y ángulos entre rectas o planos fuera de `classifyLine`/`getLineTraces` ya existentes en SPEC 06.
- Cambios en `src/domain/point.ts`, `src/domain/line.ts`, `src/domain/segment.ts`, `src/domain/dependencies.ts`, `package.json` (sin dependencias nuevas) o `src/styles/index.css` (se reutilizan los tokens CSS existentes).

## Modelo de datos

Esta especificación reutiliza sin cambios `src/domain/point.ts` (`Point3`, `PaperPoint`, `DEFAULT_EPSILON = 1e-9`, `toPaper`, `classifyPoint`), `src/domain/line.ts` (`createLine`, `toPaperLine`, `getLineTraces`, `classifyLine`, `LINE_KINDS`, `LineKind`, `LineProjection`, `LineTraces`), `src/domain/segment.ts` (`createSegment`, `getSegmentProjections`, `getSegmentLength`) y `src/domain/dependencies.ts` (`DependencyEdge`, `DependencyGraph`, `DEPENDENCY_DELETE_POLICIES`, `buildDependencyGraph`, `getTransitiveDependents`, `getPropagationOrder`).

**Documento v3 y tipos de entidad en `src/domain/document.ts`:**

```ts
export const SCHEMA_VERSION = 3 as const;

export type LineEntity = {
  id: EntityId;
  pointIds: [EntityId, EntityId];
};

export type SegmentEntity = {
  id: EntityId;
  pointIds: [EntityId, EntityId];
};

export type DocumentV2 = {
  schemaVersion: 2;
  points: PointEntity[];
  dependencies: DependencyEdge[];
};

export type DocumentV3 = {
  schemaVersion: typeof SCHEMA_VERSION;
  points: PointEntity[];
  lines: LineEntity[];
  segments: SegmentEntity[];
  dependencies: DependencyEdge[];
};

export type Document = DocumentV3;
```

- **Solo referencias:** `LineEntity` y `SegmentEntity` no guardan `Line3`, `Segment3`, proyecciones ni etiquetas. Se obtienen resolviendo `pointIds` contra `document.points`.
- **Tupla fija:** `pointIds` es `[EntityId, EntityId]` (no `EntityId[]`), de modo que la longitud dos la garantiza el tipo y Zod (`z.tuple`).
- **Degeneración distinta por entidad:** una recta exige `pointIds[0] !== pointIds[1]` y `createLine(pa, pb, DEFAULT_EPSILON) !== null`; un segmento admite `pointIds[0] === pointIds[1]` (longitud cero).
- **Unicidad global de IDs:** ningún `id` de `points`, `lines` o `segments` puede repetirse en otra colección ni dentro de la suya.
- **`DocumentV1` y `DocumentV2` exportados:** se conservan como tipos públicos; `DocumentV2.schemaVersion` pasa de `typeof SCHEMA_VERSION` a literal `2` y `Document` pasa a ser `DocumentV3`.
- **`createEmptyDocument()`:** devuelve `{ schemaVersion: SCHEMA_VERSION, points: [], lines: [], segments: [], dependencies: [] }`.
- **Copia defensiva de tuplas:** helper interno `copyPointIds(pointIds: readonly [EntityId, EntityId]): [EntityId, EntityId]` que devuelve `[pointIds[0], pointIds[1]]` sin `as`.

**Comandos, errores y propagación en `src/domain/document.ts`:**

```ts
export const COMMAND_TYPES = {
  CREATE_POINT: 'create-point',
  MOVE_POINT: 'move-point',
  CREATE_LINE: 'create-line',
  CREATE_SEGMENT: 'create-segment',
  SET_ENTITY_POINTS: 'set-entity-points',
  SET_DEPENDENCIES: 'set-dependencies',
  DELETE_ENTITY: 'delete-entity',
  BATCH: 'batch',
} as const;

export const DOMAIN_ERROR_CODES = {
  INVALID_DOCUMENT: 'INVALID_DOCUMENT',
  INVALID_COMMAND: 'INVALID_COMMAND',
  DUPLICATE_ID: 'DUPLICATE_ID',
  ENTITY_NOT_FOUND: 'ENTITY_NOT_FOUND',
  NO_OP_COMMAND: 'NO_OP_COMMAND',
  AMBIGUOUS_MERGE: 'AMBIGUOUS_MERGE',
  DEPENDENCY_CYCLE: 'DEPENDENCY_CYCLE',
  HAS_DEPENDENTS: 'HAS_DEPENDENTS',
  PROPAGATION_REQUIRED: 'PROPAGATION_REQUIRED',
  DEGENERATE_LINE: 'DEGENERATE_LINE',
} as const;

export type CreateLineCommand = {
  type: typeof COMMAND_TYPES.CREATE_LINE;
  line: LineEntity;
  index?: number;
};

export type CreateSegmentCommand = {
  type: typeof COMMAND_TYPES.CREATE_SEGMENT;
  segment: SegmentEntity;
  index?: number;
};

export type SetEntityPointsCommand = {
  type: typeof COMMAND_TYPES.SET_ENTITY_POINTS;
  entityId: EntityId;
  pointIds: [EntityId, EntityId];
};

export type PrimitiveCommand =
  | CreatePointCommand
  | MovePointCommand
  | CreateLineCommand
  | CreateSegmentCommand
  | SetEntityPointsCommand
  | SetDependenciesCommand
  | DeleteEntityCommand;

export function recomputeDependentEntity(
  document: Document,
  entityId: EntityId,
): DomainResult<Command | null>;
```

- **Clonado completo:** `cloneDocument` y todas las funciones `apply*` (`applyCreatePoint`, `applyCreateLine`, `applyCreateSegment`, `applyDeleteEntity`, `applyMovePoint`, `applySetEntityPoints`, `applySetDependencies`) construyen el objeto `Document` incluyendo `lines` y `segments` con `id` y `copyPointIds` nuevos. Ninguna función devuelve un objeto literal sin `lines` y `segments`.
- **`applyCommand` y `clonePrimitiveCommand`:** los switches (`document.ts` líneas 738 y 787) añaden los tres casos nuevos antes del `default` exhaustivo (`never`). `clonePrimitiveCommand` copia `line`/`segment` (`id` y `copyPointIds`), omite `index` cuando es `undefined` (patrón de `CREATE_POINT` en líneas 788–795) y copia `pointIds` en `SetEntityPointsCommand`.
- **Buscar entidad por ID:** helper interno `findEntityKind(document, id): 'point' | 'line' | 'segment' | null` (o localizar índice por colección) usado en validación, borrado y propagación para no depender solo de `findPointIndex`.
- **Validación de `pointIds` y `index` en `create-*`:** `id` no vacío (`isValidId`) y `pointIds` array de longitud 2 con dos strings no vacíos, si no `INVALID_COMMAND`. Si `index !== undefined` debe cumplir `isValidIndex(index, coleccion.length)` (entero entre `0` y `length` inclusive), si no `INVALID_COMMAND`.
- **Errores de `create-line` y `create-segment` en orden:** primero formato (`INVALID_COMMAND`), luego `id` existente en cualquiera de las tres colecciones (`DUPLICATE_ID`), luego cada extremo ausente de `document.points` (`ENTITY_NOT_FOUND`), luego para `create-line` `pointIds[0] === pointIds[1]` o `createLine(pa, pb, DEFAULT_EPSILON) === null` (`DEGENERATE_LINE` con `relatedIds: [command.line.id]`). Los extremos repetidos en `create-segment` son válidos.
- **Inserción y aristas en `create-line`/`create-segment`:** insertan la entidad clonada en `index ?? coleccion.length` dentro de su colección correspondiente sin alterar las otras dos ni `points`. No crean aristas en `dependencies` por sí solos; la composición de aristas la hace el store con `batch` plano. Su inversa es `{ type: COMMAND_TYPES.DELETE_ENTITY, entityId }` (política por defecto `reject`).
- **Validación de `set-entity-points` en orden:** formato de `entityId` y `pointIds` (`INVALID_COMMAND`), `entityId` en `lines` o `segments` (`ENTITY_NOT_FOUND` si no existe o si pertenece a un punto), cada extremo en `document.points` (`ENTITY_NOT_FOUND`), si es recta no degenerada con `createLine` (`DEGENERATE_LINE` con `relatedIds: [entityId]`), y comparación con la tupla actual (`NO_OP_COMMAND` si ambos IDs coinciden). Inversa: `{ type: COMMAND_TYPES.SET_ENTITY_POINTS, entityId, pointIds: copyPointIds(previousPointIds) }`.
- **`validateSetDependencies` (líneas 606–676):** solo generaliza la comprobación de `command.entityId` (línea 613) para aceptar un ID existente en `points`, `lines` o `segments`. El bucle de `dependsOn` (líneas 619–631) sigue exigiendo puntos en `document.points` con `findPointIndex` y devuelve `ENTITY_NOT_FOUND` para `dependsOn` que sea línea o segmento. Se mantienen intactos `INVALID_COMMAND` en duplicados, `DEPENDENCY_CYCLE` (que también captura autodependencia punto a punto), validación de `index` contra `remaining.length`, `NO_OP_COMMAND` e inversa con `originalBlockIndex`.
- **`move-point` degeneración (en `validateMovePoint`, líneas 481–557):** la comprobación `samePosition` → `NO_OP_COMMAND` (línea 506) y `AMBIGUOUS_MERGE` se ejecutan antes que la validación de rectas. En la rama no merge (`target === null`) se comprueba cada línea de `document.lines` que incluya `command.pointId` en `pointIds`, sustituyendo las coordenadas de `command.pointId` por `command.to` al construir `pa`/`pb` para `createLine(..., DEFAULT_EPSILON)`. En la rama merge (`target !== null`) se comprueba cada línea tras reemplazar `source.id` por `target.id` en `pointIds` resolviendo contra el conjunto de puntos fusionado (sin `source`, con `target` en su posición). Si alguna recta resulta nula en `createLine`, se devuelve `DEGENERATE_LINE` con `relatedIds` = IDs de las líneas infractoras en orden de `document.lines`, antes de construir el resultado. Los segmentos nunca bloquean el movimiento.
- **`MovePointPlan` y `applyMovePoint`:** `MovePointPlan` añade `lines: LineEntity[]` y `segments: SegmentEntity[]`. En rama no merge son copias de las actuales. En rama merge sustituyen `source.id` por `target.id` dentro de `pointIds` de cada línea y segmento (con `copyPointIds`). `applyMovePoint` devuelve `plan.lines` y `plan.segments` clonados en ambas ramas en lugar de omitirlos.
- **Inversa de merge (`plan.inverse`):** el `BatchCommand` conserva su primer comando `create-point` (restaura `source` en `sourceIndex` con sus coordenadas originales) y sus comandos `set-dependencies` de bloques al final (cálculo de `index` de `buildMergeDependencies` sin tocar). Entre ambos se insertan, en esta posición exacta, comandos `set-entity-points` restaurando el `pointIds` original de cada línea en `document.lines` que contuviera `source.id` (en orden de `document.lines`) seguidos de cada segmento en `document.segments` que contuviera `source.id` (en orden de `document.segments`). Como `create-point` restaura antes las coordenadas originales de `source`, cada `set-entity-points` de recta encuentra sus extremos originales presentes y no degenerados. `undo` y `redo` llaman a `applyCommand` sin propagación y recuperan el documento exacto previo al merge.
- **Borrado en `validateDeleteEntity` y `applyDeleteEntity`:** la existencia de `command.entityId` (línea 354) se comprueba en las tres colecciones. La política por defecto sigue siendo `DEPENDENCY_DELETE_POLICIES.REJECT` con error `HAS_DEPENDENTS` y `relatedIds: dependents`. `applyDeleteEntity` filtra `points`, `lines` y `segments` por `!plan.closure.has(id)` y `dependencies` por `!closure.has(edge.entityId) && !closure.has(edge.dependsOn)`.
- **Inversa `buildCascadeInverse`:** emite en este orden: todos los `create-point` del cierre con su `index` original en `document.points` (en orden ascendente de `index`), luego todos los `create-line` del cierre con su `index` original en `document.lines` (en orden de `document.lines`), luego todos los `create-segment` del cierre con su `index` original en `document.segments` (en orden de `document.segments`), y por último los bloques `set-dependencies` existentes calculados con `getDeletedBlocks` y la fórmula actual de `index` sobre `entries`/`startIndex` (líneas 289–307). Todos los puntos y entidades existen antes de ejecutar `create-line`, `create-segment` y `set-dependencies`. `combineInverses` aplana y desenvuelve un `BATCH` de un solo comando, por lo que los tests existentes que esperan un `create-point` único (`document.test.ts:183–191`) siguen pasando.
- **Inversa `buildRejectInverse`:** busca `entityId` en `points`, luego `lines`, luego `segments`. Construye el `create-point`, `create-line` o `create-segment` correspondiente con entidad clonada e `index` original. Si `getBlockInsertIndex(document.dependencies, entityId)` es `undefined` devuelve ese `create-*` directo; si no, devuelve `BATCH` con `[create-*, set-dependencies]` usando `dependsOn` filtrados por `edge.entityId === entityId` e `index: blockIndex` (misma lógica de líneas 323–339). Esto restaura también las aristas salientes de una recta o segmento borrado (`entityId: lineId, dependsOn: pointId`).
- **`recomputeDependentEntity`:** localiza `entityId` en `points`, `lines` o `segments`; si falta devuelve `ENTITY_NOT_FOUND`. Si es un punto o un segmento devuelve `{ ok: true, value: null }`. Si es una línea, resuelve `pa` y `pb` en `document.points` por `pointIds` (si falta alguno devuelve `ENTITY_NOT_FOUND`) y calcula `createLine(pa, pb, DEFAULT_EPSILON)`; si es `null` devuelve `DEGENERATE_LINE` con `relatedIds: [entityId]`, y si no devuelve `{ ok: true, value: null }`.
- **Propagación sin geometría cacheada:** `runPropagation` (líneas 862–888) ya ignora comandos `null` y calcula `combineInverses(inverses.reverse())` que devuelve `null` cuando no hubo subcomandos aplicados; `executePrimitiveWithPropagation` solo añade `propagation.value.inverse` si es no nulo (línea 941). Por tanto `recomputeDependentEntity` valida y propaga el error sin introducir comandos extra en `history`. `undo` y `redo` restauran únicamente mediante la inversa del `move-point` base, y las proyecciones derivan de nuevo de `points`.
- **Sin tocar `getAffectedDependents` ni `executeWithPropagation`:** `getAffectedDependents` (líneas 908–913) sigue devolviendo `[]` fuera de `MOVE_POINT` y `getPropagationOrder(buildDependencyGraph(document.dependencies), [command.pointId])` en `MOVE_POINT` (que excluye las raíces). Cuando un `move-point` tiene dependientes y no se pasa `options.propagate`, `executeCommand` sigue devolviendo `PROPAGATION_REQUIRED` (mantiene verdes `document.test.ts:1389` y `:1454`). `propagateChange` (línea 899) solo cambia su chequeo de existencia para aceptar IDs de las tres colecciones. Los `batch` de dominio siguen sin anidarse y deben contener al menos un subcomando.

**Esquema Zod y migraciones en `src/domain/document-schema.ts`:**

```ts
// Fragmentos de esquema nuevos y funciones públicas (firmas sin cambio)
const pointIdsSchema = z.tuple([z.string().min(1), z.string().min(1)]);

// lineEntitySchema y segmentEntitySchema:
// z.object({ id: z.string().min(1), pointIds: pointIdsSchema }).strict()

// documentV2Schema: strict { schemaVersion: z.literal(2), points: pointEntitySchema[], dependencies: dependencyEdgeSchema[] }

export function parseDocument(input: unknown): ParseDocumentResult;
export function serializeDocument(document: Document): string;
export function migrateDocument(input: unknown): ParseDocumentResult;
```

- **`documentSchema` (v3, único aceptado por `parseDocument`):** `z.object` estricto con `schemaVersion: z.literal(SCHEMA_VERSION)`, `points: z.array(pointEntitySchema)`, `lines: z.array(lineEntitySchema)`, `segments: z.array(segmentEntitySchema)` y `dependencies: z.array(dependencyEdgeSchema)`, seguido de `.superRefine`. No se exporta (sigue privado como hoy).
- **Orden de `superRefine` en v3 y retorno temprano:** cada etapa fallida llama a `ctx.addIssue({ code: 'custom', message, path })` y hace `return` para que `issues[0]` de `formatZodError` sea la causa primera. Orden exacto:
  1. `validatePoints` (se ajusta su retorno privado a `boolean`: `false` si encuentra duplicado y añade `Duplicate point id: ${id}` en `['points']`, `true` en caso contrario; `documentV1Schema` y `documentV2Schema` pueden ignorar el retorno o usarlo igual).
  2. Unicidad global de IDs recorriendo `lines` y luego `segments` partiendo de los IDs de `points`: si `id` ya está en el conjunto, añade `Duplicate entity id: ${id}` en `['lines']` o `['segments']` y retorna.
  3. Referencias de extremos: para cada línea y luego cada segmento, si algún valor de `pointIds` no está en los IDs de `points`, añade `Unknown point reference id: ${refId}` en `['lines']` o `['segments']` y retorna.
  4. No degeneración de líneas: si `line.pointIds[0] === line.pointIds[1]` o `createLine(pa, pb, DEFAULT_EPSILON) === null` con los puntos resueltos, añade `Degenerate line: ${line.id}` en `['lines']` y retorna. En segmentos no se exige distancia mínima.
  5. `validateDependencies` (etapa final sin retorno adicional salvo el flujo interno actual).
- **`validateDependencies` parametrizado sin cambiar mensajes:** nueva firma privada `validateDependencies(points: readonly PointEntity[], dependencies: readonly DependencyEdge[], addIssue: AddIssue, allowedEntityIds?: ReadonlySet<string>): void`, donde `pointIds` se deriva de `points` para `dependsOn` y `entityIds` es `allowedEntityIds ?? pointIds` para `entityId`. Conserva byte a byte los mensajes `Unknown entity id: ${edge.entityId}`, `Unknown dependency id: ${edge.dependsOn}`, `Self-dependency: ${edge.entityId}`, `Duplicate dependency: ${edge.entityId} -> ${edge.dependsOn}` y `Dependency cycle: ${cycle.join(' -> ')}`, todos con path `['dependencies']` y en ese orden de comprobación. Para v3 se pasa `allowedEntityIds` con todos los IDs de puntos, líneas y segmentos; para v2 no se pasa (solo puntos en `entityId` y en `dependsOn`).
- **`documentV2Schema`:** `z.object` estricto con `schemaVersion: z.literal(2)`, `points` y `dependencies`, con `superRefine` que ejecuta `validatePoints` y, si no hubo duplicado de puntos, `validateDependencies` sin cuarto argumento.
- **`documentV1Schema`:** sin cambios de forma (`schemaVersion: z.literal(1)`, `points` estricto, `validatePoints`).
- **`parseDocument`:** solo acepta v3 válido. Un documento v1 o v2 sin migrar devuelve `INVALID_DOCUMENT` (falta `schemaVersion` 3 o faltan `lines`/`segments`).
- **`migrateDocument`:** usa `parseInput` como hoy. Si `schemaVersion === SCHEMA_VERSION` llama a `parseDocument(value)`. Si `schemaVersion === 1` valida con `documentV1Schema.safeParse` y devuelve `{ ok: true, value: { schemaVersion: SCHEMA_VERSION, points: result.data.points, lines: [], segments: [], dependencies: [] } }` (o `invalidDocument(formatZodError(result.error))` si falla). Si `schemaVersion === 2` valida con `documentV2Schema.safeParse` y devuelve `{ ok: true, value: { schemaVersion: SCHEMA_VERSION, points: result.data.points, lines: [], segments: [], dependencies: result.data.dependencies } }` (o `invalidDocument(formatZodError(result.error))` si falla). Cualquier otro valor devuelve `invalidDocument('schemaVersion: Unsupported schema version')`.
- **`serializeDocument`:** se mantiene `JSON.stringify(document)` sin cambios. No hay imports de React, Zustand, DOM ni Three.js en `src/domain/`.

**Store del editor en `src/features/editor/documentStore.ts`:**

```ts
export const EDITOR_TOOLS = {
  SELECT: 'select',
  POINT: 'point',
  LINE: 'line',
  SEGMENT: 'segment',
} as const;

export type PendingDeleteState = {
  entityIds: EntityId[];
  dependentIds: EntityId[];
};

export type CascadeDeletePlan = {
  entityIds: EntityId[]; // raíces efectivas en orden orderSelection
  dependentIds: EntityId[]; // dependientes fuera de la selección, únicos y ordenados con .sort()
  commands: PrimitiveCommand[]; // un delete-entity cascade por cada ID de entityIds
};

export type EditorDocumentState = {
  document: Document;
  history: History;
  selectedIds: EntityId[];
  activeTool: EditorTool;
  snapEnabled: boolean;
  dragPreview: DragPreview | null;
  errorMessage: string | null;
  anchorPointId: EntityId | null;
  pendingDelete: PendingDeleteState | null;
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
  confirmDelete(): void;
  cancelDelete(): void;
  handleCreationPointClick(pointId: EntityId): void;
  clearAnchorPoint(): void;
  undo(): void;
  redo(): void;
  clearError(): void;
};

export function applyDragPreview(document: Document, preview: DragPreview | null): Document;
export function getCascadeDeletePlan(
  document: Document,
  selectedIds: readonly EntityId[],
): CascadeDeletePlan;
export function createDocumentStore(options?: DocumentStoreOptions): UseBoundStore<StoreApi<EditorDocumentState>>;
export const useDocumentStore: UseBoundStore<StoreApi<EditorDocumentState>>;
```

- **Estado inicial y `runCommand`:** `createDocumentStore` inicializa `anchorPointId: null` y `pendingDelete: null` junto a los campos actuales. `runCommand` llama a `executeCommand(document, history, command, { propagate: recomputeDependentEntity })` (cuarto argumento `ExecuteOptions`). Sigue devolviendo `null` ante `NO_OP_COMMAND` y `{ error }` ante cualquier otro error sin tocar estado. Todos los métodos existentes (`createPoint`, `commitDrag`, `updatePointCoordinates`) pasan por `runCommand` y quedan así protegidos por `DEGENERATE_LINE`.
- **`ERROR_MESSAGES`:** conserva las 9 cadenas actuales literalmente (incluida `DUPLICATE_ID: 'El identificador del punto ya existe.'`) y añade únicamente `DEGENERATE_LINE: 'La recta necesita dos puntos no coincidentes; no se ha aplicado el cambio.'` (sigue siendo `Record<DomainError['code'], string>`, así TypeScript obliga a cubrir el código nuevo).
- **`setTool` y `clearAnchorPoint`:** `setTool(tool)` hace `set({ activeTool: tool, anchorPointId: null })` (cambiar de herramienta cancela el ancla pendiente y mantiene selección y documento). `clearAnchorPoint()` hace `set({ anchorPointId: null })`.
- **`orderSelection`:** construye el mapa `order` sobre `[...document.points, ...document.lines, ...document.segments]` (`[entity.id, index]`). Como los IDs son únicos globalmente, los puntos conservan índices `0..P-1` en su orden original (`buildDragCommands` no cambia) y líneas y segmentos quedan ordenados detrás. `applyDragPreview` ya usa `...document` y conserva `lines` y `segments` (se verifica con test).
- **Helpers internos `pruneAnchor` y `toDeleteCommand`:** `pruneAnchor(document, anchorPointId)` devuelve `anchorPointId` si es no nulo y existe en `document.points`, y `null` en caso contrario. `toDeleteCommand(commands: PrimitiveCommand[]): Command | null` devuelve `null` si `commands` está vacío, `commands[0]` si hay uno y `{ type: COMMAND_TYPES.BATCH, commands }` si hay más de uno. Nunca se pasa un `batch` vacío a `executeCommand` (que pasaría por `executeWithPropagation` y fallaría al clonar inversa nula).
- **`getCascadeDeletePlan`:** calcula `ordered = orderSelection(document, selectedIds)` y `graph = buildDependencyGraph(document.dependencies)`. Para cada `id` de `ordered` obtiene `deps(id) = getTransitiveDependents(graph, id)`. Las raíces efectivas (`entityIds`) son los `id` de `ordered` para los que ningún otro `other` de `ordered` (`other !== id`) cumple `id ∈ deps(other)`. Así forman una anticadena en la relación de dependencia transitiva y ningún `delete-entity` en cascada puede borrar a otra raíz efectiva del lote antes de su turno. `dependentIds` es la unión de `deps(id)` para todo `id ∈ ordered` menos los IDs presentes en `ordered`, deduplicada y ordenada con `.sort()` lexicográfico. `commands` es `entityIds.map(entityId => ({ type: COMMAND_TYPES.DELETE_ENTITY, entityId, onDependents: DEPENDENCY_DELETE_POLICIES.CASCADE }))`. Si `selectedIds` ya incluye todos los dependientes, `dependentIds` queda vacío y el borrado no necesita confirmación.
- **`handleCreationPointClick(pointId)`:** actúa solo si `activeTool` es `line` o `segment` y `pointId` existe en `document.points`; en otro caso retorna sin cambios. Si `anchorPointId` es `null` o no existe en `document.points` (ancla obsoleta), hace `set({ anchorPointId: pointId, errorMessage: null })`. Si `pointId === anchorPointId` (clic repetido en el ancla), retorna sin tocar ancla, selección, documento ni `errorMessage`. En otro caso genera `id = createId()`, construye `pointIds: [anchorPointId, pointId]` (tupla en orden de clic) y ejecuta `runCommand` con un único `batch` plano `[create-line | create-segment, set-dependencies]` donde el segundo comando es `{ type: COMMAND_TYPES.SET_DEPENDENCIES, entityId: id, dependsOn: [anchorPointId, pointId] }`. Si `runCommand` devuelve `null` retorna; si devuelve `error` hace `set({ errorMessage: getErrorMessage(result.error) })` conservando `anchorPointId`, `document`, `history` y `selectedIds`; si tiene éxito hace `set({ document, history, selectedIds: [id], anchorPointId: null, errorMessage: null })` manteniendo `activeTool` para encadenar más rectas o segmentos.
- **`deleteSelected()`:** obtiene `plan = getCascadeDeletePlan(state.document, state.selectedIds)`; si `plan.commands.length === 0` retorna. Si `plan.dependentIds.length > 0` hace únicamente `set({ pendingDelete: { entityIds: plan.entityIds, dependentIds: plan.dependentIds }, errorMessage: null })` sin tocar `document`, `history`, `selectedIds` ni `anchorPointId`. Si `plan.dependentIds.length === 0` ejecuta `runCommand` con `toDeleteCommand(plan.commands)` y, en éxito, hace `set` con nuevo `document` e `history`, `selectedIds: []`, `pendingDelete: null`, `errorMessage: null` y `anchorPointId: pruneAnchor(result.document, state.anchorPointId)` (en `null` resultado retorna; en `error` solo actualiza `errorMessage`).
- **`confirmDelete()` y `cancelDelete()`:** `confirmDelete()` retorna si `pendingDelete` es `null`. En otro caso recalcula `commands = getCascadeDeletePlan(state.document, state.pendingDelete.entityIds).commands`; si está vacío hace `set({ pendingDelete: null })` y retorna. Si no, ejecuta `runCommand` con `toDeleteCommand(commands)`. En éxito actualiza `document`, `history`, `selectedIds: []`, `pendingDelete: null`, `errorMessage: null` y `anchorPointId` podado con `pruneAnchor` (todo el borrado queda en una sola entrada de `history.past`, así un único `undo` lo revierte entero). En `error` hace `set({ errorMessage: getErrorMessage(result.error) })` y mantiene el diálogo abierto y el documento intacto. `cancelDelete()` hace solo `set({ pendingDelete: null })`.
- **`undo()` y `redo()`:** mantienen su lógica actual y añaden `anchorPointId: pruneAnchor(result.value.document, state.anchorPointId)` al `set` de éxito. Como `orderSelection` ya filtra `selectedIds` por IDs existentes en cualquier colección, la selección también se depura tras deshacer o rehacer.

**Escena de papel en `src/features/editor/paperScene.ts`:**

```ts
import type { LineProjection } from '../../domain/line';

export function lineLabel(index: number): string;

export type SceneLine = {
  key: string; // `${lineId}:${kind}`
  lineId: EntityId;
  kind: ProjectionKind;
  label: string; // 'r' en horizontal, 'r′' (U+2032) en vertical
  baseLabel: string; // 'r'
  geometry: LineProjection;
  isProfile: boolean;
  pointIds: [EntityId, EntityId];
};

export type SceneSegment = {
  key: string; // `${segmentId}:${kind}`
  segmentId: EntityId;
  kind: ProjectionKind;
  start: PaperPoint;
  end: PaperPoint;
};

export type SceneTrace = {
  key: string; // `${lineId}:trace:${kind}`
  lineId: EntityId;
  kind: ProjectionKind;
  position: PaperPoint;
  label: string; // 'Hr' o 'Vr'
};

export type PaperScene = {
  projections: SceneProjection[];
  lines: SceneLine[];
  segments: SceneSegment[];
  traces: SceneTrace[];
};

export type ClippedLineProjection =
  | { start: PaperPoint; end: PaperPoint }
  | { position: PaperPoint };

export function buildPaperScene(document: Document): PaperScene;
export function getSceneBounds(scene: PaperScene): SceneBounds | null;
export function clipLineProjectionToRect(
  projection: LineProjection,
  rect: SceneBounds,
): ClippedLineProjection | null;
```

- **`lineLabel(index)`:** valida `Number.isInteger(index) && index >= 0` (si no, lanza `RangeError` con mensaje descriptivo, igual que `pointLetter`) y devuelve `pointLetter(17 + index).toLowerCase()`. Da `r` (0), `s` (1), …, `z` (8), `aa` (9), `ab` (10), etc. Las etiquetas de punto siguen siendo `pointLetter(index).toLowerCase()` (`a`…), sin cambios.
- **`buildPaperScene` (`projections`):** el bucle actual sobre `document.points` y sus dos `SceneProjection` no cambia.
- **`buildPaperScene` (líneas válidas y orden):** para cada `entity` en `document.lines` con índice `lineIndex` se resuelven `pa` y `pb` en `document.points` buscando `entity.pointIds[0]` y `entity.pointIds[1]`. Si falta alguno o `createLine(pa, pb, DEFAULT_EPSILON)` devuelve `null` (posible únicamente durante un `applyDragPreview` transitorio que solapa dos extremos), esa línea se omite por completo de `lines` y `traces` sin lanzar error. Para cada línea válida se calcula `line = createLine(...)` (no nulo), `projections = toPaperLine(line, DEFAULT_EPSILON)`, `traces = getLineTraces(line, DEFAULT_EPSILON)`, `baseLabel = lineLabel(lineIndex)` e `isProfile = classifyLine(line, DEFAULT_EPSILON).kind === LINE_KINDS.PROFILE`.
- **Orden de `SceneLine` en `lines`:** una línea no de perfil emite primero `horizontal` y luego `vertical`. Una línea de perfil emite primero `vertical` (`isProfile: true`) y después `horizontal` (`isProfile: true`), de modo que al pintar el array en orden se dibuja la vertical continua y encima la horizontal discontinua (ambas comparten `x` en papel). `geometry` es `projections[kind]` y `label` es `baseLabel` para `horizontal` y `` `${baseLabel}′` `` (U+2032) para `vertical`. `pointIds` es copia de `entity.pointIds`. La numeración `lineLabel` usa siempre el índice real en `document.lines`, aunque una línea se omita de forma transitoria, para que las etiquetas no bailen durante el arrastre.
- **`segments` en `PaperScene`:** se recorre `document.segments` en orden y se resuelven `pa` y `pb`. Si falta alguno o `createSegment(pa, pb)` devuelve `null`, se omite sin lanzar. En caso contrario `projections = getSegmentProjections(segment)` y se emiten dos entradas `horizontal` y luego `vertical` con `start: projections[kind].start`, `end: projections[kind].end`, `key: `${segment.id}:${kind}`` y `segmentId: segment.id`.
- **`traces` en `PaperScene`:** se recorren las líneas válidas en orden de `document.lines` y, dentro de cada una, `horizontal` y luego `vertical`. Solo si `traces[kind].kind === 'point'` se emite `SceneTrace` con `position` igual a `toPaper(trace.point).horizontal` cuando `kind === 'horizontal'` o `toPaper(trace.point).vertical` cuando `kind === 'vertical'`, `label` igual a `` `H${baseLabel}` `` o `` `V${baseLabel}` `` y `key: `${lineId}:trace:${kind}``. Las trazas `none` y `contained` no generan `SceneTrace`.
- **`clipLineProjectionToRect`:** si `projection.kind === 'point'` devuelve `{ position: projection.position }`. Si es `'line'`, aplica Liang–Barsky a la recta infinita `P(t) = through + t * direction` con `t ∈ (-Infinity, +Infinity)` (no `[0, 1]`) contra los límites `rect.minX`, `rect.maxX`, `rect.minY`, `rect.maxY` (`t0 = -Infinity`, `t1 = Infinity` iniciales). Si `direction.x === 0 && direction.y === 0` devuelve `null`. Si al terminar `t0 > t1` o `!Number.isFinite(t0) || !Number.isFinite(t1)` devuelve `null`; en otro caso devuelve `{ start: { x: through.x + t0 * direction.x, y: through.y + t0 * direction.y }, end: { x: through.x + t1 * direction.x, y: through.y + t1 * direction.y } }`.
- **`getSceneBounds`:** recoge puntos de `scene.projections` (`position`), de `scene.segments` (`start` y `end`), de `scene.traces` (`position`) y de `scene.lines` únicamente cuando `geometry.kind === 'point'` (`geometry.position`). Nunca incluye `through` ni `direction` de proyecciones infinitas, de modo que el ajuste de vista (`fitView` y tecla `0`) es estable e independiente del tamaño del canvas. Si no recoge ningún punto devuelve `null`; con `EXAMPLE_DOCUMENT` devuelve `{ minX: -4, maxX: 4, minY: -3, maxY: 3 }` como hasta ahora.

**Hit-testing en `src/features/editor/hitTesting.ts`:**

```ts
export type StrokeHitCandidate = {
  entityId: EntityId;
  entityType: 'line' | 'segment';
  kind: ProjectionKind;
  distancePx: number;
};

export function hitTestStrokes(
  point: CanvasPoint,
  viewport: ViewportTransform,
  scene: PaperScene,
  visiblePaperRect: SceneBounds,
): StrokeHitCandidate[];
```

- **`hitTestStrokes`:** recorre primero `scene.lines` en orden de array y luego `scene.segments` en orden de array, asignando a cada candidato un `order` correlativo para desempate. Para `scene.lines` calcula `clipped = clipLineProjectionToRect(item.geometry, visiblePaperRect)` y lo salta si es `null`; si `clipped` tiene `start`/`end`, mide la distancia en pantalla de `point` al segmento entre `worldToScreen(clipped.start, viewport)` y `worldToScreen(clipped.end, viewport)`; si tiene `position`, mide la distancia en pantalla a `worldToScreen(clipped.position, viewport)`. Para `scene.segments` mide la distancia en pantalla de `point` al segmento entre `worldToScreen(item.start, viewport)` y `worldToScreen(item.end, viewport)` (una longitud cero cae naturalmente en distancia al punto).
- **Distancia punto-segmento y filtro:** con `a` y `b` en pantalla, `lenSq = (b.x - a.x)² + (b.y - a.y)²`; si `lenSq === 0` la distancia es la euclídea a `a`, y si no `t = clamp(((point.x - a.x)(b.x - a.x) + (point.y - a.y)(b.y - a.y)) / lenSq, 0, 1)` y distancia a `(a.x + t(b.x - a.x), a.y + t(b.y - a.y))`. Se filtran candidatos con `distancePx <= HIT_TEST_RADIUS_PX` (inclusive, 10 px) y se ordenan por `distancePx` ascendente y después `order` ascendente. Una recta de perfil puede aportar dos candidatos con el mismo `entityId` y distinto `kind`; el llamador usa `[0]` y selecciona una sola entidad.
- **Sin cambios en puntos ni marco:** `hitTestProjections`, `HIT_TEST_RADIUS_PX`, `DRAG_THRESHOLD_PX` y `MARQUEE_MIN_SIZE_PX` no cambian. `getMarqueeSelection` sigue leyendo solo `scene.projections` y devolviendo únicamente IDs de puntos (compatible con el `PaperScene` ampliado sin tocar su firma).

**Interfaz: herramientas, capas y elementos SVG en `ToolRail.tsx` y `PaperCanvas.tsx`:**

- **Tokens CSS y clases Tailwind:** todos los colores SVG usan `stroke`/`fill` con `var(--color-projection-horizontal)`, `var(--color-projection-vertical)`, `var(--color-selection)`, `var(--color-selection-fill)`, `var(--color-surface)`, `var(--color-paper-bg)`, `var(--color-border)`, `var(--color-ink)` o `var(--color-ink-muted)`. En contenedores HTML se usan las clases de tokens ya presentes (`bg-surface`, `bg-paper-bg`, `border-border`, `text-ink`, `text-ink-muted`, `bg-ink/30`). No se escriben valores hex ni se añaden tokens a `index.css`.
- **`ToolRail.tsx`:** `ENABLED_TOOLS` queda con `Seleccionar` (`select-tool`), `Punto` (`point-tool`), `Recta` (`id: EDITOR_TOOLS.LINE`, `testId: 'line-tool'`) y `Segmento` (`id: EDITOR_TOOLS.SEGMENT`, `testId: 'segment-tool'`). `DISABLED_TOOLS` pasa a `['Plano'] as const` y conserva `title={`${tool} (próximamente)`}`, `disabled` y botones con `aria-pressed` en habilitados.

Las 12 capas `<g data-layer="...">` se montan siempre en este orden exacto, estén o no vacías:

```text
paper, grid, reference, ground-line, snap-guides, strokes, projections, traces, labels, selection, marquee, stack-badges
```

Reglas de atributos para no romper selectores existentes de tests unitarios y E2E:

- **Atributos reservados a puntos:** ningún `<line>`, `<circle>`, `<rect>` o `<text>` de recta, segmento o traza lleva `data-projection`, `data-point-id` ni `data-label`. `g[data-layer="projections"]` contiene exclusivamente los marcadores de puntos actuales (`2 × puntos` hijos directos, 14 en `EXAMPLE_DOCUMENT`). Los `<text>` de puntos en `labels` son los únicos con `data-label` y `data-point-id`. En `EXAMPLE_DOCUMENT` sin líneas ni segmentos, `labels > *` sigue siendo 14 y `circle[data-projection="horizontal"]` y `polygon[data-projection="vertical"]` siguen siendo 7 cada uno.
- **Capa `strokes` (se pinta antes que `projections` y usa `visualScene`):**
  - `visiblePaperRect` se calcula con `useMemo` sobre `[canvasSize, viewport]` a partir de `topLeft = screenToWorld({ x: 0, y: 0 }, viewport)` y `bottomRight = screenToWorld({ x: canvasSize.width, y: canvasSize.height }, viewport)` como `{ minX: topLeft.x, maxX: bottomRight.x, minY: topLeft.y, maxY: bottomRight.y }`. Al recortar con `clipLineProjectionToRect(item.geometry, visiblePaperRect)` sobre `visualScene`, las proyecciones infinitas se redibujan automáticamente en paneo, zoom y resize.
  - Proyección de recta con `geometry.kind === 'line'` y clip no nulo: `<line>` con extremos en `worldToScreen(clip.start, viewport)` y `worldToScreen(clip.end, viewport)`, `data-testid="line-stroke"`, `data-line-id`, `data-kind`, `data-line-projection="line"`, `data-selected={selectedIds.includes(item.lineId) ? 'true' : undefined}`, `strokeWidth={1.5}`, `stroke` = token del plano (`var(--color-projection-horizontal)` para `horizontal`, `var(--color-projection-vertical)` para `vertical`), `data-profile="true"` cuando `item.isProfile` (y `undefined` si no), y `strokeDasharray="6 4"` solo cuando `item.isProfile && item.kind === PROJECTION_KINDS.HORIZONTAL`.
  - Proyección de recta con `geometry.kind === 'point'`: `<circle>` en `worldToScreen(item.geometry.position, viewport)`, `r={4}`, `fill` = token del plano, `data-testid="line-point-projection"`, `data-line-id`, `data-kind`, `data-line-projection="point"`, `data-selected`.
  - Proyecciones de segmento (`visualScene.segments`): `<line>` entre `worldToScreen(item.start, viewport)` y `worldToScreen(item.end, viewport)`, `strokeWidth={2}`, `strokeLinecap="round"`, `stroke` = token del plano, `data-testid="segment-stroke"`, `data-segment-id`, `data-kind`, `data-selected`.
  - Preview de creación en `strokes`: cuando la herramienta activa es `line` o `segment`, `anchorPointId` existe en `document.points`, `hoveredPointId` existe en `document.points` y `hoveredPointId !== anchorPointId`, se dibujan dos `<line>` discontinuas (`strokeDasharray="4 4"`, `strokeWidth={1.5}`, `data-testid="creation-preview-stroke"`, `data-kind`) uniendo `worldToScreen(toPaper(pa).horizontal, viewport)` con `worldToScreen(toPaper(ph).horizontal, viewport)` para `data-kind="horizontal"` (token horizontal) y lo propio con `.vertical` para `data-kind="vertical"` (token vertical). Si `activeTool` no es de creación o las condiciones no se cumplen, no se renderizan.
- **Capa `traces`:** para cada `trace` de `visualScene.traces` se calcula `screen = worldToScreen(trace.position, viewport)`. Si `trace.kind === PROJECTION_KINDS.HORIZONTAL` se pinta `<circle>` con `cx`, `cy`, `r={3.5}`, `fill="none"`, `stroke="var(--color-projection-horizontal)"`, `strokeWidth={1.5}`. Si es vertical se pinta `<rect>` con `x={screen.x - 3}`, `y={screen.y - 3}`, `width={6}`, `height={6}`, `fill="none"`, `stroke="var(--color-projection-vertical)"`, `strokeWidth={1.5}`. Ambos llevan `data-testid="trace-marker"`, `data-trace={trace.kind}` (`horizontal` o `vertical`) y `data-line-id={trace.lineId}`.
- **Capa `labels`:** primero los `<text>` de puntos sin cambios. Después, para cada `item` de `visualScene.lines` con `clip` no nulo, un `<text>` con `data-testid="line-label"`, `data-line-label={item.label}`, `data-line-id={item.lineId}`, `data-kind={item.kind}`, `fill` = token del plano, `fontSize={12}` y texto `{item.label}` (`r` o `r′`). Su ancla en pantalla es: si `clip` tiene `start`/`end`, `a = worldToScreen(clip.start, viewport)`, `b = worldToScreen(clip.end, viewport)` y `t = item.kind === 'horizontal' ? 0.35 : 0.65`, posición `{ x: a.x + (b.x - a.x) * t - 6, y: a.y + (b.y - a.y) * t - 6 }`; si `clip` tiene `position`, posición `worldToScreen(clip.position, viewport)` desplazada `{ x: +10, y: -10 }`. Si `clip` es `null` no se pinta etiqueta. Al final de `labels`, para cada `trace` de `visualScene.traces` un `<text>` con `data-testid="trace-label"`, `data-trace-label={trace.label}`, `data-trace={trace.kind}`, `data-line-id={trace.lineId}`, `x={screen.x + 8}`, `y={screen.y - 8}`, `fill` = token del plano, `fontSize={11}` y texto `Hr` o `Vr` según `trace.label`. Los segmentos no generan etiqueta.
- **Capa `selection`:** primero halos de trazos seleccionados para líneas y segmentos cuyo `lineId`/`segmentId` esté en `selectedIds` (usando `clipLineProjectionToRect` cuando hay `start`/`end` y omitiendo si el clip es `null`; círculo para proyección colapsada). Los `<line>` de halo llevan `data-testid="stroke-selection-halo"`, `data-line-id` o `data-segment-id` según corresponda, `data-kind`, `stroke="var(--color-selection)"`, `strokeWidth={6}`, `strokeOpacity={0.35}`, `strokeLinecap="round"`. Los halos de proyección colapsada son `<circle r={8} fill="none" stroke="var(--color-selection)" strokeWidth={1.5} data-testid="stroke-selection-halo">`. Después se mantienen los `<circle data-testid="selection-halo">` de puntos actuales sin cambios. Por último, cuando la herramienta es de creación (`line` o `segment`) y `hoveredPointId` corresponde a un punto de `document.points` (incluso antes de fijar ancla), se dibujan dos anillos de realce `<circle>` con `data-testid="creation-hover-highlight"`, `data-point={hoveredPointId}` y `data-kind={kind}` (`horizontal` o `vertical`, nunca `data-point-id` ni `data-projection`), `r={11}`, `fill="none"`, `stroke="var(--color-selection)"`, `strokeWidth={1.5}` en las posiciones H y V de ese punto obtenidas con `toPaper(point)` y `worldToScreen`.
- **Capa `stack-badges`:** el `<g data-layer="stack-badges">` existe siempre, pero solo itera `stackGroups` cuando `activeTool` es `EDITOR_TOOLS.SELECT` o `EDITOR_TOOLS.POINT`. En herramientas `line` y `segment` el grupo queda vacío, así los badges (que detienen propagación de puntero) nunca tapan proyecciones durante la creación. En `point` los badges y `stack-selector` siguen funcionando exactamente como hoy.

**Interacción de puntero y teclado en `PaperCanvas.tsx`:**

```ts
// PrimaryGesture ampliado (línea 49)
type PrimaryGesture = {
  pointerId: number;
  startCanvas: CanvasPoint;
  startClientX: number;
  startClientY: number;
  lastClientX: number;
  lastClientY: number;
  viewport: ViewportTransform;
  hitCandidates: HitCandidate[];
  strokeHit: StrokeHitCandidate | null;
  drag: DragState | null;
  marqueeActive: boolean;
};
```

- **Suscripciones y estado local:** `PaperCanvas` se suscribe a `activeTool` y `anchorPointId` del store con `useDocumentStore`, y mantiene `const [hoveredPointId, setHoveredPointId] = useState<EntityId | null>(null)`. Un `useEffect` con dependencia `[activeTool]` ejecuta `setHoveredPointId(null)` al cambiar de herramienta. El `div` contenedor `data-testid="paper-canvas"` añade `onPointerLeave={() => setHoveredPointId(null)}`.
- **`handlePointerDown`:** tras los guardas de botón medio/espacio/pan/pinch/botón no primario, calcula `canvasPoint` y `viewport` (`useEditorStore.getState().viewport`) como hoy. Usa `visualScene.projections` para `const pointHits = hitTestProjections(canvasPoint, viewport, visualScene.projections)` y calcula `strokeHit = useDocumentStore.getState().activeTool === EDITOR_TOOLS.SELECT && pointHits.length === 0 ? (hitTestStrokes(canvasPoint, viewport, visualScene, visiblePaperRect)[0] ?? null) : null`. Guarda `hitCandidates: pointHits` (solo puntos) y `strokeHit` en `primaryRef.current`. Si `activeTool` es `line` o `segment`, llama también a `setStackSelector(null)` por si había un selector abierto. Dependencias de `useCallback`: `[visualScene, visiblePaperRect]`.
- **`handlePointerMove`:** conserva los retornos tempranos de pinch (líneas 529–540) y pan (542–547). Justo antes de `if (gesture?.pointerId !== event.pointerId) return;` (línea 550), calcula `const currentCanvas = getCanvasPoint(element, event.clientX, event.clientY)` y actualiza el hover de creación leyendo `const tool = useDocumentStore.getState().activeTool`: si `tool` es `line` o `segment`, `next = hitTestProjections(currentCanvas, useEditorStore.getState().viewport, visualScene.projections)[0]?.pointId ?? null` y `setHoveredPointId((prev) => (prev === next ? prev : next))`; en otro caso `setHoveredPointId((prev) => (prev === null ? prev : null))`. Esto debe ejecutarse antes del retorno de línea 550 para que funcione sin botón pulsado. Después reutiliza ese `currentCanvas` (sin redeclararlo en la línea 556) y mantiene el resto de la función cambiando únicamente la condición de línea 570 a `if (gesture.hitCandidates.length === 0 && !gesture.strokeHit)` (su interior ya exige `activeTool === SELECT` para iniciar marco). Si se inicia sobre una traza en `select` y se mueve más de `DRAG_THRESHOLD_PX`, ni `marqueeActive` ni `createDragState` arrancan y `updateDragPreview` es no-op porque `gesture.drag` es `null`: no hay marco, no hay arrastre y la selección no cambia. Dependencias de `useCallback`: `[updateDragPreview, visualScene]`.
- **`handlePointerEnd`:** se mantienen intactos los bloques de `gesture.marqueeActive` (623–635), `gesture.drag` (638–647), el guarda de `pointerup`/`element`/`currentCanvas` (649) y `moved > DRAG_THRESHOLD_PX` (656). Justo después de `const editor = useDocumentStore.getState()` y `const toggle = event.shiftKey || event.ctrlKey || event.metaKey` (subiendo `toggle` desde la línea 661) y antes de `if (gesture.hitCandidates.length > 0)`:
  1. Si `editor.activeTool` es `line` o `segment`: calcula `hits = hitTestProjections(currentCanvas, useEditorStore.getState().viewport, visualScene.projections)`. Si `hits.length > 0` llama a `editor.handleCreationPointClick(hits[0].pointId)`. Después hace `return` siempre. Así un clic en papel vacío no hace nada (conserva ancla, selección y documento), no abre selector de pila y el clic en una pila de puntos toma deterministamente `hits[0]`. Si el usuario presionó sobre un punto y arrastró más de 3 px, el bloque anterior de `gesture.drag` ya movió el punto base normalmente y no pasa por aquí.
  2. Si `editor.activeTool === EDITOR_TOOLS.SELECT && gesture.hitCandidates.length === 0 && gesture.strokeHit`: con `toggle` llama a `editor.toggleSelection(gesture.strokeHit.entityId)` y sin `toggle` a `editor.setSelection([gesture.strokeHit.entityId])`, y hace `return`. Esto permite selección mixta de puntos, rectas y segmentos con `Shift`/`Ctrl`/`Meta` (`toggleSelection` y `setSelection` ya ordenan con `orderSelection`).
  3. Resto sin cambios: `gesture.hitCandidates.length > 0` (resolución de pila o `stackSelector`), `editor.activeTool === EDITOR_TOOLS.SELECT` (limpiar selección si `!toggle`) y creación de punto con `pointFromPaperClick` y `editor.createPoint(point)` (solo se alcanza en `point`). Las trazas nunca se arrastran y en `point` se ignoran para crear puntos encima de ellas.
  Dependencias de `useCallback`: `[scene, updateDragPreview, visualScene]`.
- **`handleKeyDown` (listener en `window`):** justo después del bloque `if (event.key === 'Alt')` (línea 362) y antes de `if (isInteractiveTarget(event.target))` se añade `if (useDocumentStore.getState().pendingDelete !== null) { return; }`. Mientras el diálogo modal está abierto, el listener del lienzo ignora `Delete`/`Backspace`, `Ctrl+Z`/`Ctrl+Y`, `Space`, `0`, `+`/`-` y `Escape` (Radix gestiona `Escape` llamando a `onOpenChange(false)` → `cancelDelete()`). El bloque `if (event.key === 'Escape')` (líneas 399–409) queda con esta cadena exacta:
  - `primaryRef.current?.drag` → `event.preventDefault(); cancelPrimaryGesture();`
  - si no, `stackSelector` → `setStackSelector(null)`
  - si no, `useDocumentStore.getState().anchorPointId !== null` → `useDocumentStore.getState().clearAnchorPoint()`
  - si no → `useDocumentStore.getState().setTool(EDITOR_TOOLS.SELECT)`

  En los cuatro casos se ejecuta después `setHoveredPointId(null)` antes del `return`. Los inputs de `InspectorPanel` conservan su propio `Escape` porque `isInteractiveTarget` retorna antes de llegar al bloque de teclado del lienzo. `PaperCanvas` usa Pointer Events en todo momento.

**Inspector en `src/components/InspectorPanel.tsx`:**

```ts
// Valores exactos nuevos (los 5 existentes se conservan idénticos)
const INSPECTOR_TEXT = {
  emptyTitle: 'Sin selección',
  emptyHint: 'Selecciona un punto en el lienzo para editar sus coordenadas.',
  invalidNumber: 'Introduce un número finito.',
  selectionCount: 'puntos seleccionados',
  deleteSelection: 'Borrar selección',
  itemsCount: 'elementos seleccionados',
} as const;

const LINE_KIND_LABELS: Record<LineKind, string> = {
  oblique: 'Oblicua',
  horizontal: 'Horizontal',
  frontal: 'Frontal',
  'parallel-to-ground-line': 'Paralela a LT',
  profile: 'De perfil',
  vertical: 'Vertical',
  'perpendicular-to-vertical-plane': 'De punta (perpendicular a PV)',
};

function formatNumber(value: number): number {
  return Number(value.toFixed(4));
}
```

- **Derivación para lectura:** se calcula `visualDocument = applyDragPreview(document, dragPreview)` para resolver las geometrías de líneas y segmentos durante el arrastre de un punto base, mientras que las etiquetas de puntos base se obtienen con `document.points` (índice estable, sin cambio de orden). Toda geometría procede de `createLine`, `classifyLine`, `getLineTraces`, `createSegment`, `getSegmentLength` y `toPaper`, nunca de cálculos manuales en el componente. Para etiquetas de puntos base se define `basePointLabel(document, id)` como `pointLetter(index).toLowerCase()` si `index = document.points.findIndex(p => p.id === id)` es `>= 0`, y `id` en caso contrario (así nunca se llama a `pointLetter` con `-1`).
- **Ramas mutuamente excluyentes:** el bloque `alertMessage` (`role="alert"`, `data-testid="editor-error"`, líneas 90–98) permanece fuera de las ramas y sin cambios. Debajo se evalúan en orden condiciones exclusivas sobre `selectedIds`:
  1. `selectedIds.length === 0`: bloque vacío actual sin tocar (`Sin selección` y su `emptyHint` literal).
  2. Selección de un único punto (`selectedIds.length === 1` y `selectedIds[0]` existe en `document.points`): bloque actual de `inspector-x`/`inspector-y`/`inspector-z` y `delete-selection` sin cambios (sus `displayed`, `draft` y `commitAxis` siguen usando `point` y `preview` actuales). Al confirmar, `updatePointCoordinates` pasa por `recomputeDependentEntity` y, si colapsa una recta dependiente, `errorMessage` muestra `editor-error` con el texto `DEGENERATE_LINE` y las coordenadas no cambian.
  3. Selección de una única línea (`selectedIds.length === 1` y `selectedIds[0]` está en `visualDocument.lines` o en `document.lines`): panel `<div data-testid="line-inspector" className="mt-3 flex flex-col gap-2 text-sm text-ink">` (o clases equivalentes con tokens) sin ningún `<input>`.
  4. Selección de un único segmento (`selectedIds.length === 1` y está en `visualDocument.segments`): panel `<div data-testid="segment-inspector">` sin ningún `<input>`.
  5. `selectedIds.length > 1`: muestra `<p>` con texto `` `${selectedIds.length} ${allPoints ? INSPECTOR_TEXT.selectionCount : INSPECTOR_TEXT.itemsCount}` `` donde `allPoints = selectedIds.every(id => visualDocument.points.some(p => p.id === id))`, sin `<input>` y con el botón `delete-selection`.
  Las ramas 3, 4 y 5 incluyen también el botón `data-testid="delete-selection"` con `onClick={() => useDocumentStore.getState().deleteSelected()}`, clase `BUTTON_CLASS` y texto `{INSPECTOR_TEXT.deleteSelection}` (como hay como máximo una rama activa, nunca hay dos elementos con ese `data-testid` a la vez).
- **Contenido exacto de `line-inspector`:** se obtiene `entity` de `document.lines` (para `lineIndex` y `pointIds`) y `line` desde `pa`/`pb` resueltos en `visualDocument.points` con `createLine(pa, pb, DEFAULT_EPSILON)`; cuando `line` no es `null` se calculan `classification = classifyLine(line, DEFAULT_EPSILON)` y `traces = getLineTraces(line, DEFAULT_EPSILON)`. Campos:
  - `line-inspector-label`: `<p data-testid="line-inspector-label">` con `lineLabel(lineIndex)` (`lineIndex = document.lines.findIndex(l => l.id === entity.id)`).
  - `line-kind`: `<p data-testid="line-kind">` con `LINE_KIND_LABELS[classifyLine(line, DEFAULT_EPSILON).kind]` cuando `line` no es `null`, y `'—'` cuando es `null` (preview transitorio degenerado durante arrastre).
  - `line-base-points`: `<p data-testid="line-base-points">` con texto `${label0}, ${label1}` a partir de `entity.pointIds` y `basePointLabel`.
  - `line-trace-horizontal`: `<p data-testid="line-trace-horizontal">`. Si `line` es `null`, `'—'`. Si `traces.horizontal.kind === 'point'`, texto `` `(${formatNumber(paper.x)}, ${formatNumber(paper.y)})` `` con `paper = toPaper(trace.point).horizontal`. Si es `'none'`, `'Sin traza: paralela a PH'`. Si es `'contained'`, `'Contenida en PH'`.
  - `line-trace-vertical`: `<p data-testid="line-trace-vertical">`. Si `line` es `null`, `'—'`. Si `traces.vertical.kind === 'point'`, mismo formato de tupla pero con `paper = toPaper(trace.point).vertical`. Si es `'none'`, `'Sin traza: paralela a PV'`. Si es `'contained'`, `'Contenida en PV'`.
  - `line-on-horizontal`: `<p data-testid="line-on-horizontal">` con `'—'` si `line` es `null`, y si no `classification.onHorizontalPlane ? 'Sobre PH' : 'No está sobre PH'`.
  - `line-on-vertical`: `<p data-testid="line-on-vertical">` con `'—'` si `line` es `null`, y si no `classification.onVerticalPlane ? 'Sobre PV' : 'No está sobre PV'`.
- **Contenido exacto de `segment-inspector`:** se resuelven `pa`/`pb` en `visualDocument.points` por `pointIds` y `segment3 = pa && pb ? createSegment(pa, pb) : null`. Campos:
  - `segment-base-points`: `<p data-testid="segment-base-points">` con `${label0}, ${label1}`.
  - `segment-length`: `<p data-testid="segment-length">` con `segment3 ? String(formatNumber(getSegmentLength(segment3))) : '—'`.
  - Cuando `segment3 !== null && getSegmentLength(segment3) <= DEFAULT_EPSILON` se renderiza además `<p data-testid="segment-zero-length">Longitud cero</p>`; si la longitud supera `DEFAULT_EPSILON` ese elemento no existe en el DOM.

**Diálogo de confirmación de borrado en `src/app/App.tsx`:**

```tsx
// Suscripción añadida en App(): const pendingDelete = useDocumentStore((state) => state.pendingDelete);
// Colocado justo antes del </div> final (después de {isNarrow && (...)}), sin condicionar a isNarrow.
<Dialog.Root
  open={pendingDelete !== null}
  onOpenChange={(open) => {
    if (!open) {
      useDocumentStore.getState().cancelDelete();
    }
  }}
>
  <Dialog.Portal>
    <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/30" />
    <Dialog.Content
      data-testid="delete-confirm-dialog"
      className="fixed left-1/2 top-1/2 z-50 flex w-80 -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded border border-border bg-surface p-4 text-ink shadow-lg"
    >
      <Dialog.Title className={TITLE_CLASS}>Confirmar borrado</Dialog.Title>
      {pendingDelete && (
        <Dialog.Description className="text-sm text-ink">
          {`Se borrarán también ${pendingDelete.dependentIds.length} entidades dependientes. Esta acción se puede deshacer.`}
        </Dialog.Description>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          data-testid="delete-confirm-cancel"
          onClick={() => useDocumentStore.getState().cancelDelete()}
          className={BUTTON_CLASS}
        >
          Cancelar
        </button>
        <button
          type="button"
          data-testid="delete-confirm-accept"
          onClick={() => useDocumentStore.getState().confirmDelete()}
          className={BUTTON_CLASS}
        >
          Borrar
        </button>
      </div>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>
```

- **Radix `Dialog` ya instalado:** `import { Dialog } from 'radix-ui'` ya existe en `src/app/App.tsx` línea 2; no hay que añadir dependencias ni imports nuevos salvo `pendingDelete` del store. `BUTTON_CLASS` y `TITLE_CLASS` reutilizan las constantes de líneas 12–14.
- **Guarda de `pendingDelete` en render:** `Dialog.Description` va dentro de `{pendingDelete && (...)}` para que TypeScript estreche el tipo y nunca se lea `.dependentIds` de `null` cuando el diálogo está cerrado.
- **Comportamiento de foco y cierre:** con `open={false}` Radix no monta nada en el portal, por lo que `queryByRole('dialog')` y `queryByTestId('delete-confirm-dialog')` son `null` en reposo (mantiene verde `App.test.tsx:94`). Cancelar por botón, `Escape` (vía `onOpenChange`) o clic fuera llama a `cancelDelete()`, que cierra sin tocar documento, historial ni selección. `Borrar` llama a `confirmDelete()`, que ejecuta todo el borrado en un único comando plano de historial; `Ajustar vista` y demás botones del shell siguen funcionando al cerrarse el modal.

## Plan de implementación

Cada paso es commiteable de forma independiente y deja `npm run typecheck` y los tests unitarios en verde. Las rutas de tests unitarios y de componente son las rutas espejo reales bajo `src/test/` (no bajo `src/domain/` ni `src/features/`). Los E2E solo se ejecutan en el paso donde se indican y en el gate final.

1. **Esquema de documento v3 y migraciones.** En `src/domain/document.ts` cambiar `SCHEMA_VERSION` a `3 as const`, añadir `LineEntity` y `SegmentEntity` (`id` y `pointIds: [EntityId, EntityId]`), fijar `DocumentV2.schemaVersion` en `2`, añadir `DocumentV3` y hacer `type Document = DocumentV3`. Añadir el helper privado `copyPointIds`. Actualizar `createEmptyDocument` (línea 136) y los siete literales de `Document` en `cloneDocument` (176), `applyCreatePoint` (226), `applyDeleteEntity` (380), `applyMovePoint` (563 y 573) y `applySetDependencies` (681) para incluir `lines` y `segments` clonados con `copyPointIds` (en `applyMovePoint` de momento se copian sin remapear `pointIds`, que se hace en el paso 2). No tocar todavía `COMMAND_TYPES` ni `DOMAIN_ERROR_CODES`. En `src/domain/document-schema.ts` añadir `pointIdsSchema`, `lineEntitySchema`, `segmentEntitySchema`, `documentV2Schema`, cambiar `validatePoints` para devolver `boolean` (`false` tras añadir el issue de duplicado), parametrizar `validateDependencies` con `allowedEntityIds` opcional, reescribir `documentSchema` como v3 estricto con las cinco etapas de `superRefine` en orden (importando `createLine` de `./line` y `DEFAULT_EPSILON` de `./point`), ajustar `migrateDocument` para v1→v3 y v2→v3 y mantener `parseDocument` solo para v3. En `src/features/editor/exampleDocument.ts` usar `schemaVersion: SCHEMA_VERSION` con `lines: []` y `segments: []` sin tocar los 7 puntos. Actualizar fixtures: en `src/test/domain/document.test.ts` añadir `lines: [], segments: []` en `docWith` (línea 39) y en los literales `schemaVersion: SCHEMA_VERSION` (líneas 390, 433, 462, 968, 1076, 1114, 1185, 1314, 1343, 1391, 1456, 1502 y 1535, en ambos lados de los `toEqual`); en `src/test/domain/document-schema.test.ts` añadir `lines: [], segments: []` a los literales `Document` de las líneas 29, 58, 74, 113, 128, 139, 150, 159, 170, 179, 190, 202, 220 y 260, cambiar el título de la línea 27 a v3, el título de la línea 258 a `'accepts valid v3 documents'`, la expectativa de la línea 254 a `{ schemaVersion: SCHEMA_VERSION, points: v1.points, lines: [], segments: [], dependencies: [] }` y el título de la línea 244 a `'converts valid v1 documents to v3 with empty lines, segments and dependencies'`; en `src/test/features/editor/paperScene.test.ts` cambiar línea 16 a `toBe(3)` (con `lines` y `segments` `[]`) y líneas 111–115 a un documento v3 con `lines: []` y `segments: []` (manteniendo `.toEqual({ projections: [] })` en línea 116 hasta el paso 4); en `src/test/features/editor/hitTesting.test.ts` línea 94, `src/test/features/editor/documentStore.test.ts` línea 9 y `src/test/components/PaperCanvas.test.tsx` líneas 409 y 715 usar spread `...createEmptyDocument()` (importándolo de `../../domain/document` o `../../../domain/document` según corresponda) en lugar de `schemaVersion: 2`. Añadir en `src/test/domain/document-schema.test.ts` tests de rechazo de v1 y v2 en `parseDocument` (los casos de líneas 89–105 ya fallan por versión o campos que faltan), migración v2→v3 conservando `dependencies` y puntos, migración v1→v3 con arrays vacíos, ida y vuelta `serializeDocument`/`parseDocument` con líneas y segmentos, y reglas `superRefine` (ID duplicado entre colecciones `Duplicate entity id:`, extremo inexistente `Unknown point reference id:`, recta con `pointIds` repetido o coincidente `Degenerate line:`, segmento con extremos iguales aceptado, `entityId` de dependencia en línea/segmento aceptado, `dependsOn` en línea/segmento rechazado con `Unknown dependency id:`, arista de línea a punto duplicada con `Duplicate dependency:` y `Self-dependency:` conservados). Verificación: `npm run test -- src/test/domain/document.test.ts src/test/domain/document-schema.test.ts src/test/features/editor/paperScene.test.ts src/test/features/editor/hitTesting.test.ts src/test/features/editor/documentStore.test.ts src/test/components/PaperCanvas.test.tsx` y `npm run typecheck` terminan con código 0.
2. **Comandos, movimiento, borrado en cascada e inversas en dominio.** En `src/domain/document.ts` añadir `CREATE_LINE`, `CREATE_SEGMENT` y `SET_ENTITY_POINTS` a `COMMAND_TYPES`, `DEGENERATE_LINE` a `DOMAIN_ERROR_CODES`, los tipos `CreateLineCommand`, `CreateSegmentCommand` y `SetEntityPointsCommand` en `PrimitiveCommand`, los helpers `validateCreateLine`/`applyCreateLine`, `validateCreateSegment`/`applyCreateSegment` y `validateSetEntityPoints`/`applySetEntityPoints` con los órdenes de error e inversas del modelo de datos, y los casos correspondientes en `applyCommand` (línea 738) y `clonePrimitiveCommand` (línea 787, incluido `default` exhaustivo). Generalizar búsqueda de entidad a las tres colecciones en `validateSetDependencies` (solo `command.entityId`), `validateDeleteEntity`, `buildRejectInverse`, `applyDeleteEntity` y `propagateChange`. Extender `buildCascadeInverse` para emitir `create-point`, luego `create-line`, luego `create-segment` (cada grupo en orden de su array en `document`, que ya es orden ascendente de `index` original en el estado previo a ese borrado) y después los bloques `set-dependencies` con la fórmula actual sobre `entries`. En `validateMovePoint` añadir el chequeo `DEGENERATE_LINE` tras `NO_OP_COMMAND` y resolución de merge, guardar `lines` y `segments` en `MovePointPlan` (remapeando `source.id`→`target.id` en merge), actualizar `applyMovePoint` para devolverlos y construir la inversa de merge con los `set-entity-points` de líneas modificadas y luego segmentos modificados justo después de `commands[0]` (`create-point`) y antes de los `set-dependencies`. Implementar y exportar `recomputeDependentEntity` con tipo `RecomputeEntity`. No tocar `getAffectedDependents` ni la exigencia `PROPAGATION_REQUIRED`. En `src/test/domain/document.test.ts` actualizar los objetos exactos de líneas 44–50 y 61–71 con las tres claves de comando y `DEGENERATE_LINE`, y añadir tests para: creación con y sin `index`, `DUPLICATE_ID` cruzado, `ENTITY_NOT_FOUND` en extremos, `DEGENERATE_LINE` en `create-line` y `set-entity-points`, segmento `[id, id]` permitido en creación, movimiento y merge, `NO_OP_COMMAND` en `set-entity-points` y en `move-point` antes que `DEGENERATE_LINE`, inversa de `set-entity-points` con `undo`, `move-point` normal y merge degenerando rectas (documento e historial intactos y `relatedIds` con las rectas infractoras), merge que colapsa segmento a `[targetId, targetId]` y su `undo`/`redo` exactos (`toEqual` del documento original, incluyendo líneas que unen `source` con `target` solo si no degeneran tras merge — caso rechazado con `DEGENERATE_LINE`), `set-dependencies` con `entityId` de línea/segmento válido, `dependsOn` de línea/segmento rechazado y ciclo punto-línea imposible o `DEPENDENCY_CYCLE` punto-punto, `delete-entity` `reject` y `cascade` sobre mezcla de puntos, rectas y segmentos (con aristas salientes de líneas hacia puntos) cuyo `applyCommand` de la inversa y `undo`/`redo` restauran el documento exacto, `batch` plano de varios `delete-entity` en cascada con cierres solapados (incluido `point-b` y `line-l` en el mismo `batch` o seleccionados juntos) y `undo` exacto en un paso. En `src/test/domain/document.test.ts` añadir también tests de `executeCommand` con `{ propagate: recomputeDependentEntity }` donde mover punto base recalcula sin entradas extra en `history.past`, `recomputeDependentEntity` directo devuelve `null` comando para punto y segmento y `DEGENERATE_LINE` para recta degenerada en documento construido manualmente, y `PROPAGATION_REQUIRED` sin `propagate` sigue activo (líneas 1389 y 1454 existentes sin cambio). Verificación: `npm run test -- src/test/domain/document.test.ts src/test/domain/document-schema.test.ts` y `npm run typecheck` terminan con código 0.
3. **Store del editor con creación por clics, propagación y borrado confirmado.** En `src/features/editor/documentStore.ts` añadir `LINE` y `SEGMENT` a `EDITOR_TOOLS`, los tipos `PendingDeleteState` y `CascadeDeletePlan` y los campos y métodos de `EditorDocumentState` (`anchorPointId`, `pendingDelete`, `confirmDelete`, `cancelDelete`, `handleCreationPointClick`, `clearAnchorPoint`), exportar `getCascadeDeletePlan`. Actualizar `ERROR_MESSAGES` añadiendo `DEGENERATE_LINE: 'La recta necesita dos puntos no coincidentes; no se ha aplicado el cambio.'` y manteniendo intactas las 9 claves previas. Pasar `{ propagate: recomputeDependentEntity }` en `runCommand` (`executeCommand(document, history, command, { propagate: recomputeDependentEntity })`). Ampliar `orderSelection` al mapa combinado `points`→`lines`→`segments`. Implementar `pruneAnchor` y `toDeleteCommand` (nunca `BATCH` vacío ni `BATCH` de un elemento innecesario, devolviendo el comando único cuando hay uno). Sustituir `buildDeleteCommands` por `getCascadeDeletePlan` (con `onDependents: DEPENDENCY_DELETE_POLICIES.CASCADE` en cada comando y anticadena de raíces efectivas). Actualizar `setTool`, `deleteSelected`, `confirmDelete`, `cancelDelete`, `handleCreationPointClick`, `undo` y `redo` según el modelo de datos (en `undo`/`redo` también `pendingDelete: null`). En los resets parciales `useDocumentStore.setState({...})` añadir `anchorPointId: null` y `pendingDelete: null` en `src/test/components/PaperCanvas.test.tsx` (líneas 65–73), `src/test/components/ToolRail.test.tsx` (líneas 10–18), `src/test/components/InspectorPanel.test.tsx` (líneas 10–20) y `src/test/app/App.test.tsx` (líneas 67–75). En `src/test/features/editor/documentStore.test.ts` actualizar el test de las líneas 203–220 renombrándolo a apertura de confirmación de borrado: con `selectedIds` `['a', 'c']` y única arista `b -> a`, `pendingDelete` queda igual a `{ entityIds: ['a', 'c'], dependentIds: ['b'] }` (`'a'` y `'c'` forman anticadena y `'b'` es dependiente externo), `errorMessage` queda a `null` y documento, historial y selección permanecen intactos. Mantener sin cambios el test de líneas 174–201: con `delete-entity` en cascada de `b` y `c` en `batch` plano, `history.past[0]` sigue siendo `BATCH` de inversas `[create c (index 1), create b (index 1)]` porque `applyBatch` calcula cada inversa sobre el estado intermedio. Actualizar en `src/test/components/InspectorPanel.test.tsx` el test de líneas 173–192 (`'shows an alert and keeps state intact when deletion hits HAS_DEPENDENTS'`) para que al hacer clic en `delete-selection` con `'point-b'` dependiendo de `'point-a'` se abra `pendingDelete` (`entityIds: ['point-a']`, `dependentIds: ['point-b']`), `queryByTestId('editor-error')` sea `null` y documento, historial y selección no cambien (renombrar el test acorde). Añadir en `src/test/features/editor/documentStore.test.ts` tests de: `setTool` resetea `anchorPointId`, `clearAnchorPoint` solo limpia ancla, primer clic en `handleCreationPointClick` fija ancla sin tocar selección ni documento, clic en papel vacío no existe en store (lo filtra UI) y `pointId` inexistente es no-op, clic repetido en ancla la conserva sin `errorMessage` nuevo, segundo clic crea recta o segmento con `pointIds` en orden de clic y dos aristas `set-dependencies` en un único `batch` plano de `history.past` (`past.length` aumenta en 1) dejando `selectedIds: [id]`, `anchorPointId: null` y `activeTool` sin cambiar, segmento creado sobre el mismo punto dos veces seguidas rechaza degeneración solo si aplica (recta entre distintos puntos ya coincidentes en coordenadas devuelve `DEGENERATE_LINE` con mensaje en `ERROR_MESSAGES` y conserva ancla y documento), borrado sin dependientes externos inmediato en un paso de historial (tanto de 1 como de varios elementos) y borrado con dependientes externos que solo se ejecuta en `confirmDelete` (un único `undo()` restaura puntos, rectas, segmentos y aristas originales con `toEqual`) mientras `cancelDelete` no toca nada, raíces efectivas cuando se selecciona a la vez un punto y una recta que depende de él (borra ambos sin `ENTITY_NOT_FOUND` y sin duplicar trabajo), `undo`/`redo` podan `anchorPointId` y `selectedIds` de puntos borrados, `applyDragPreview` conserva `lines` y `segments` por referencia o valor, y `updatePointCoordinates` y `commitDrag` bloqueados por `DEGENERATE_LINE` dejan `document` e `history.past` sin cambios, limpian `dragPreview` en `commitDrag` y fijan `errorMessage` exacto. Verificación: `npm run test -- src/test/features/editor/documentStore.test.ts src/test/components/InspectorPanel.test.tsx src/test/components/ToolRail.test.tsx src/test/components/PaperCanvas.test.tsx src/test/app/App.test.tsx` y `npm run typecheck` terminan con código 0.
4. **Escena de papel, etiquetas, recorte y límites.** En `src/features/editor/paperScene.ts` exportar `lineLabel`, `SceneLine`, `SceneSegment`, `SceneTrace`, `ClippedLineProjection` y `clipLineProjectionToRect`, ampliar `PaperScene` con `lines`, `segments` y `traces`, y actualizar `buildPaperScene` y `getSceneBounds` según el modelo de datos (sin cambiar `SceneProjection` ni `PROJECTION_KINDS`). En `src/test/features/editor/paperScene.test.ts` actualizar la expectativa de línea 116 a `{ projections: [], lines: [], segments: [], traces: [] }` (pasando `createEmptyDocument()`) y la llamada de línea 133 a `getSceneBounds(buildPaperScene(createEmptyDocument()))` o `getSceneBounds({ projections: [], lines: [], segments: [], traces: [] })`. Añadir en `src/test/features/editor/paperScene.test.ts` tests de: `lineLabel` para `0` (`'r'`), `1` (`'s'`), `8` (`'z'`), `9` (`'aa'`) y `RangeError` en `-1` o `1.5`; etiquetas `r` horizontal y `r′` (U+2032) vertical con `key` `${id}:${kind}` y orden `horizontal`, `vertical` en línea oblicua; recta de perfil (mismo `x`, distinta `y` y `z`) emite primero `vertical` y luego `horizontal` con `isProfile: true` en ambas; línea cuya proyección horizontal o vertical colapsa (`kind: 'point'`, p. ej. recta perpendicular a PV que es de punta) emite `SceneLine` con `geometry.kind === 'point'`; numeración estable `r, s, …` según índice en `document.lines`; `segments` emite `horizontal` luego `vertical` con extremos `toPaper` correctos; `traces` solo incluye `kind === 'point'` con `position` igual a `toPaper(trace.point).horizontal` (`Hr`) o `.vertical` (`Vr`) y omite `none` y `contained` (casos de línea paralela a PH, paralela a PV y contenida en PH/PV); documento de prueba con recta cuyos puntos base quedan coincidentes vía `applyDragPreview` omite esa línea de `lines` y `traces` sin lanzar y conserva las demás; `getSceneBounds` ignora extremos de rectas infinitas (que solo pasan por la escena con `geometry.kind === 'line'` dejan bounds determinados por puntos/segmentos/trazas), incluye extremos de segmentos y posiciones de trazas y puntos colapsados, y devuelve `null` en escena totalmente vacía; `clipLineProjectionToRect` recorta recta secante al rectángulo visible en segmento finito dentro del rectángulo (`t0 < t1` finitos y extremos sobre los bordes), devuelve `null` para recta paralela fuera del rectángulo y para dirección nula, y devuelve `{ position }` para `kind: 'point'`. Verificación: `npm run test -- src/test/features/editor/paperScene.test.ts` y `npm run typecheck` terminan con código 0.
5. **Hit-testing de trazos.** En `src/features/editor/hitTesting.ts` añadir `StrokeHitCandidate` y `hitTestStrokes` exportados según el modelo de datos (recorte previo de líneas con `clipLineProjectionToRect`, distancia punto-segmento en píxeles de pantalla tras `worldToScreen`, radio `HIT_TEST_RADIUS_PX` inclusive y orden por `distancePx` y orden de escena). Sin tocar `hitTestProjections` ni `getMarqueeSelection`. Añadir en `src/test/features/editor/hitTesting.test.ts` tests de: acierto justo en el límite de `HIT_TEST_RADIUS_PX` (10 px exactos) y fallo a 10.01 px, proyección lejana de una recta infinita recortada que no produce acierto fuera de `visiblePaperRect` (aunque la recta infinita matemática pase por el punto clicado), distancia al extremo más cercano fuera del segmento de un segmento (distancia al extremo, no a la recta prolongada), proyección colapsada de recta tratada como punto, segmento de longitud cero tratado como punto, orden de resultados por distancia ascendente y desempate con línea antes que segmento y orden de array, `entityType` y `kind` correctos en cada candidato, y `getMarqueeSelection` devolviendo solo IDs de puntos aunque haya líneas y segmentos dentro del marco. Verificación: `npm run test -- src/test/features/editor/hitTesting.test.ts` y `npm run typecheck` terminan con código 0.
6. **Rail de herramientas y renderizado declarativo en el lienzo.** En `src/components/ToolRail.tsx` añadir `Recta` (`line-tool`) y `Segmento` (`segment-tool`) a `ENABLED_TOOLS` y dejar `DISABLED_TOOLS = ['Plano'] as const`. En `src/components/PaperCanvas.tsx` suscribir `activeTool` del store, calcular `visiblePaperRect` con `useMemo` sobre `[canvasSize, viewport]`, usar el `visualScene` ya existente en `PaperCanvas.tsx` (líneas 232–235: `dragPreview ? buildPaperScene(applyDragPreview(document, dragPreview)) : scene`, con lo que `visualScene.lines`, `visualScene.segments` y `visualScene.traces` ya reflejan el arrastre en vivo sin cálculo adicional) y mantener `bounds` (línea 231, calculado sobre `scene` sin preview) sin cambios, y dejar las 12 capas `<g data-layer>` en el orden exacto (`strokes` antes de `projections`, `traces` entre `projections` y `labels`), con los elementos y atributos definidos en el modelo de datos (`line-stroke`, `line-point-projection`, `segment-stroke`, `trace-marker`, `line-label` con `data-line-label`, `trace-label` con `data-trace-label`, `stroke-selection-halo`, orden `vertical` sólida y `horizontal` discontinua `6 4` en perfil, sin `data-projection`, `data-point-id` ni `data-label` en entidades nuevas) y `stack-badges` iterando `stackGroups` solo cuando `activeTool` es `SELECT` o `POINT`. En este paso dejar ya montado el `useState` de `hoveredPointId` (inicial `null`, aún sin eventos que lo cambien) para que el JSX de hover/preview compile sin errores y `handlePointerDown` registre `strokeHit` en `PrimaryGesture` sin cambiar todavía la lógica de `handlePointerMove`/`handlePointerEnd` salvo lo imprescindible para compilar. Actualizar en `src/test/components/ToolRail.test.tsx` el test de líneas 26–40 para comprobar `line-tool` y `segment-tool` habilitados, su `aria-pressed` al activarlos con clic y solo `Plano` deshabilitado con `title="Plano (próximamente)"`. Actualizar en `src/test/app/App.test.tsx` líneas 99–101 para que solo `['Plano']` esté deshabilitado y comprobar `line-tool` y `segment-tool` habilitados. Actualizar en `src/test/components/PaperCanvas.test.tsx` el array de capas de líneas 88–99 y `toHaveLength(10)` de línea 448 al nuevo número 12. Actualizar `EXPECTED_LAYERS` en `tests/e2e/smoke.spec.ts` (líneas 4–15) a las 12 capas en orden (este archivo queda listo para ejecutarse en el paso 9). Añadir en `src/test/components/PaperCanvas.test.tsx` tests de renderizado declarando documentos con rectas y segmentos: capas en orden de 12 y siempre montadas aunque estén vacías, recuento de marcadores de puntos intacto en `EXAMPLE_DOCUMENT` (14 hijos en `projections`, 14 `text[data-label]` en `labels`, 7 `circle[data-projection="horizontal"]`, 7 `polygon[data-projection="vertical"]`), `<line data-testid="line-stroke">` recortadas al rectángulo visible y recalculadas al hacer zoom o pan, `<circle data-testid="line-point-projection">` para proyección de recta de punta, `<line data-testid="segment-stroke">` con extremos en pantalla correctos, recta de perfil con su `line-stroke` vertical continua antes en el DOM que la horizontal con `stroke-dasharray="6 4"` y `data-profile="true"` (usando tokens `var(--color-projection-vertical)` y `var(--color-projection-horizontal)`), etiquetas `r`, `r′` y `Hr`, `Vr` presentes solo en sus planos con `data-testid` y sin `data-label`, marcadores `trace-marker` solo para trazas `point`, ausencia de etiquetas en segmentos, `stroke-selection-halo` al seleccionar línea o segmento, ausencia de `stack-badge` en capa `stack-badges` cuando `activeTool` es `line` o `segment` y presencia cuando es `select` o `point`, y uso exclusivo de tokens CSS (ningún atributo `stroke`/`fill` con valor hexadecimal). Verificación: `npm run test -- src/test/components/PaperCanvas.test.tsx src/test/components/ToolRail.test.tsx src/test/app/App.test.tsx` y `npm run typecheck` terminan con código 0.
7. **Interacción de puntero y teclado en el lienzo.** En `src/components/PaperCanvas.tsx` completar la interacción según el modelo de datos: suscripción a `anchorPointId` y `activeTool`, efecto que limpia `hoveredPointId` al cambiar `activeTool`, `onPointerLeave` en `div[data-testid="paper-canvas"]` que pone `hoveredPointId` a `null`, cálculo de `pointHits` y `strokeHit` en `handlePointerDown` (`strokeHit` solo en `SELECT` y sin `pointHits` y guardado en `primaryRef.current`, `setStackSelector(null)` en herramientas de creación), actualización de `hoveredPointId` en `handlePointerMove` antes del retorno por `pointerId` sin gesto (con `setHoveredPointId` funcional sin bucle de renders), condición de inicio de marco `gesture.hitCandidates.length === 0 && !gesture.strokeHit`, ramas de creación y de selección de trazo al principio de la sección de clic de `handlePointerEnd` (después de drag/marquee y del umbral `DRAG_THRESHOLD_PX`, con `hits[0]` en creación, sin selector de pila y sin tocar selección en clic vacío, y `toggleSelection`/`setSelection` en selección de trazo), y guarda `pendingDelete !== null` más cadena de `Escape` de cuatro niveles en `handleKeyDown` limpiando también `hoveredPointId`. Añadir `onPointerCancel` o limpieza de hover cuando `event.type !== 'pointerup'` en `handlePointerEnd` para que cancelaciones del puntero no dejen preview colgado. En `src/test/components/PaperCanvas.test.tsx` usar los helpers existentes `pointerDown`, `pointerMove`, `pointerUp`, `clickCanvas` y `paperScreen`/`worldToScreen` (líneas ~315–330 y `keyDown` en `window` como en línea 455) para cubrir: clic en marcador de punto dentro de `HIT_TEST_RADIUS_PX` tiene prioridad sobre un trazo que pasa por debajo (en `SELECT` selecciona el punto y no la recta), clic junto a `line-stroke` o `segment-stroke` sin punto cercano selecciona esa entidad con `selectedIds` `[id]` y sin iniciar marco ni arrastre aunque se mueva más de 5 px antes de soltar, `Shift`/`Ctrl`/`Meta`+clic en trazo hace `toggleSelection` mezclando punto y línea/segmento en orden de documento, clic en papel vacío en `SELECT` limpia selección, arrastrar desde trazo no crea marco (`.marquee` inactivo) y arrastrar desde papel vacío crea marco que selecciona solo puntos aunque encierre trazos, en `POINT` un clic sobre una `line-stroke` crea un punto nuevo y no selecciona la línea, herramienta `line` o `segment` hace preview con dos `creation-preview-stroke` al pasar el puntero por un segundo punto distinto del ancla (con `data-kind` horizontal y vertical y tokens de plano) y desaparece al salir del canvas (`pointerleave`) o cambiar de herramienta, dos clics en proyecciones H o V de dos puntos crean la entidad conectada con `selectedIds` `[id]` y herramienta activa conservada, clic sobre el mismo punto ancla no crea nada y mantiene el ancla, clic en papel vacío con ancla pendiente no cambia documento, historial, selección ni `anchorPointId` y no abre `stack-selector`, clic sobre pila de dos puntos coincidentes en papel en herramienta `line` usa `hits[0]` sin abrir `stack-selector`, `stack-badges` visibles en `SELECT` y `POINT` no tapan clics en creación, cadena de `Escape` cancela primero arrastre en curso, después cierra `stack-selector` abierto, después limpia `anchorPointId` manteniendo herramienta `line`, y por último vuelve a `EDITOR_TOOLS.SELECT`, y con `pendingDelete` no nulo `fireEvent.keyDown(window, { key: 'Delete' })`, `Ctrl+z` y `Escape` sobre `window` no borran, no deshacen y no cancelan el ancla ni cierran el estado desde el lienzo (el cierre por `Escape` real del modal se prueba en `App.test.tsx` con Radix montado). Verificación: `npm run test -- src/test/components/PaperCanvas.test.tsx` y `npm run typecheck` terminan con código 0.
8. **Inspector de solo lectura y diálogo modal de borrado.** En `src/components/InspectorPanel.tsx` añadir `itemsCount` a `INSPECTOR_TEXT`, exportar `LINE_KIND_LABELS` (`Record<LineKind, string>`) y `formatNumber` local, calcular `visualDocument = applyDragPreview(document, dragPreview)` con `useMemo` (importando `useMemo` de `react` y `applyDragPreview` del store), y reestructurar las ramas en las cinco ramas mutuamente excluyentes del modelo de datos sin tocar el bloque `editor-error` ni los inputs/borrador de punto único (`commitAxis`, `draft`, `displayed`). Toda la geometría se obtiene con `createLine`, `classifyLine`, `getLineTraces`, `createSegment`, `getSegmentLength` y `toPaper`. En `src/app/App.tsx` montar el `Dialog.Root` de confirmación fuera del condicional `isNarrow` (justo antes del `</div>` raíz final) con el markup y `testid` exactos del modelo de datos. En `src/test/components/InspectorPanel.test.tsx` añadir tests para: recta seleccionada renderiza `line-inspector` sin ningún `input` en el contenedor, con `line-inspector-label` (`'r'`, `'s'` según orden), `line-kind` igual a cada uno de los 7 textos de `LINE_KIND_LABELS` (oblicua, horizontal, frontal, paralela a LT, de perfil, vertical y de punta `De punta (perpendicular a PV)`), `line-base-points` con letras minúsculas (`'a, b'`), trazas `line-trace-horizontal` y `line-trace-vertical` con formato exacto `'(x, y)'` redondeado a 4 decimales en el plano correcto (`toPaper` horizontal vs vertical), `'Sin traza: paralela a PH'`, `'Sin traza: paralela a PV'`, `'Contenida en PH'`, `'Contenida en PV'`, y `line-on-horizontal`/`line-on-vertical` con `'Sobre PH'`, `'No está sobre PH'`, `'Sobre PV'`, `'No está sobre PV'`; segmento seleccionado renderiza `segment-inspector` sin `input` con `segment-base-points`, `segment-length` numérico correcto y `segment-zero-length` (`'Longitud cero'`) únicamente cuando la longitud es `<= DEFAULT_EPSILON`; selección múltiple mixta (punto + línea o línea + segmento) muestra `'2 elementos seleccionados'` sin `input` y con `delete-selection`, mientras que dos puntos muestran `'2 puntos seleccionados'`; punto único sigue mostrando `inspector-x`, `inspector-y` y `inspector-z`; durante `dragPreview` de un punto base el inspector de la recta actualiza tipo/trazas en vivo sin inputs y vuelve al estado consistente; editar `inspector-x` de un punto base hasta hacer coincidir ambos extremos de una recta dependiente muestra `editor-error` con `'La recta necesita dos puntos no coincidentes; no se ha aplicado el cambio.'` y deja el punto y `history.past` sin cambios. En `src/test/app/App.test.tsx` añadir tests montando `<App />` con `render` y `act`/`fireEvent` de `@testing-library/react`: en reposo `queryByTestId('delete-confirm-dialog')` y `queryByRole('dialog')` son `null`; borrar selección con dependientes externos abre `delete-confirm-dialog` (`role="dialog"`), muestra `Dialog.Title` `'Confirmar borrado'` y `Dialog.Description` con el texto exacto `` `Se borrarán también ${n} entidades dependientes. Esta acción se puede deshacer.` `` para `n = 1` y `n = 2`; clic en `delete-confirm-cancel` y tecla `Escape` sobre el diálogo cierran el modal dejando documento, `history.past`, selección y `pendingDelete` como estaban (`pendingDelete` a `null`); clic en `delete-confirm-accept` cierra el modal, borra las raíces efectivas y todos sus dependientes dejando `selectedIds` `[]` y aumentando `history.past` exactamente en 1 entrada, y `undo` posterior (botón `undo-button` o `Control+z`) restaura documento completo (`toEqual` del documento inicial) en un solo paso; mientras el modal está abierto `fireEvent.keyDown(window, { key: 'Delete' })` no borra nada antes de confirmar. Verificación: `npm run test -- src/test/components/InspectorPanel.test.tsx src/test/app/App.test.tsx` y `npm run typecheck` terminan con código 0.
9. **Flujos E2E en Chromium, Firefox y WebKit.** Crear `tests/e2e/lines-and-segments.spec.ts` reutilizando el patrón de helpers de `tests/e2e/points.spec.ts` (`paperScale` y `paperToScreen` de líneas 6–40 calculados desde `g[data-layer="reference"] line` `x1` y `g[data-layer="ground-line"] line` `y1`, selector de marcadores `g[data-layer="projections"] [data-point-id="..."][data-projection="..."]`, y colectores de errores de `page.on('console', ...)` tipo `error` y `page.on('pageerror')` verificados en `afterEach` como en líneas 117–134). En `tests/e2e/points.spec.ts` verificar que sus selectores y flujos siguen pasando sin cambios (sus aserciones sobre capas usan selectores por nombre de capa `projections` y atributos `data-point-id` reservados a puntos). Cubrir en `tests/e2e/lines-and-segments.spec.ts` con pruebas independientes que parten del estado inicial y usan las posiciones de papel H `(x, y)` reales de `EXAMPLE_DOCUMENT` (`point-a` H `(2, 3)` y V `(2, -2)`, `point-b` H `(-2, -2)` y V `(-2, -3)`, `point-e` H `(0, 0)`, `point-f` H `(-1, 0)` y V `(-1, -2)`, `point-g` H `(3, 2)` sin moverlo para no alterar la referencia de `paperScale`): rail con `line-tool` y `segment-tool` habilitados y `Plano` deshabilitado; creación de recta entre `point-a` y `point-d` con dos clics en sus proyecciones H mostrando dos `creation-preview-stroke` tras el hover previo al segundo clic y generando exactamente dos `line-stroke` (`r` y `r′`), etiquetas `line-label` `'r'` y `'r′'` y selección automática en `line-inspector`; clic en papel vacío con ancla pendiente no crea entidades ni borra ancla, primer `Escape` cancela ancla (un clic posterior en otro punto vuelve a fijar ancla sin crear todavía) y segundo `Escape` sin ancla activa `select-tool` con `aria-pressed="true"`; creación de segmento entre `point-a` y `point-d` con `segment-tool` produce exactamente dos `segment-stroke` y ningún `line-label` nuevo; recta de perfil creada fijando antes `inspector-x` de `point-b` a `2` (queda en `(2, -2, 3)`, mismo `x` que `point-a` y distinta `y` y `z`) y luego creando la recta entre `point-a` y `point-b` muestra las dos `line-stroke` con `data-profile="true"`, vertical continua antes en DOM que horizontal con `stroke-dasharray="6 4"`, `line-kind` `'De perfil'` y etiquetas `r`/`r′`; recta entre `point-f` `(-1, 0, 2)` y `point-a` `(2, 3, 2)` (paralela a PH) muestra `line-trace-horizontal` `'Sin traza: paralela a PH'`, ningún `trace-marker` con `data-trace="horizontal"` y `trace-marker`/`trace-label` vertical `Vr` en papel V `(-1, -2)`; recta entre `point-e` `(0, 0, 0)` y `point-g` `(3, 2, 0)` (contenida en PH) muestra `line-trace-horizontal` `'Contenida en PH'` y ningún `trace-marker` horizontal; numeración `r`, `s` al crear dos rectas; selección por clic sobre un punto interior de `line-stroke` alejado de los marcadores, prioridad del clic en marcador de punto sobre un trazo que pasa por él, `Shift`+clic mezclando punto y segmento mostrando `'2 elementos seleccionados'`, y marco desde papel vacío seleccionando solo puntos; arrastrar `point-a` desde su marcador H a otra posición actualiza en vivo `x1`/`y1`/`x2`/`y2` de `line-stroke` y al soltar persiste el cambio verificable con un único `Control+z` que restaura posiciones; en una recta entre `point-a` `(2, 3, 2)` y `point-b`, editar `point-b` por inspector primero `inspector-y` a `3` e `inspector-z` a `2` (cambios válidos) y después `inspector-x` a `2` muestra `editor-error` con texto exacto `'La recta necesita dos puntos no coincidentes; no se ha aplicado el cambio.'`, conserva `x` de `point-b` en `-2` y hace que un único `Control+z` solo deshaga el último cambio válido (`inspector-z`) y no el intento fallido; en un documento con solo un segmento entre `point-a` y `point-b`, repetir esa secuencia hasta igualar también `x = 2` permite la coincidencia y el inspector del segmento muestra `segment-zero-length` con `'Longitud cero'`; inspector de recta y de segmento no contiene ningún `input` y muestra los textos de tipo, puntos base y longitud; borrar `point-a` siendo base de una recta y un segmento que dependen de él abre `delete-confirm-dialog` con el recuento exacto de entidades dependientes externas en `Dialog.Description`, `delete-confirm-cancel` cierra sin borrar nada, volver a abrir y `delete-confirm-accept` borra el punto y esas dependencias en un único paso dejando `Control+z` como restauración completa de marcadores de puntos, `line-stroke` y `segment-stroke` en un solo `Control+z`; botones `undo-button` y `redo-button` también deshacen y rehacen creación y borrado. Ejecutar en Chromium, Firefox y WebKit (proyectos configurados en `playwright.config.ts`), asegurando antes los navegadores locales con `npx playwright install chromium firefox webkit` si no están instalados. Verificación: `npm run build` y `npx playwright test tests/e2e/lines-and-segments.spec.ts tests/e2e/points.spec.ts tests/e2e/smoke.spec.ts` terminan con código 0.
10. **Cierre documental de fase (solo en la implementación de F7).** Actualizar únicamente en este paso de la fase de implementación, nunca durante la redacción de esta spec: en `README.md` la línea de estado (`> **Estado:**`) a `> **Estado:** Hito 1 completado (F0-F5) y Hito 2 en curso (F6 y F7 implementadas). Siguiente: F8 - planos y relaciones (dominio).`; en `AGENTS.md` la viñeta `- **Estado:**` a `- **Estado:** F0-F7 implementadas (Hito 1 completado, Hito 2 en curso); siguiente: F8.`; en `docs/ROADMAP.md` la línea 5 de estado a `> **Estado:** F0-F7 implementadas (Hito 1 completado, Hito 2 en curso). Siguiente: F8 — Planos y relaciones (dominio).`, la fila de Hito 2 de la tabla (línea 12) a `En curso (F8)` y tras el encabezado `### Fase 7 — Herramientas de rectas y segmentos` (línea 166) añadir bloque de estado `> **Estado:** Completada ([SPEC 07](../specs/07-herramientas-rectas-y-segmentos.md)).` siguiendo el formato de F6 (líneas 152–155); en `docs/DECISIONS.md` añadir entrada `## 2026-12-29 — Rectas y segmentos por referencia y propagación validada` (o fecha de cierre real) con campos `- **Decisión:**`, `- **Motivo:**` y `- **Consecuencia:**` que recojan persistencia solo de `pointIds`, migraciones v1/v2→v3, validación `DEGENERATE_LINE` vía `recomputeDependentEntity` sin geometría cacheada y borrado en cascada con anticadena de raíces efectivas y confirmación modal; en `docs/ARCHITECTURE.md` actualizar la sección `Documento .dihedral` (líneas 153–159) al formato real v3 (`schemaVersion`, `points`, `lines`, `segments`, `dependencies` con Zod y migraciones desde v1 y v2) y ampliar `Dependencias` y `Comandos e historial` (líneas 96–128) con `dependsOn` limitado a puntos, `set-entity-points` en inversas de merge y cambio de extremos, `recomputeDependentEntity` como validador sin comandos extra, borrado en cascada atómico e inversas por colección; en `specs/07-herramientas-rectas-y-segmentos.md` cambiar `> **Status:** Draft` por `> **Status:** Implemented` y marcar todos los `- [ ]` de `## Criterios de aceptación` como `- [x]` únicamente si están verificados. Verificación: `npm run lint` termina con código 0 (Prettier ignora `*.md` vía `.prettierignore`, pero ESLint y el resto de comprobaciones siguen pasando) y `git diff --stat` solo muestra los archivos documentales de este paso.
11. **Gate final de calidad.** Ejecutar la batería completa de verificación estática, unitaria, de build y E2E multiproyecto del repositorio (sin filtrar archivos ni proyectos de navegador). Como `npm run test:e2e` ejecuta `npm run build && playwright test` sobre los proyectos `chromium`, `firefox` y `webkit` definidos en `playwright.config.ts` sirviendo el build en `http://127.0.0.1:4173`, no es necesario lanzar `vite preview` manualmente; si faltan binarios de navegador en local instalarlos previamente con `npx playwright install chromium firefox webkit`. Verificación: `npm run check` termina con código 0 y `npm run test:e2e` termina con código 0, ambos en la misma rama sin cambios pendientes sin commitear salvo los propios del PR.

## Criterios de aceptación

- [x] `Document` es `DocumentV3` con `schemaVersion` `3`, `points`, `lines`, `segments` y `dependencies`, `DocumentV1` y `DocumentV2` siguen exportados con sus literales `1` y `2`, y `createEmptyDocument()` devuelve las cuatro colecciones vacías.
- [x] `parseDocument` acepta únicamente documentos v3 válidos según el esquema Zod estricto y rechaza documentos v1, v2, con claves extra o sin `lines`/`segments` con código `INVALID_DOCUMENT`.
- [x] `migrateDocument` convierte documentos v1 a v3 con `lines: []`, `segments: []` y `dependencies: []`, y documentos v2 a v3 conservando `points` y `dependencies`, y rechaza versiones no soportadas con `INVALID_DOCUMENT`.
- [x] Los documentos v3 con `id` repetido entre `points`, `lines` o `segments`, extremos `pointIds` que no existen en `points`, rectas con `pointIds` iguales o puntos coincidentes a `DEFAULT_EPSILON`, o aristas `dependsOn` que apuntan a líneas o segmentos son rechazados por `documentSchema`, mientras que los segmentos con extremos coincidentes son aceptados.
- [x] `EXAMPLE_DOCUMENT` tiene `schemaVersion` 3, los mismos 7 puntos con sus IDs y coordenadas originales, y `lines`, `segments` y `dependencies` vacíos.
- [x] `create-line` y `create-segment` insertan entidades con referencias `pointIds` válidas, respetan `index` opcional, no crean aristas por sí mismos y su inversa `delete-entity` restaura el estado previo.
- [x] `set-entity-points` solo modifica el `pointIds` de una línea o segmento existente, rechaza puntos como `entityId` con `ENTITY_NOT_FOUND`, rechaza rectas degeneradas con `DEGENERATE_LINE`, devuelve `NO_OP_COMMAND` si la tupla no cambia y su inversa restaura la tupla anterior.
- [x] Crear una recta o segmento desde el store usa un único `batch` plano de `create-line`/`create-segment` y `set-dependencies` con `dependsOn: [anchorPointId, pointId]`, de modo que `undo` elimina la entidad y sus aristas en un paso y `redo` las restituye en un paso.
- [x] Ninguna colección devuelta por `applyCommand` o `undo`/`redo` pierde `lines` o `segments` ni comparte referencias de tuplas `pointIds` mutables con el documento de entrada.
- [x] `move-point` (normal y merge) rechaza de forma atómica con `DEGENERATE_LINE` cualquier destino que haga coincidentes a `DEFAULT_EPSILON` los dos extremos de una recta referenciante, dejando `document` e `history` sin cambios, mientras permite que un segmento quede con longitud cero.
- [x] El merge de un punto base en otro reemplaza `source.id` por `target.id` dentro de `pointIds` de líneas y segmentos, añade en su inversa de `batch` los `set-entity-points` correspondientes tras `create-point` y antes de `set-dependencies`, y `undo`/`redo` restauran exactamente el documento original.
- [x] `set-dependencies` acepta `entityId` de puntos, líneas o segmentos existentes, exige `dependsOn` exclusivamente de puntos existentes, impide ciclos con `DEPENDENCY_CYCLE` y restaura el bloque previo al deshacer.
- [x] `delete-entity` con política `reject` y `cascade` funciona sobre puntos, líneas y segmentos, y sus inversas (`buildRejectInverse` y `buildCascadeInverse`) restauran arrays completos en su `index` original y todas las aristas borradas al aplicar `undo` en secuencias simples y en `batch` planos de varios borrados.
- [x] `recomputeDependentEntity` devuelve `null` comando válido para puntos y segmentos y valida rectas devolviendo `DEGENERATE_LINE` si degeneran, y al pasarse como `propagate` en `executeCommand` un `move-point` con dependientes no añade comandos extra a `history.past` y `undo`/`redo` restauran exactamente el documento.
- [x] Las herramientas `line` y `segment` aparecen habilitadas en `ToolRail` como `line-tool` («Recta») y `segment-tool` («Segmento»), y solo `Plano` permanece deshabilitado con su título «Plano (próximamente)».
- [x] El store gestiona `anchorPointId` de modo que el primer clic en un punto válido en herramienta `line` o `segment` fija el ancla, un clic en el mismo punto la conserva sin crear, un segundo punto distinto crea la entidad y la selecciona dejando ancla a `null` y herramienta activa, `setTool` resetea el ancla y `handleCreationPointClick` fuera de esas herramientas es no-op.
- [x] La selección múltiple admite mezcla de puntos, líneas y segmentos ordenada según `points`, luego `lines`, luego `segments`, y `undo`/`redo` y el borrado podan `selectedIds` y `anchorPointId` para que solo referencien puntos o entidades existentes.
- [x] `deleteSelected` ejecuta el borrado inmediato en un único paso de historial cuando no hay dependientes fuera de la selección, y cuando los hay abre confirmación rellenando `pendingDelete` con la anticadena de raíces efectivas y los dependientes externos ordenados sin modificar documento, historial ni selección.
- [x] `confirmDelete` ejecuta el borrado en cascada de esas raíces en un único paso de `history` dejando `pendingDelete` y `selectedIds` a `[]`, y un único `undo` restaura todos los puntos, líneas, segmentos y dependencias borrados; `cancelDelete` cierra dejando todo intacto.
- [x] `buildPaperScene` produce para cada recta no degenerada dos `SceneLine` (orden `horizontal` y luego `vertical` en general, y `vertical` antes que `horizontal` con `isProfile: true` en rectas de perfil) con etiquetas `baseLabel` y `baseLabel + '′'` basadas en `lineLabel` (`r`, `s`, …, `z`, `aa`), y omite sin lanzar líneas transitoriamente degeneradas durante `applyDragPreview`.
- [x] `buildPaperScene` produce `segments` (`horizontal` y luego `vertical`) y `traces` únicamente para trazas `kind === 'point'` posicionadas en su plano (`toPaper(...).horizontal` para `Hr` y `toPaper(...).vertical` para `Vr`), y `getSceneBounds` incluye puntos, segmentos, trazas y proyecciones colapsadas de recta pero nunca la extensión infinita de una recta.
- [x] `clipLineProjectionToRect` recorta rectas infinitas al rectángulo visible con Liang–Barsky (devolviendo `null` si no lo intersectan o tienen dirección nula y `{ position }` si `kind === 'point'`), y las líneas del lienzo se recalculan al cambiar zoom, paneo o tamaño del canvas.
- [x] `hitTestStrokes` devuelve candidatos de líneas recortadas y segmentos dentro de `HIT_TEST_RADIUS_PX` (10 px) en coordenadas de pantalla ordenados por distancia y orden de escena, y `hitTestProjections` y `getMarqueeSelection` siguen funcionando solo sobre puntos sin cambios de comportamiento.
- [x] El lienzo monta siempre las 12 capas `data-layer` en el orden exacto `paper`, `grid`, `reference`, `ground-line`, `snap-guides`, `strokes`, `projections`, `traces`, `labels`, `selection`, `marquee`, `stack-badges`, y conserva intactos los selectores de puntos (`data-point-id`, `data-projection`, `data-label` solo en puntos) y sus recuentos en `EXAMPLE_DOCUMENT`.
- [x] Las proyecciones de rectas infinitas se pintan como trazos recortados en tokens de plano (sólidas salvo la horizontal de perfil discontinua `6 4` pintada tras la vertical), las proyecciones colapsadas como círculo, los segmentos como trazos de ancho 2 sin etiqueta, las trazas `point` como marcador más etiqueta `Hr`/`Vr` solo en su plano, y la selección de trazos muestra su halo propio sin `data-projection`.
- [x] El preview de creación muestra dos trazos discontinuos H y V y realce del punto bajo el cursor cuando hay herramienta de creación, ancla y `hoveredPointId` distinto del ancla, y desaparece al salir el puntero del lienzo o cambiar de herramienta; `stack-badges` solo renderiza badges en herramientas `SELECT` y `POINT`.
- [x] En `SELECT` el clic selecciona trazo solo si no hay marcador de punto dentro del radio de puntos, `Shift`/`Ctrl`/`Meta` alterna selección mixta, el marco nunca arranca sobre un trazo y solo selecciona puntos, y en `POINT` se crean puntos sin seleccionar trazos.
- [x] En herramientas `line` y `segment` un clic sin arrastre sobre un marcador de punto llama a creación con `hits[0]` sin abrir `stack-selector`, y un clic en papel vacío no modifica documento, historial, selección ni ancla.
- [x] La cadena de `Escape` en el lienzo cancela en orden arrastre activo, selector de pila abierto, `anchorPointId` pendiente y vuelta a herramienta `SELECT`; con `pendingDelete` abierto los atajos globales del lienzo quedan bloqueados.
- [x] El inspector muestra inputs de coordenadas únicamente para un único punto seleccionado, paneles de solo lectura sin `input` (`line-inspector` y `segment-inspector`) para recta y segmento individuales, y conteo `N puntos seleccionados` solo si todos son puntos o `N elementos seleccionados` en selección múltiple mixta, con botón `delete-selection` en todas las ramas no vacías y `editor-error` siempre visible fuera de las ramas.
- [x] `line-inspector` muestra etiqueta `lineLabel`, tipo en español según los siete valores exactos de `LINE_KIND_LABELS`, etiquetas de puntos base, textos de traza en su plano (`(x, y)` con 4 decimales máximo, `Sin traza: paralela a PH/PV`, `Contenida en PH/PV`) y pertenencia a PH/PV; `segment-inspector` muestra puntos base, longitud derivada y `Longitud cero` solo cuando la longitud es `<= DEFAULT_EPSILON`.
- [x] El diálogo modal de confirmación en `App.tsx` se monta en escritorio y en layout estrecho, permanece desmontado en reposo, muestra `Confirmar borrado` y el recuento exacto de dependientes externos, cancela con `Cancelar`, `Escape` o clic fuera dejando todo intacto, y confirma con `Borrar` en un solo paso deshacible, sin dependencias npm nuevas ni colores hex en el código.
- [x] Los tests unitarios y de componente nuevos y actualizados viven en sus rutas espejo bajo `src/test/`, la nueva suite `tests/e2e/lines-and-segments.spec.ts` pasa junto a `smoke.spec.ts` y `points.spec.ts` en Chromium, Firefox y WebKit, `npm run check` y `npm run test:e2e` salen con código 0, y la documentación de cierre solo se modifica en el paso 10.

## Decisiones tomadas y descartadas

- **Sí: persistir solo referencias `pointIds` en líneas y segmentos.** Guardar geometría derivada duplicaría la verdad geométrica y obligaría a sincronizar proyecciones, violando la frontera del dominio.
- **No: almacenar `Line3`, `Segment3` o proyecciones 2D cacheadas en el documento.** Las proyecciones y longitudes se derivan siempre de los puntos actuales mediante `src/domain/line.ts` y `src/domain/segment.ts`.
- **Sí: subir `schemaVersion` a 3 con migraciones deterministas desde v1 y v2.** Mantiene compatibilidad hacia atrás del formato `.dihedral` sin romper `parseDocument` estricto para el formato vigente.
- **No: aceptar documentos v1 o v2 directamente en `parseDocument` sin migrar.** `parseDocument` valida exclusivamente v3 y quien abre versiones antiguas llama antes a `migrateDocument`.
- **Sí: crear rectas y segmentos únicamente a partir de puntos existentes con dos clics.** Es la práctica estándar en dibujo diédrico y evita puntos implícitos no deseados al fallar un clic.
- **No: crear puntos nuevos al hacer clic en papel vacío durante una herramienta de creación.** El clic en vacío se ignora conservando ancla, selección y documento.
- **Sí: exigir `pointIds[0] !== pointIds[1]` y `createLine` no nulo para rectas, permitiendo extremos iguales en segmentos.** Las rectas degeneradas no definen proyecciones útiles y los segmentos de longitud cero sí tienen significado en construcciones intermedias.
- **No: bloquear la longitud cero de segmentos.** Un segmento puede colapsar transitoriamente al mover o fusionar puntos base sin invalidar el documento.
- **Sí: validar la no degeneración de rectas en `move-point` y en `recomputeDependentEntity` devolviendo comandos `null`.** Se aprovecha el pipeline existente de propagación para detener errores de forma atómica sin cachear geometría ni insertar comandos vacíos en el historial.
- **No: propagar movimientos reescribiendo entidades dependientes con comandos de coordenadas derivadas.** Las líneas y segmentos ya dependen de puntos y se recalculan solos; propagar escrituras duplicaría estado y ensuciaría `history`.
- **Sí: emitir la proyección vertical de perfil antes que la horizontal discontinua.** Ambas comparten `x = through.x` en papel y el orden de pintado SVG permite leer la discontinua sobre la continua con trazos visibles en los huecos.
- **No: desplazar artificialmente una de las dos proyecciones de perfil para que no se solapen.** Alteraría la posición proyectiva verdadera sobre la línea de tierra.
- **Sí: dibujar trazas solo cuando `kind === 'point'` y en el plano al que pertenecen (`Hr` en PH, `Vr` en PV).** Las trazas `none` y `contained` no tienen un punto único representable sin ambigüedad y se muestran con texto exacto en el inspector.
- **No: pintar trazas `contained` a lo largo de toda la línea de tierra ni marcar `none` en el infinito.** Saturaría el papel con marcas sin significado puntual.
- **Sí: reservar `data-projection`, `data-point-id` y `data-label` exclusivamente a puntos y usar atributos propios (`data-line-id`, `data-segment-id`, `data-kind`, `data-line-label`, `data-trace-label`) en entidades derivadas.** Mantiene verdes los tests y selectores E2E existentes de F4 y F5 sin ambigüedad de conteo.
- **No: reutilizar `data-projection` o `data-point-id` en trazos o etiquetas de recta.** Rompería los conteos de marcadores y etiquetas de punto y mezclaría entidades de distinta naturaleza en `querySelectorAll`.
- **Sí: priorizar siempre el marcador de punto sobre cualquier trazo dentro del radio de hit-testing.** Los puntos son la referencia de construcción y deben poder seleccionarse y pulsarse aunque coincidan sobre una proyección.
- **No: abrir selector de pila o pop-up de candidatos para trazos ni durante la creación.** Añadiría fricción y estados modales a cada clic de construcción; en creación se usa `hits[0]` determinista.
- **Sí: ocultar los elementos de `stack-badges` en herramientas `line` y `segment` manteniendo montado el `<g data-layer="stack-badges">`.** Así los badges no capturan clics destinados a proyecciones y el contrato de 12 capas se cumple siempre.
- **Sí: editar rectas y segmentos únicamente moviendo sus puntos base y mostrando su inspector en solo lectura.** Mantiene una única fuente de edición coherente con las dependencias y evita editar coordenadas derivadas que no se almacenan.
- **No: permitir arrastrar trazos directamente ni editar `pointIds` desde el inspector en esta fase.** Requeriría reglas de resolución de puntos base fuera del alcance de F7.
- **Sí: usar `collision: 'keep-both'` en todos los arrastres y movimientos desde el store.** La interfaz de F7 no ofrece UI de elección de colisión; el dominio mantiene `merge` implementado y testeado para futuras specs y para las inversas de historial.
- **Sí: borrar con dependientes externos mediante diálogo modal y `batch` plano de `delete-entity` en cascada sobre la anticadena de raíces efectivas.** Garantiza que ningún subcomando posterior reciba `ENTITY_NOT_FOUND` por haber sido borrado por otro y que un único `undo` revierta todo.
- **No: ejecutar borrados con `cascade` sin confirmación cuando hay dependientes externos ni devolver `HAS_DEPENDENTS` como callejón sin salida desde la UI.** El usuario necesita saber cuántas entidades arrastra y poder confirmar o cancelar la operación.
- **No: emitir nunca `batch` vacíos ni envolver en `batch` un único comando en helpers nuevos.** Un `batch` vacío falla validación en `applyCommand` y envolver de más introduce inversas innecesarias.
- **Sí: etiquetar líneas desde `r` en adelante con `pointLetter(17 + index).toLowerCase()`.** Evita colisiones con las letras de puntos `a`…`q` habituales y mantiene el alfabeto clásico de diédrico (`r`, `s`, `t`).
- **No: guardar la etiqueta como campo mutable de la entidad.** Derivarla del índice en `document.lines` evita desincronización al borrar o deshacer, aunque implique renumerar líneas posteriores.
- **Sí: reutilizar `Dialog` de `radix-ui` y los tokens CSS ya definidos.** No añade dependencias nuevas y respeta accesibilidad de foco, `Escape` y temas existentes.
- **No: introducir colores hex nuevos ni tocar `src/styles/index.css`.** Los tokens `var(--color-...)` y clases Tailwind del proyecto ya cubren todos los estados necesarios.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Olvidar copiar `lines` o `segments` en alguno de los literales `Document` de `apply*` y perder entidades en silencio tras un comando. | Exigir `DocumentV3` estricto en TypeScript (obliga a las propiedades), centralizar `copyPointIds` y añadir tests que comparan `document` completo tras cada comando e `undo`/`redo`. |
| Inversas de borrado en cascada múltiple o de merge que fallan por `index` o `ENTITY_NOT_FOUND` al aplicarse en orden inverso. | Apoyarse en el orden de `applyBatch` (cada inversa se calcula sobre el estado intermedio en que se ejecuta), emitir restauraciones por colección en orden ascendente de índice antes de aristas `set-dependencies`, y probar `undo`/`redo` con `toEqual` sobre cierres solapados y mezclas de tres colecciones. |
| `batch` vacío en borrado o `NO_OP_COMMAND` en `set-dependencies` de inversa que convierta una cancelación en error visible. | Filtrar raíces efectivas con anticadena, convertir listas de comandos mediante `toDeleteCommand` que nunca emite `batch` vacío, y comprobar que los bloques `dependsOn` restaurados son siempre no vacíos. |
| Diferencias sutiles de redondeo al comparar `pointIds` iguales en segmentos tras `move-point` por 4 decimales en inspector o `toFixed`. | La comparación de `NO_OP_COMMAND` es por igualdad exacta de IDs de punto en `pointIds` y la degeneración de rectas usa `DEFAULT_EPSILON` en `createLine` con tolerancia explícita; los inputs numéricos pasan por el dominio sin truncar antes de validar. |
| Romper tests existentes de `PaperCanvas` o E2E por selectores compartidos (`data-projection`, `data-label`, conteo de capas o badges que interceptan clics). | Reservar atributos de punto solo a puntos, dar capas propias a trazos y trazas, mantener los 12 `data-layer` estáticos y ocultar badges en `line`/`segment`, con actualización explícita de `smoke.spec.ts` y de las suites afectadas en el paso correspondiente. |
| Proyecciones infinitas muy largas degradan rendimiento o estropean `fitView` (`Ajustar vista` y tecla `0`). | Recortar con Liang–Barsky al `visiblePaperRect` antes de pintar o hacer hit-test y excluir toda proyección de recta no colapsada de `getSceneBounds`. |
| Preview transitorio durante arrastre hace que una recta pase por dos puntos coincidentes y `buildPaperScene` o el inspector lancen al recibir `createLine === null`. | Omitir esa recta y sus trazas en `buildPaperScene` sin lanzar y renderizar `'—'` en los campos geométricos del inspector cuando `createLine` devuelve `null`, manteniendo `line-base-points` y `delete-selection`. |
| El listener global de teclado del lienzo intercepta `Escape` o `Delete` mientras el modal de Radix está abierto y cierra estados o borra dos veces. | Guarda temprana `pendingDelete !== null` antes de `isInteractiveTarget` en `handleKeyDown` y delegación del `Escape` del modal exclusivamente a `onOpenChange` de Radix, probado en `App.test.tsx` y E2E. |
| La numeración de etiquetas `r, s…` salta si `buildPaperScene` omite una recta durante preview de arrastre y usa el índice del array filtrado. | Calcular `lineLabel(lineIndex)` con el índice original de la entidad en `document.lines` antes de cualquier omisión por degeneración transitoria. |
| Dependencia circular en imports si `paperScene.ts` importa de `documentStore.ts` y `documentStore.ts` importa `ProjectionKind` de `paperScene.ts`. | Mantener `paperScene.ts` importando solo tipos y funciones de `src/domain/` y conservar en `documentStore.ts` su `import type { ProjectionKind } from './paperScene'` (que se borra en compilación); `PaperCanvas.tsx` y `InspectorPanel.tsx` son quienes combinan store y `paperScene`. |

## Qué **no** entra en esta especificación

- Crear rectas o segmentos haciendo clic en papel vacío, por coordenadas numéricas iniciales de extremos inexistentes ni por ecuación.
- Arrastrar directamente rectas o segmentos en el lienzo, fusionar puntos desde UI (`collision: 'merge'` solo existe en dominio) ni cambiar `pointIds` desde el inspector.
- Selector de pila para trazos o resaltado de múltiples candidatos superpuestos al crear.
- Representación en papel de trazas `none` o `contained` fuera de los textos del inspector.
- Planos (`PlaneEntity`), herramienta Plano, trazas de planos, pertenencias punto-plano y recta-plano y paralelismo/perpendicularidad entre entidades (F8-F9).
- Escena 3D real, Three.js, React Three Fiber, plegado de planos y sincronización 3D (F11; `Preview3DPanel.tsx` sigue placeholder).
- Capas configurables por el usuario, visibilidad/bloqueo por capa, estilos personalizados, renombrado manual de etiquetas ni guías de construcción nuevas (F10).
- Apertura, guardado en disco o IndexedDB, autoguardado, diálogos de archivo y recuperación de `.dihedral` desde la UI (F12); F7 solo entrega el esquema v3 y `migrateDocument`.
- Exportación SVG/PNG/PDF (F13), empaquetado Tauri (F14), temas adicionales y panel de ayuda completo de atajos (F15), rendimiento a gran escala y QA de release (F16).
- Nuevas funciones geométricas en `src/domain/line.ts`, `src/domain/segment.ts` o `src/domain/point.ts`, ni dependencias npm nuevas, ni cambios en `src/domain/dependencies.ts`.

Cada uno de esos puntos, si aplica, va en su propia spec o fase.
