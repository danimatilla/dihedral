# SPEC 04 — Fase 3: dependencias (dominio)

> **Status:** Implemented
> **Depends on:** SPEC 03
> **Date:** 2026-12-22
> **Objective:** Ampliar el dominio con un documento v2 que registre dependencias entre entidades, impida ciclos, propague cambios en orden topológico y borre o reasigne dependientes de forma atómica y reversible.

## Por qué existe esta especificación

F2 dejó un documento v1 con puntos y comandos sin dependencias. F3 introduce el grafo que F6-F9 usarán para rectas, segmentos y planos, y fija desde ahora cómo se registran aristas, cómo se propaga un cambio, cómo se borra con dependientes y cómo se conserva la reversibilidad en un único paso de historial. Las decisiones sobre schema v2, `batch` y reasignación en merge evitan rehacer el modelo cuando lleguen las entidades geométricas reales.

## Alcance

**Dentro:**

- Documento v2 en `src/domain/document.ts`: `schemaVersion: 2`, `points` y `dependencies` como aristas planas `{ entityId, dependsOn }`.
- Motor puro de dependencias en `src/domain/dependencies.ts`: validación de grafo, detección de ciclos, dependientes transitivos y orden de propagación topológico determinista.
- Comando `set-dependencies` para registrar o reemplazar las dependencias directas de una entidad.
- Comando `delete-entity` con `onDependents: 'reject' (por defecto) | 'cascade'` en sustitución de `delete-point`.
- Reasignación de dependencias en `move-point` con `collision: 'merge'`: las aristas que apuntan al punto movido pasan al destino y se rechazan merges que crearían ciclos.
- Comando `batch` no anidado para composición atómica de comandos y para inversos de cascada, merge y propagación.
- Propagación pura mediante callback (`propagateChange`) e integración obligatoria en `executeCommand` cuando un comando deja dependientes afectados.
- Errores tipados nuevos (`DEPENDENCY_CYCLE`, `HAS_DEPENDENTS`, `PROPAGATION_REQUIRED`) y `relatedIds` opcional en `DomainError`.
- Esquema Zod v2 en `src/domain/document-schema.ts`, migración v1 → v2 y rechazo de ciclos, aristas duplicadas, auto-referencias y extremos inexistentes.
- Tests unitarios en `src/domain/dependencies.test.ts`, `src/domain/document.test.ts` y `src/domain/document-schema.test.ts`.
- Verificación con `npm run check` sin añadir dependencias.

**Fuera del alcance (para specs futuras):**

- Rectas, segmentos, planos, trazas, pertenencias y cualquier entidad geométrica derivada (F6-F9).
- Fórmulas concretas de recálculo geométrico; F3 define el contrato de callback y se prueba con puntos como nodos.
- UI de dependencias, inspector, confirmaciones de borrado, selección, lienzo, temas o store (F4-F5, F7, F9, F15).
- Persistencia en IndexedDB, archivos `.dihedral`, autoguardado o recuperación (F12).
- Capas, estilos, guías, metadatos de documento y exportación (F10, F13).
- Comandos batch anidados, macros de usuario, historial ramificado, snapshots o compactación.
- Dependencias entre documentos o referencias externas al documento.
- Cambios en `README.md`, `AGENTS.md`, `docs/` o dependencias de `package.json`; el contrato queda en esta spec.

## Modelo de datos

```ts
// src/domain/dependencies.ts
import type { EntityId } from './document';

export type DependencyEdge = {
  entityId: EntityId; // entidad dependiente
  dependsOn: EntityId; // entidad de la que depende
};

export const DEPENDENCY_DELETE_POLICIES = {
  REJECT: 'reject',
  CASCADE: 'cascade',
} as const;

export type DependencyDeletePolicy =
  (typeof DEPENDENCY_DELETE_POLICIES)[keyof typeof DEPENDENCY_DELETE_POLICIES];

export type DependencyGraph = {
  edges: DependencyEdge[];
  dependenciesByEntity: Map<EntityId, EntityId[]>;
  dependentsByEntity: Map<EntityId, EntityId[]>;
};

export function buildDependencyGraph(edges: readonly DependencyEdge[]): DependencyGraph;
export function findDependencyCycle(graph: DependencyGraph): EntityId[] | null;
export function getTransitiveDependents(
  graph: DependencyGraph,
  entityId: EntityId,
): EntityId[];
export function getPropagationOrder(
  graph: DependencyGraph,
  changedEntityIds: readonly EntityId[],
): EntityId[];
```

```ts
// src/domain/document.ts (fragmento)
import type { DependencyDeletePolicy, DependencyEdge } from './dependencies';

export const SCHEMA_VERSION = 2 as const;

export type EntityId = string;

export type PointEntity = Point3 & { id: EntityId };

export type DocumentV1 = {
  schemaVersion: 1;
  points: PointEntity[];
};

export type DocumentV2 = {
  schemaVersion: typeof SCHEMA_VERSION;
  points: PointEntity[];
  dependencies: DependencyEdge[];
};

export type Document = DocumentV2;

export const COMMAND_TYPES = {
  CREATE_POINT: 'create-point',
  MOVE_POINT: 'move-point',
  SET_DEPENDENCIES: 'set-dependencies',
  DELETE_ENTITY: 'delete-entity',
  BATCH: 'batch',
} as const;

export type SetDependenciesCommand = {
  type: typeof COMMAND_TYPES.SET_DEPENDENCIES;
  entityId: EntityId;
  dependsOn: EntityId[];
  index?: number; // posición del bloque tras retirar las aristas actuales; omitido = al final
};

export type DeleteEntityCommand = {
  type: typeof COMMAND_TYPES.DELETE_ENTITY;
  entityId: EntityId;
  onDependents?: DependencyDeletePolicy; // por defecto 'reject'
};

export type PrimitiveCommand =
  | CreatePointCommand
  | MovePointCommand
  | SetDependenciesCommand
  | DeleteEntityCommand;

export type BatchCommand = {
  type: typeof COMMAND_TYPES.BATCH;
  commands: PrimitiveCommand[]; // no vacío; sin batches anidados
};

export type Command = PrimitiveCommand | BatchCommand;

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
} as const;

export type DomainError = {
  code: DomainErrorCode;
  message: string;
  relatedIds?: EntityId[];
};

export type RecomputeEntity = (
  document: Document,
  entityId: EntityId,
) => DomainResult<Command | null>;

export type PropagationResult = {
  document: Document;
  inverse: Command | null;
};

export type ExecuteOptions = {
  propagate?: RecomputeEntity;
};

export function createEmptyDocument(): Document;
export function propagateChange(
  document: Document,
  changedEntityIds: readonly EntityId[],
  recompute: RecomputeEntity,
): DomainResult<PropagationResult>;
export function executeCommand(
  document: Document,
  history: History,
  command: Command,
  options?: ExecuteOptions,
): DomainResult<HistoryState>;
```

```ts
// src/domain/document-schema.ts
export type ParseDocumentResult = DomainResult<Document>;
export function parseDocument(input: unknown): ParseDocumentResult;
export function serializeDocument(document: Document): string;
export function migrateDocument(input: unknown): ParseDocumentResult;
```

Convenciones y semántica:

- **Dirección de aristas:** `{ entityId: A, dependsOn: B }` significa que A depende de B. B es la entidad base y A aparece como dependiente de B. Cada arista se almacena una sola vez; no se permiten duplicados, auto-referencias ni ciclos.
- **Existencia de extremos:** en F3 la única colección de entidades es `points`; `entityId` y `dependsOn` deben ser IDs de puntos existentes. En comandos, un extremo inexistente devuelve `ENTITY_NOT_FOUND`; en `parseDocument`/`migrateDocument` devuelve `INVALID_DOCUMENT`.
- **Orden de dependencias:** `dependencies` es una lista plana en orden de inserción. `set-dependencies` trata las aristas de una entidad como un bloque contiguo: retira las aristas actuales de `entityId` e inserta el nuevo bloque en `index` (posición en la lista restante) o al final si se omite. `index` debe ser un entero en `0..longitudRestante`; si no, `INVALID_COMMAND`. El índice opcional permite a los inversos restaurar posiciones exactas.
- **Detección de ciclos:** `findDependencyCycle` devuelve `null` para un DAG o la lista de IDs del ciclo en orden de dependencia, empezando por el ID lexicográficamente menor y sin repetir el primero. Un auto-ciclo devuelve `[id]`. Los comandos que añaden o reasignan aristas usan `DEPENDENCY_CYCLE` con `relatedIds` igual al ciclo.
- **Orden de propagación:** `getPropagationOrder` excluye los IDs modificados y devuelve sus dependientes transitivos en orden topológico (dependencias antes que dependientes). El desempate entre entidades listas es por `EntityId` ascendente en orden lexicográfico. `getTransitiveDependents` usa el mismo criterio.
- **`set-dependencies`:** exige que `entityId` y todos los `dependsOn` existan; los IDs repetidos dentro de `dependsOn` devuelven `INVALID_COMMAND`; una lista vacía elimina el bloque de la entidad. Si la lista anterior y la nueva son idénticas en contenido y orden, devuelve `NO_OP_COMMAND`. Su inverso es `set-dependencies` con la lista anterior y su posición original; si antes no había aristas, el inverso es `set-dependencies` con `dependsOn: []`.
- **`batch`:** contiene una lista no vacía de comandos primitivos; una lista vacía o un `batch` anidado devuelve `INVALID_COMMAND`. Se aplica en orden sobre copias inmutables; si un subcomando falla, se devuelve su error sin cambios en documento ni historial. Su inverso es un `batch` plano con los inversos en orden inverso; si un inverso es a su vez un `batch`, se aplana. En historial cuenta como un único paso.
- **`delete-entity` con `reject`:** exige que la entidad exista. Si tiene dependientes transitivos, devuelve `HAS_DEPENDENTS` con todos ellos en `relatedIds` y no modifica nada. Si no tiene dependientes, elimina la entidad y sus propias aristas; su inverso recrea el punto en su índice original y restaura su bloque de dependencias.
- **`delete-entity` con `cascade`:** calcula el cierre formado por la entidad y todos sus dependientes transitivos. Elimina los puntos del cierre preservando el orden relativo del resto y elimina todas las aristas con algún extremo en el cierre. Su inverso es un único `batch` plano: recrea los puntos eliminados en orden ascendente de índice original con `create-point` y su `index`, y después restaura con `set-dependencies` el bloque original de cada entidad eliminada que tuviera aristas, en orden ascendente de su índice original de bloque. Así se restauran exactamente el orden de puntos y el orden de aristas.
- **`move-point` con `collision: 'merge'`:** conserva la semántica de F2: si el destino está ocupado por exactamente otro punto (`target`), `source` se elimina y `target` permanece. Antes de eliminar `source`, si `target` es dependiente directo o transitivo de `source`, se rechaza con `DEPENDENCY_CYCLE` y `relatedIds` del ciclo que se formaría. En otro caso, cada arista `{ entityId: D, dependsOn: source }` pasa a `{ entityId: D, dependsOn: target }` conservando el orden; si D ya dependía de `target`, se elimina la arista duplicada. Las aristas propias de `source` se eliminan porque `source` desaparece. El inverso es un `batch` plano que recrea `source` en su índice original, restaura sus dependencias propias y restaura la lista y posición originales de cada entidad cuyas aristas se reescribieron. Si el destino está libre, el comando es un movimiento normal y no reescribe aristas. Varios ocupantes en el destino siguen devolviendo `AMBIGUOUS_MERGE`.
- **`propagateChange`:** valida que los `changedEntityIds` existan, construye el grafo y obtiene el orden con `getPropagationOrder`. Para cada ID del orden llama a `recompute(documentoActual, id)`. Si el callback devuelve `null`, no hay cambio para esa entidad; si devuelve un comando, se aplica con `applyCommand` y se acumula su inverso; si devuelve error o el comando falla, se aborta sin modificar la entrada. Devuelve el documento actualizado y un único inverso (comando simple o `batch` plano de los inversos en orden inverso) o `null` si nada cambió. El callback debe devolver `null` o un comando que actualice el valor de esa entidad dependiente; los cambios estructurales del grafo pertenecen a `set-dependencies`.
- **`executeCommand` con propagación:** si un comando deja dependientes afectados (`move-point` normal sobre una entidad con dependientes, merge con dependientes reasignados o subcomandos de un `batch` con esos efectos) y no se aporta `options.propagate`, devuelve `PROPAGATION_REQUIRED` con los afectados en `relatedIds` sin modificar documento ni historial. Si se aporta handler, aplica el comando base, propaga en orden topológico y guarda como un único inverso el `batch` plano formado por el inverso de la propagación seguido del inverso base. En un merge, los afectados son los dependientes que tenía `source` antes del merge y sus dependientes transitivos, no los dependientes previos de `target` que no estaban en ese conjunto. En un `batch`, cada subcomando se aplica y propaga en secuencia y el inverso combinado es un único `batch` plano; cualquier fallo aborta todo. Los comandos sin dependientes afectados (`create-point`, `set-dependencies`, `delete-entity` o un `move-point` sin dependientes) funcionan sin handler como en F2.
- **Historial:** `undo` y `redo` aplican los comandos almacenados con `applyCommand`, sin callback de propagación, porque los inversos y los comandos de rehacer ya contienen los cambios concretos. Los cambios propagados, merges y cascadas se deshacen y rehacen en un único paso. El límite del historial sigue contando entradas de `past`/`future`, no subcomandos de un `batch`.

## Plan de implementación

1. **Motor de grafo puro.** Crear `src/domain/dependencies.ts` con `DependencyEdge`, `DEPENDENCY_DELETE_POLICIES`, `DependencyDeletePolicy`, `DependencyGraph`, `buildDependencyGraph`, `findDependencyCycle`, `getTransitiveDependents` y `getPropagationOrder`. Añadir `src/domain/dependencies.test.ts` con DAG, ciclos directos, indirectos y auto-ciclo, dependientes transitivos, orden topológico con desempate lexicográfico y grafos con múltiples raíces. Verificación: `npm run test -- src/domain/dependencies.test.ts` y `npm run typecheck` pasan.
2. **Documento v2 y migración.** Llevar `SCHEMA_VERSION` a 2, añadir `DocumentV2`, `dependencies` y `DocumentV1` para migración en `src/domain/document.ts`; devolver `dependencies: []` en `createEmptyDocument` y en las copias/resultados existentes. Actualizar `src/domain/document-schema.ts` con validación Zod estricta de v2, comprobación de extremos existentes, duplicados, auto-referencias y ciclos, `parseDocument` solo v2 y `migrateDocument` v1→v2. Actualizar `src/domain/document-schema.test.ts` con round-trip v2, migración v1 válida, rechazo de v1 inválido, versión desconocida y grafos inválidos. Verificación: `npm run test -- src/domain/document-schema.test.ts` y `npm run typecheck` pasan.
3. **Registro de dependencias y batch.** Añadir los tipos y constantes de comando nuevos, los códigos de error y `relatedIds` en `src/domain/document.ts`; implementar `set-dependencies` (validación, `NO_OP_COMMAND`, ciclo, `index`, inverso) y `batch` (lista no vacía, sin anidar, aplicación atómica, inverso plano). Actualizar `src/domain/document.test.ts` con casos de `set-dependencies`, ciclos, actualización de bloque, índice inválido, reversibilidad y fallo atómico de `batch`. Verificación: `npm run test -- src/domain/document.test.ts` y `npm run typecheck` pasan.
4. **Borrado con dependientes.** Implementar `delete-entity` con `reject` por defecto y `cascade`, incluido el inverso exacto mediante `batch`; eliminar `delete-point` y actualizar los tests de F2 que lo usaban. Añadir tests de `HAS_DEPENDENTS`, `relatedIds`, cascada transitiva, preservación de orden de puntos y aristas, inverso exacto y borrado de hoja con dependencias propias. Verificación: `npm run test -- src/domain/document.test.ts` pasa.
5. **Merge con reasignación.** Ampliar `move-point` con `collision: 'merge'` para reasignar aristas de `source` a `target`, deduplicar, eliminar aristas propias de `source`, rechazar ciclos con `DEPENDENCY_CYCLE` y construir el inverso con `batch`; conservar `AMBIGUOUS_MERGE` y el movimiento normal a destino libre. Añadir tests de reasignación, deduplicación, ciclo por `target` dependiente, orden exacto tras inverso y convivencia con propagación. Verificación: `npm run test -- src/domain/document.test.ts` pasa.
6. **Propagación e historial atómico.** Implementar `RecomputeEntity`, `PropagationResult`, `propagateChange` y `executeCommand` con `options.propagate`; cubrir `PROPAGATION_REQUIRED`, orden topológico del callback, `null`, error del callback, fallo de comando, propagación en merge, `batch` con propagación, inverso combinado y undo/redo en un paso. Verificación: `npm run test -- src/domain/document.test.ts` y `npm run typecheck` pasan.
7. **Cierre de calidad.** Revisar exports, eliminar código muerto y ejecutar `npm run format` si hace falta. Verificar que no hay imports de UI/DOM/Tauri ni dependencias nuevas y ejecutar `npm run check`. Verificación: `npm run check` termina con código 0.

## Criterios de aceptación

- [x] `src/domain/dependencies.ts` exporta `DependencyEdge`, `DEPENDENCY_DELETE_POLICIES`, `DependencyDeletePolicy`, `DependencyGraph`, `buildDependencyGraph`, `findDependencyCycle`, `getTransitiveDependents` y `getPropagationOrder`.
- [x] `findDependencyCycle` devuelve `null` para un DAG, la ruta del ciclo para ciclos directos e indirectos y `[id]` para una auto-dependencia.
- [x] `getPropagationOrder` devuelve los dependientes transitivos (excluyendo los IDs modificados) en orden topológico con desempate lexicográfico por ID.
- [x] `SCHEMA_VERSION` vale 2; `DocumentV2` tiene `schemaVersion: 2`, `points` y `dependencies`; `createEmptyDocument()` devuelve v2 con `dependencies: []`.
- [x] `parseDocument` acepta v2 válido y devuelve `INVALID_DOCUMENT` para v1, versión desconocida, campos faltantes o extra, IDs de punto duplicados, coordenadas no finitas, aristas con extremo inexistente, auto-dependencia, arista duplicada o ciclo.
- [x] `serializeDocument`/`parseDocument` hacen round-trip preservando el orden de `points` y el orden de `dependencies`.
- [x] `migrateDocument` convierte v1 válido en v2 con `dependencies: []`, acepta v2 válido y rechaza v1 inválido o versión desconocida con error tipado.
- [x] `set-dependencies` añade o reemplaza el bloque de dependencias directas de una entidad, valida extremos existentes, rechaza duplicados con `INVALID_COMMAND`, auto-dependencias y ciclos con `DEPENDENCY_CYCLE` y `relatedIds`, rechaza listas idénticas con `NO_OP_COMMAND`, valida `index` opcional y su inverso restaura el documento exacto.
- [x] `delete-entity` con `reject` (por defecto) falla con `HAS_DEPENDENTS` y `relatedIds` con todos los dependientes transitivos sin modificar documento ni historial.
- [x] `delete-entity` con `cascade` elimina la raíz y sus dependientes transitivos y todas las aristas incidentes, preserva el orden de los puntos supervivientes y su único inverso restaura exactamente puntos y dependencias.
- [x] `delete-point` ya no existe como comando; los tests de F2 usan `delete-entity`.
- [x] `move-point` con `collision: 'merge'` reasigna aristas de `source` a `target`, deduplica, elimina las aristas propias de `source` y su inverso restaura el documento exacto; si `target` depende de `source`, falla con `DEPENDENCY_CYCLE`; un destino con varios ocupantes sigue fallando con `AMBIGUOUS_MERGE`.
- [x] Un `move-point` con `collision: 'merge'` a un destino libre se comporta como movimiento normal y no modifica dependencias.
- [x] `batch` exige una lista no vacía de comandos primitivos, rechaza batches anidados, aplica todo o nada, devuelve un inverso plano en orden inverso y cuenta como una sola entrada de historial.
- [x] `propagateChange` invoca el callback en orden topológico, omite resultados `null`, aborta con error tipado sin mutar la entrada si el callback o la aplicación fallan, y devuelve documento actualizado e inverso (`null` si nada cambió).
- [x] `executeCommand` devuelve `PROPAGATION_REQUIRED` con `relatedIds` cuando hay dependientes afectados y no se aporta handler; documento e historial quedan intactos.
- [x] `executeCommand` con handler aplica el comando base y las actualizaciones de dependientes y guarda un único inverso; un `undo` restaura todo el documento y un `redo` lo reaplica completo.
- [x] Los cambios propagados, merges y cascadas encadenan `undo`/`redo` y el recorte por límite de historial sin perder atomicidad.
- [x] Los errores esperados se devuelven como `DomainResult` con `ok: false` (sin excepciones) y no se mutan documento, comando ni historial de entrada.
- [x] Los tests nuevos y actualizados de `src/domain/dependencies.test.ts`, `src/domain/document.test.ts` y `src/domain/document-schema.test.ts` cubren ciclos, orden topológico, cascada, reasignación en merge, atomicidad de `batch`, propagación y migración v1→v2.
- [x] `src/domain/` no importa React, Three.js, Zustand, DOM ni APIs de Tauri; `package.json` no gana dependencias; `npm run check` pasa.

## Decisiones tomadas y descartadas

- **Sí: documento v2 con `dependencies` como aristas planas `{ entityId, dependsOn }[]`.** Registro explícito, orden estable y validación directa; F6/F8 podrán añadir entidades sin cambiar la forma de las aristas.
- **No: `Record<EntityId, EntityId[]>` o grupos por entidad.** El orden de claves JSON es menos explícito y no aporta ventaja frente a la lista plana.
- **Sí: `parseDocument` solo acepta v2 y `migrateDocument` convierte v1→v2.** Mantiene una única forma de documento en runtime y una frontera de migración explícita.
- **No: aceptar v1 en `parseDocument` o mantener una unión v1|v2 en comandos.** Duplica caminos y complica las operaciones de dominio.
- **Sí: motor genérico sobre `EntityId` y puntos como nodos en F3.** Permite construir y probar el grafo antes de F6 sin inventar entidades geométricas.
- **No: entidad derivada ficticia o metadatos de dependencia dentro de `PointEntity`.** Contamina el modelo y obliga a rehacerlo en F6.
- **Sí: `set-dependencies` reemplaza la lista directa con `index` opcional para inversos.** Un único comando reversible y atómico; el índice replica el patrón de `create-point`.
- **No: `add-dependency`/`remove-dependency` o `register-dependency`.** Más comandos y más pasos de historial para operaciones que se usan juntas.
- **Sí: `delete-entity` con `onDependents: 'reject' | 'cascade'`, `reject` por defecto.** Política explícita y segura; cascade solo cuando el llamador lo pide.
- **No: mantener `delete-point` o resolver la cascada con borrados individuales.** Duplica comandos y rompe el undo atómico.
- **Sí: `batch` genérico no anidado con inverso aplanado.** Permite que cascada, merge y propagación sean un único paso de historial reutilizando comandos existentes.
- **No: comandos de restauración específicos o snapshots en historial.** Más tipos y acoplamiento; el batch cubre el caso.
- **Sí: propagación con callback puro `RecomputeEntity` y obligatoria en `executeCommand`.** Mantiene el dominio sin fórmulas prematuras y evita documentos incoherentes si faltan dependientes.
- **No: dejar la propagación opcional o como función separada sin historial.** Permite olvidar el recálculo o perder la atomicidad de undo.
- **Sí: merge reasigna aristas de `source` a `target`, deduplica y rechaza ciclos.** Cumple la evolución prevista en SPEC 03 y evita perder dependientes.
- **No: rechazar todo merge con dependientes o dejar el caso indefinido.** Bloquea un flujo geométrico legítimo.
- **Sí: `DomainError.relatedIds` opcional.** Devuelve información estructurada para `HAS_DEPENDENTS`, `DEPENDENCY_CYCLE` y `PROPAGATION_REQUIRED` sin romper errores existentes.
- **Sí: orden topológico con desempate lexicográfico.** Resultados deterministas y fáciles de testear.
- **No: incluir rectas, planos o UI en F3.** F3 es dominio puro; F6-F9 y F4/F5/F7 consumirán este contrato.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El registro de aristas puede duplicar referencias que F6/F8 guarden en definiciones de entidad. | F6/F8 deben actualizar entidad y aristas en el mismo comando y el esquema valida extremos; revisar el contrato al añadir el primer tipo derivado. |
| El callback puede devolver comandos que alteren el grafo o creen incoherencias. | Contrato documentado (actualizar solo el valor de la entidad dependiente), `applyCommand` valida ciclos y cualquier fallo aborta la transacción; tests cubren el aborto. |
| Restaurar el orden exacto de puntos y aristas en cascada y merge es delicado. | `index` opcional en `set-dependencies` y pruebas con bloques intercalados y round-trip de undo/redo. |
| Documentos v1 existentes dejan de aceptarse en `parseDocument`. | `migrateDocument` los convierte; F12 y la UI deben abrir con `migrateDocument`. |
| Cascadas grandes generan batches grandes en `past`. | El límite de historial cuenta entradas y acota el número de operaciones; optimizar con snapshots solo si aparece un problema real. |
| `set-dependencies` no recalcula valores. | F3 registra aristas; la creación/actualización geométrica y su recálculo se conectan en F6/F8 con `executeCommand` y el handler. |

## Qué no entra en esta especificación

- Rectas, segmentos, planos, trazas, pertenencias y entidades geométricas derivadas reales (F6-F9).
- Fórmulas concretas de recálculo geométrico y UI de dependencias (F4-F7, F9).
- Persistencia IndexedDB, archivos `.dihedral`, autoguardado y recuperación (F12).
- Capas, estilos, guías, metadatos y exportación (F10, F13).
- Batches anidados, historial ramificado, snapshots, colaboración o nube.

Cada uno de esos puntos, si aplica, va en su propia spec o fase.
