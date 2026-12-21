# SPEC 03 — Fase 2: documento y comandos (dominio)

> **Status:** Implemented
> **Depends on:** SPEC 02
> **Date:** 2026-12-21
> **Objective:** Definir un documento `.dihedral` v1 validado con Zod y un sistema de comandos puros con historial undo/redo para crear, mover y borrar puntos.

## Por qué existe esta especificación

F2 convierte la geometría pura de F1 en un modelo de documento editable. F4/F5 necesitarán un estado serializable y operaciones reversibles para conectar la UI; F3 añadirá dependencias sobre esta base. La spec fija decisiones estructurales que evitan reescrituras: documento inmutable versionado, comandos como datos con resultado tipado, IDs explícitos controlados por el llamador y una política configurable de colisión al mover puntos.

## Alcance

**Dentro:**

- Modelo de documento v1 mínimo en `src/domain/document.ts`: `schemaVersion: 1` y una colección ordenada de entidades punto.
- Entidad de punto de documento en `src/domain/document.ts`: `{ id, x, y, z }` basada en coordenadas de `Point3` (sin capas, estilos ni metadatos en F2).
- Esquema Zod y utilidades de serialización/migración en `src/domain/document-schema.ts`: validación, parseo, serialización JSON y registro mínimo de migraciones `vN -> vN+1` (solo v1 existente).
- Comandos puros como datos para `createPoint`, `movePoint` y `deletePoint`, con IDs explícitos proporcionados por el llamador.
- Política configurable de colisión en `movePoint`: `merge` o `keep-both` (por defecto `keep-both`), indicada en el comando/opción de ejecución.
- API pura para validar/aplicar/invertir comandos sobre un documento sin mutar la entrada.
- Historial undo/redo lineal como dato puro, con límite configurable (`DEFAULT_HISTORY_LIMIT = 100`) y descarte del undo más antiguo al superar el límite.
- Errores de dominio esperados como resultado tipado (`ok: true | false`), sin lanzar excepciones para casos de negocio (id duplicado, id inexistente, comando inválido, merge ambiguo).
- Tests unitarios en `src/domain/document.test.ts` y `src/domain/document-schema.test.ts` cubriendo round-trip, validación, rechazo de entradas inválidas, reversibilidad, colisiones y semántica de historial.
- Añadir dependencia `zod` en `package.json`.

**Fuera del alcance (para specs futuras):**

- Rectas, segmentos, planos u otros tipos de entidad (F6-F9).
- Grafo de dependencias, propagación topológica y política de borrado con dependientes (F3).
- Transferencia de referencias/dependientes al hacer merge (no hay dependencias en F2; el merge solo elimina el punto movido y conserva el punto destino).
- Creación de punto desde una sola proyección en papel e inicialización de la coordenada no determinada (F5).
- Selección, snapping, arrastre por proyección, inspector, lienzo y cualquier integración con React/UI (F4-F5).
- Capas, estilos, guías, etiquetas visibles, metadatos de documento (nombre, fechas) y orden z avanzado (F10).
- Persistencia en disco/IndexedDB, diálogos de archivo, autoguardado y recuperación de sesión (F12).
- Generación de IDs (UUID/contador/random) dentro del dominio.
- Comandos compuestos generales, merge de comandos por UX, límite por memoria o compresión de historial.

## Modelo de datos

```ts
// src/domain/document.ts
import type { Point3 } from './point';

export const SCHEMA_VERSION = 1 as const;
export const DEFAULT_HISTORY_LIMIT = 100;

export type EntityId = string;

export type PointEntity = Point3 & {
  id: EntityId;
};

export type DocumentV1 = {
  schemaVersion: typeof SCHEMA_VERSION;
  points: PointEntity[];
};

export type Document = DocumentV1;

export const COMMAND_TYPES = {
  CREATE_POINT: 'create-point',
  MOVE_POINT: 'move-point',
  DELETE_POINT: 'delete-point',
} as const;

export type CommandType = (typeof COMMAND_TYPES)[keyof typeof COMMAND_TYPES];

export const COLLISION_MODES = {
  MERGE: 'merge',
  KEEP_BOTH: 'keep-both',
} as const;

export type PointCollisionMode = (typeof COLLISION_MODES)[keyof typeof COLLISION_MODES];

export const DOMAIN_ERROR_CODES = {
  INVALID_DOCUMENT: 'INVALID_DOCUMENT',
  INVALID_COMMAND: 'INVALID_COMMAND',
  DUPLICATE_ID: 'DUPLICATE_ID',
  ENTITY_NOT_FOUND: 'ENTITY_NOT_FOUND',
  NO_OP_COMMAND: 'NO_OP_COMMAND',
  AMBIGUOUS_MERGE: 'AMBIGUOUS_MERGE',
} as const;

export type DomainErrorCode = (typeof DOMAIN_ERROR_CODES)[keyof typeof DOMAIN_ERROR_CODES];

export type CreatePointCommand = {
  type: typeof COMMAND_TYPES.CREATE_POINT;
  point: PointEntity;
  index?: number; // omitted = append; used by inverses to restore original order
};

export type MovePointCommand = {
  type: typeof COMMAND_TYPES.MOVE_POINT;
  pointId: EntityId;
  to: Point3;
  collision?: PointCollisionMode; // default: 'keep-both'
};

export type DeletePointCommand = {
  type: typeof COMMAND_TYPES.DELETE_POINT;
  pointId: EntityId;
};

export type Command = CreatePointCommand | MovePointCommand | DeletePointCommand;

export type DomainError = {
  code: DomainErrorCode;
  message: string;
};

export type DomainResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: DomainError };

export type CommandExecution = {
  document: Document;
  inverse: Command;
};

export type History = {
  past: Command[];   // inverses to undo, most recent at end
  future: Command[]; // commands to redo, most recent at end
  limit: number;
};
```

```ts
// src/domain/document-schema.ts
import type { DomainResult, Document } from './document';

export type ParseDocumentResult = DomainResult<Document>;

export function parseDocument(input: unknown): ParseDocumentResult;
export function serializeDocument(document: Document): string;
export function migrateDocument(input: unknown): ParseDocumentResult;
```

Convenciones y semántica:

- **Inmutabilidad:** ninguna función de dominio muta el documento, el comando ni el historial recibidos; siempre devuelve nuevos valores.
- **Versionado:** `schemaVersion` es obligatorio. F2 acepta y produce `schemaVersion: 1`. `migrateDocument` es el punto de extensión para futuras versiones; si recibe v1 válida, la devuelve normalizada; si recibe una versión desconocida o datos inválidos, devuelve error tipado.
- **Orden:** `points` mantiene orden de inserción. La serialización preserva ese orden.
- **IDs:** `EntityId` es string no vacío. Los comandos reciben IDs explícitos; el dominio no genera IDs. La validación rechaza IDs duplicados dentro del documento.
- **Coordenadas:** `x`, `y`, `z` deben ser números finitos (validados por Zod y por la validación de comandos). La semántica geométrica es la de SPEC 02 (`x` sobre LT, `y` alejamiento, `z` cota).
- **Igualdad de posición:** dos puntos ocupan la misma posición cuando sus `x`, `y` y `z` son exactamente iguales (comparación estricta de número, no `epsilon`). El documento puede contener puntos distintos en la misma posición.
- **CreatePoint:** válido solo si `point.id` no existe. Aplica añadiendo la entidad al final. Su inverso es `delete-point` con el mismo `pointId`. No aplica política de colisión en F2 (permite crear en posición ya ocupada; la UI decide si lo permite).
- **MovePoint (base):** válido solo si el punto existe y `to` es finito. Si la posición resultante es idéntica a la actual, se rechaza como `NO_OP_COMMAND`. El campo `collision` por defecto es `keep-both`.
- **MovePoint + `keep-both`:** mueve el punto a `to` aunque otro punto ya ocupe esa posición. El documento resultante puede contener puntos con IDs distintos en la misma posición. Su inverso es `move-point` que restaura la posición anterior (con `collision: 'keep-both'`).
- **MovePoint + `merge`:** si `to` está ocupado por exactamente un punto distinto (`target`), el punto movido (`source`) se elimina y `target` permanece sin cambios (merge = mantener B, eliminar A). Su inverso es `create-point` con la entidad completa original de `source` (restaura `source` en su posición anterior; `target` ya sigue igual). Si `to` no está ocupado por otro punto, se comporta como un movimiento normal (`keep-both` efectivo) y su inverso es `move-point` a la posición anterior. Si `to` está ocupado por más de un punto distinto, falla con `AMBIGUOUS_MERGE`.
- **DeletePoint:** válido solo si el punto existe. Aplica eliminando la entidad y preservando el orden relativo del resto. Su inverso es `create-point` con la entidad completa eliminada.
- **Errores esperados:** ids inexistentes, duplicados, comandos mal formados, coordenadas no finitas, documentos inválidos y merges ambiguos devuelven `ok: false` con `DomainError`; no se usan excepciones para control de flujo esperado.
- **Historial lineal:** `executeCommand` aplica un comando válido sobre el documento actual, inserta su inverso al final de `past`, vacía `future` y recorta `past` al límite conservando los más recientes. `undo` aplica el último inverso de `past` y mueve el comando de rehacer a `future`. `redo` aplica el último comando de `future` y mueve su inverso a `past`.
- **Límite configurable:** `DEFAULT_HISTORY_LIMIT = 100`. `createHistory(limit?)` y las operaciones que creen historial aceptan límite opcional; valores inválidos (no entero, <= 0, no finito) devuelven `INVALID_COMMAND`/`INVALID_DOCUMENT` según el contexto de la API definida en implementación.
- **Serialización:** `serializeDocument` produce JSON con `JSON.stringify` del documento válido y `parseDocument` valida contra el esquema Zod antes de devolver éxito. `migrateDocument` normaliza/valida la entrada versionada.

## Plan de implementación

1. **Preparación de dominio y tipos.** Añadir `zod` como dependencia. Crear `src/domain/document.ts` con los tipos/exportaciones del modelo (`SCHEMA_VERSION`, `DEFAULT_HISTORY_LIMIT`, `EntityId`, `PointEntity`, `DocumentV1/Document`, `PointCollisionMode`, comandos, `DomainResult`, `DomainError`, `History`) y `createEmptyDocument()`. Verificación: `npm run typecheck` pasa.
2. **Esquema Zod y round-trip.** Crear `src/domain/document-schema.ts` con el schema Zod de v1 (`schemaVersion` literal 1, `points` array de puntos con `id` string no vacío y coordenadas finitas), rechazo de IDs duplicados y funciones `parseDocument`, `serializeDocument` y `migrateDocument`. Añadir `src/domain/document-schema.test.ts` con round-trip válido, documento vacío, rechazo de versión desconocida, IDs duplicados, coordenadas no finitas/campos faltantes, preservación de orden y aceptación de puntos distintos con misma posición. Verificación: `npm run test -- src/domain/document-schema.test.ts` y `npm run typecheck` pasan.
3. **Comandos puros de punto.** Implementar en `src/domain/document.ts` la validación/aplicación/inversión de `createPoint`, `movePoint` y `deletePoint`. Cada operación devuelve `DomainResult` y no muta entradas. Añadir `src/domain/document.test.ts` con casos de éxito, id duplicado, id inexistente, move no-op, reversibilidad de cada comando y colisiones (`keep-both` por defecto, `keep-both` explícito, `merge` elimina source y conserva target, `merge` a posición libre, `merge` ambiguo). Verificación: `npm run test -- src/domain/document.test.ts` y `npm run typecheck` pasan.
4. **Historial undo/redo.** Implementar `createHistory`, `executeCommand`, `undo` y `redo` como funciones puras sobre `History` + `Document`. Cubrir: ejecutar limpia redo, undo/redo encadenado, límite por defecto 100, límite configurable, descarte del más antiguo al exceder límite, errores al deshacer/rehacer sin historial y undo/redo de un `move-point` con merge. Verificación: `npm run test -- src/domain/document.test.ts` pasa.
5. **Cierre y calidad.** Revisar exports públicos, eliminar código muerto y ejecutar `npm run format` si aplica. Ejecutar `npm run check` completo. Verificación: lint, typecheck, test y build terminan en verde.

## Criterios de aceptación

- [x] `src/domain/document.ts` exporta los tipos y funciones del modelo de documento, comandos e historial descritos en esta spec, incluyendo `createEmptyDocument`, `createHistory`, `executeCommand`, `undo` y `redo`.
- [x] `src/domain/document-schema.ts` exporta `parseDocument`, `serializeDocument` y `migrateDocument` usando Zod; `parseDocument` rechaza documentos con `schemaVersion` distinta de 1, IDs duplicados, IDs vacíos, campos faltantes o coordenadas no finitas.
- [x] Un documento válido con puntos hace round-trip: `parseDocument(serializeDocument(document))` devuelve un documento equivalente y preserva el orden de `points`.
- [x] `create-point` añade un `PointEntity` con ID explícito; falla con `DUPLICATE_ID` si el ID ya existe.
- [x] `move-point` reemplaza `x`, `y`, `z` del punto indicado; falla con `ENTITY_NOT_FOUND` si el ID no existe y con `NO_OP_COMMAND` si la posición no cambia.
- [x] `move-point` sin `collision` (o con `keep-both`) permite mover un punto a la misma posición que otro punto existente; el documento conserva ambos IDs con las mismas coordenadas.
- [x] `move-point` con `collision: 'merge'` sobre una posición ocupada por exactamente otro punto elimina el punto movido y conserva el punto destino; su inverso restaura el punto movido en su posición original.
- [x] `move-point` con `collision: 'merge'` sobre una posición ocupada por más de un punto distinto falla con `AMBIGUOUS_MERGE` y no modifica el documento.
- [x] `delete-point` elimina el punto indicado preservando el orden del resto; falla con `ENTITY_NOT_FOUND` si el ID no existe.
- [x] Para cada comando válido, aplicar su inverso tras aplicarlo restaura el documento original (reversibilidad comprobada en tests), incluyendo el caso de merge.
- [x] `executeCommand` sobre un comando válido añade el inverso a `past`, vacía `future` y devuelve el nuevo documento sin mutar el original.
- [x] `undo` y `redo` mueven comandos entre `past` y `future` de forma lineal y restauran el documento esperado; fallan con error tipado cuando no hay acción disponible.
- [x] El historial usa límite 100 por defecto y acepta límite configurable; al exceder el límite conserva los comandos de undo más recientes y descarta el más antiguo.
- [x] Las funciones de dominio no mutan documentos/comandos/historiales de entrada y no lanzan excepciones para errores esperados de validación/comando.
- [x] Los tests nuevos de dominio cubren casos normales y de borde (documento vacío, punto en PH/PV/LT/bisectores como coordenadas válidas, IDs duplicados, id inexistente, versión desconocida, coordenadas no finitas, límite de historial, colisión keep-both, merge y merge ambiguo).
- [x] `npm run check` pasa con la dependencia `zod` añadida y sin cambios fuera de `src/domain/`, `package.json`/lockfile y tests de dominio.

## Decisiones

- **Sí:** documento v1 mínimo `{ schemaVersion: 1, points: PointEntity[] }`. Es suficiente para F2 y deja espacio a F3/F10 sin meter metadatos no pedidos.
- **No:** añadir `id/name/createdAt/updatedAt` de documento en F2. Son decisiones de producto/formato sin necesidad actual.
- **Sí:** almacenar puntos en array ordenado y rechazar IDs duplicados en validación. Mantiene orden estable y un modelo simple para el MVP.
- **No:** `Record<string, PointEntity>` como estructura principal. Obliga a definir orden de serialización y no aporta beneficio claro con pocos puntos.
- **Sí:** comandos como datos inmutables + funciones puras (`validate/apply/invert/execute` o equivalente). Encaja con dominio puro y facilita tests/reversibilidad.
- **No:** API mutable/OO con efectos internos. Dificulta razonar sobre undo/redo y rompe la dirección de dominio puro.
- **Sí:** IDs explícitos proporcionados por el llamador. Mantiene el dominio determinista y sin fuente de aleatoriedad.
- **No:** generar UUID/contador en dominio. Introduce estado global o aleatoriedad innecesaria en F2.
- **Sí:** `create-point`, `move-point` (posición 3D completa) y `delete-point` como alcance mínimo. Cubre exactamente el criterio de salida de F2.
- **No:** comandos de etiqueta/metadatos o edición parcial por proyección en dominio. La edición por proyección se compone en UI/F5 con helpers de SPEC 02.
- **Sí:** política de colisión de `move-point` configurable en el comando (`collision?: 'merge' | 'keep-both'`, por defecto `keep-both`). No cambia el schema del documento y permite que la UI elija el modo por interacción.
- **No:** política global de colisión en el documento/schema v1. Añadiría estado de configuración de producto al formato sin necesidad en F2.
- **Sí:** `keep-both` como modo por defecto. Permite coincidencias geométricas reales sin pérdida de datos; la UI deberá desambiguar selección.
- **Sí:** representación de `keep-both` en UI como marcador apilado con indicador (badge/anillo/número) y desambiguación al seleccionar (lista/tooltip). Es una guía para F4/F5; no añade campos al dominio.
- **No:** offset visual que altere la posición percibida como representación principal. Confunde la posición real.
- **Sí:** `merge` significa mantener el punto destino (`target`) y eliminar el punto movido (`source`). Su inverso es recrear `source` con su posición original; no requiere comando compuesto en F2.
- **No:** merge que mantiene `source` y elimina `target` como comportamiento por defecto. Se eligió la semántica inversa para esta fase.
- **Sí:** `merge` ambiguo (más de un punto distinto en la posición destino) falla con `AMBIGUOUS_MERGE`. Evita una elección implícita de destino.
- **No:** resolver merge ambiguo por heurística (primer punto, más reciente, etc.). Esconde una decisión de usuario.
- **Sí:** la colisión se aplica a `move-point` en F2; `create-point` no recibe política de colisión y puede crear en una posición ocupada. Mantiene el alcance acotado.
- **Sí:** historial lineal clásico con límite por defecto 100 y configurable. Evita crecimiento ilimitado y permite ajustar en tests/UI futura.
- **No:** historial ilimitado. Puede crecer sin control en sesiones largas.
- **Sí:** `Result` tipado para errores esperados. Hace explícitos los fallos de dominio y evita excepciones como control de flujo.
- **No:** `throw` para id inexistente/duplicado/documento inválido esperado. Mezcla errores de negocio con fallos excepcionales.
- **Sí:** Zod en `src/domain/document-schema.ts` separado de `src/domain/document.ts`. Separa modelo/operaciones de validación de borde.
- **No:** meter todo en un único archivo. Mezcla responsabilidades y hará más difícil crecer en F3.
- **Sí:** migraciones como punto de extensión explícito, aunque solo exista v1. Cumple la estrategia pedida por el roadmap sin inventar v2.
- **No:** posponer completamente la noción de migración. Dejaría el formato sin ruta clara de evolución.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El formato v1 quede demasiado rígido para F3/F10. | Mantener `schemaVersion` y `migrateDocument` como frontera única; añadir campos opcionales compatibles en futuras versiones. |
| La semántica de `MovePoint` no cubra el arrastre por proyección de F5. | Fijar ahora que `MovePoint` recibe `Point3` completo; la UI compondrá el cambio usando `withHorizontalProjection`/`withVerticalProjection` de SPEC 02. |
| El límite de historial cause sorpresas. | Definir constante `DEFAULT_HISTORY_LIMIT = 100`, permitir configuración y cubrir el descarte del más antiguo en tests. |
| Duplicación entre validación Zod y validación de comandos. | Zod valida forma/serialización; comandos validan invariantes de operación sobre un documento ya tipado. Tests cubren ambos caminos. |
| `keep-both` deje puntos indistinguibles en la UI. | La spec registra la guía de F4/F5: marcador apilado + desambiguación de selección; el dominio conserva IDs distintos para permitirlo. |
| `merge` en F3 necesite reasignar dependencias del punto eliminado. | La semántica F2 (mantener target, eliminar source) se documenta como base; F3 deberá ampliar la operación para reescribir referencias antes de eliminar source. |
| `merge` ambiguo con varios puntos apilados. | Devolver `AMBIGUOUS_MERGE` en vez de elegir destino implícitamente; la UI deberá pedir desambiguación antes de ejecutar merge. |

## Qué no entra en esta especificación

- Rectas, segmentos, planos y relaciones geométricas entre entidades (F6-F9).
- Dependencias, propagación y borrado en cascada (F3), incluida reasignación de referencias en merge.
- Inicialización de coordenada al crear desde una proyección en papel (F5).
- UI, store de aplicación, selección, snapping, inspector y comandos de UI.
- Persistencia de archivos/autoguardado y formato de empaquetado más allá del JSON del documento.
- Metadatos de documento, capas, estilos y guías (F10).

Cada uno de esos puntos, si aplica, va en su propia spec o fase.