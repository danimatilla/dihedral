# SPEC 07 — Fase 6: rectas y segmentos (dominio)

> **Status:** Implemented
> **Depends on:** SPEC 02
> **Date:** 2026-12-27
> **Objective:** Modelar en `src/domain/line.ts` y `src/domain/segment.ts` la recta definida por dos puntos no coincidentes y el segmento entre dos puntos, con proyecciones diédricas, trazas, clasificación y pertenencia con tolerancia explícita.

## Por qué existe esta especificación

F1 resolvió el punto 3D, sus proyecciones y su clasificación. F6 introduce la primera geometría derivada del sistema diédrico: rectas y segmentos. La especificación fija cómo se representan las proyecciones infinitas y colapsadas, las trazas en casos paralelos o contenidos, la clasificación de rectas y la pertenencia punto-recta/punto-segmento para que F7-F9 reutilicen un contrato estable sin duplicar fórmulas ni mezclar todavía documento, comandos o UI.

## Alcance

**Dentro:**

- Módulo puro `src/domain/line.ts` con `Line3`, creación validada, proyecciones en papel, trazas, clasificación y pertenencia punto-recta.
- Módulo puro `src/domain/segment.ts` con `Segment3`, creación validada, proyecciones acotadas, longitud y pertenencia punto-segmento.
- Representación `Line3` como punto de paso y vector dirección sin normalizar, con constructor `createLine(a, b, epsilon?)`.
- Rechazo de rectas con puntos no finitos o coincidentes dentro de `epsilon`; segmento con extremos coincidentes permitido como segmento de longitud cero.
- Proyecciones de recta como unión discriminada `line | point`; las rectas verticales colapsan la proyección horizontal a un punto y las de punta colapsan la vertical.
- Trazas horizontal y vertical como unión discriminada `point | none | contained`, con punto 3D de intersección cuando existe.
- Clasificación de recta con un `kind` direccional exclusivo y banderas independientes de pertenencia a PH, PV, primer bisector y segundo bisector.
- Pertenencia punto-recta por distancia perpendicular a la recta infinita con tolerancia explícita.
- Pertenencia punto-segmento con extremos incluidos, distancia perpendicular y longitud de arco dentro del segmento, incluyendo el caso degenerado de longitud cero.
- Tests unitarios en `src/domain/line.test.ts` y `src/domain/segment.test.ts` para todos los tipos de recta, trazas, casos degenerados, límites de tolerancia y geometría del segmento.
- Verificación final con `npm run check` sin añadir dependencias.

**Fuera del alcance (para specs futuras):**

- Entidades de documento `LineEntity`/`SegmentEntity`, migración de esquema, comandos de creación/edición/borrado, aristas de dependencia, propagación y borrado seguro; corresponden a F7, que aplicará la atomicidad entidad-aristas de SPEC 04.
- Herramientas de UI para crear rectas y segmentos, preview, snapping, renderizado, etiquetas, inspector y E2E de F7.
- Planos, trazas de plano, relaciones punto-plano y recta-plano de F8-F9.
- Clasificación o trazas propias de un segmento acotado; si se necesitan, se derivan de la recta definida por sus extremos.
- Intersecciones, paralelismo, perpendicularidad, distancias y ángulos entre entidades, fuera del MVP.
- Vista 3D, capas, estilos, guías 2D, persistencia, exportación, Tauri, temas y QA final.
- Cambios en `src/domain/point.ts`, `src/domain/document.ts`, `src/domain/document-schema.ts`, `docs/`, `package.json` o cualquier archivo de UI.

## Modelo de datos

Esta especificación no modifica `src/domain/point.ts`. Reutiliza `Point3`, `PaperPoint`, `DEFAULT_EPSILON` y `toPaper` de SPEC 02. Las funciones derivadas presuponen geometría válida y finita; `createLine` y `createSegment` son la frontera de validación.

```ts
// src/domain/line.ts
import { DEFAULT_EPSILON, type PaperPoint, type Point3 } from './point';

export const LINE_KINDS = {
  OBLIQUE: 'oblique',
  HORIZONTAL: 'horizontal',
  FRONTAL: 'frontal',
  PARALLEL_TO_GROUND_LINE: 'parallel-to-ground-line',
  PROFILE: 'profile',
  VERTICAL: 'vertical',
  PERPENDICULAR_TO_VERTICAL_PLANE: 'perpendicular-to-vertical-plane',
} as const;

export type LineKind = (typeof LINE_KINDS)[keyof typeof LINE_KINDS];

export const LINE_PROJECTION_KINDS = {
  LINE: 'line',
  POINT: 'point',
} as const;

export type LineProjectionKind =
  (typeof LINE_PROJECTION_KINDS)[keyof typeof LINE_PROJECTION_KINDS];

export const LINE_TRACE_KINDS = {
  POINT: 'point',
  NONE: 'none',
  CONTAINED: 'contained',
} as const;

export type LineTraceKind = (typeof LINE_TRACE_KINDS)[keyof typeof LINE_TRACE_KINDS];

export type Line3 = {
  through: Point3;
  direction: Point3; // b - a, not normalized
};

export type LineProjection =
  | { kind: 'line'; through: PaperPoint; direction: PaperPoint }
  | { kind: 'point'; position: PaperPoint };

export type LineProjections = {
  horizontal: LineProjection;
  vertical: LineProjection;
};

export type LineTrace =
  | { kind: 'point'; point: Point3 }
  | { kind: 'none' }
  | { kind: 'contained' };

export type LineTraces = {
  horizontal: LineTrace;
  vertical: LineTrace;
};

export type LineClassification = {
  kind: LineKind;
  onHorizontalPlane: boolean;
  onVerticalPlane: boolean;
  onFirstBisector: boolean;
  onSecondBisector: boolean;
};

export function createLine(a: Point3, b: Point3, epsilon?: number): Line3 | null;
export function toPaperLine(line: Line3, epsilon?: number): LineProjections;
export function getLineTraces(line: Line3, epsilon?: number): LineTraces;
export function classifyLine(line: Line3, epsilon?: number): LineClassification;
export function isPointOnLine(point: Point3, line: Line3, epsilon?: number): boolean;
```

```ts
// src/domain/segment.ts
import type { PaperPoint, Point3 } from './point';

export type Segment3 = {
  start: Point3;
  end: Point3;
};

export type SegmentProjection = {
  start: PaperPoint;
  end: PaperPoint;
};

export type SegmentProjections = {
  horizontal: SegmentProjection;
  vertical: SegmentProjection;
};

export function createSegment(start: Point3, end: Point3): Segment3 | null;
export function getSegmentProjections(segment: Segment3): SegmentProjections;
export function getSegmentLength(segment: Segment3): number;
export function isPointOnSegment(point: Point3, segment: Segment3, epsilon?: number): boolean;
```

Convenciones de recta:

- **Construcción:** `createLine(a, b, epsilon = DEFAULT_EPSILON)` devuelve `null` si alguna coordenada de `a` o `b` no es finita o si `|b - a| <= epsilon`. Si es válida, devuelve copias nuevas con `through = a` y `direction = b - a` sin normalizar. `through` y `direction` son siempre finitos y `|direction| > 0` para una recta construida con `createLine`.
- **Dirección unitaria interna:** las funciones que comparan componentes o distancias normalizan `u = direction / |direction|`. Las comparaciones de componentes usan `|u.componente| <= epsilon`, de modo que el resultado no depende de la longitud usada al crear la recta.
- **Tolerancia:** todas las comparaciones usan `<= epsilon`. Cada función con comparaciones acepta un `epsilon` opcional que sustituye a `DEFAULT_EPSILON`; los valores no finitos o no positivos de `epsilon` quedan fuera del contrato y no se usan en tests.
- **Proyección horizontal:** `toPaperLine` proyecta `through` a `(through.x, through.y)` y `direction` a `(direction.x, direction.y)`. Si `|u.x| <= epsilon` y `|u.y| <= epsilon`, devuelve `{ kind: 'point', position: { x: through.x, y: through.y } }`; si no, devuelve `{ kind: 'line', through, direction }` con la dirección proyectada sin normalizar.
- **Proyección vertical:** proyecta `through` a `(through.x, -through.z)` y `direction` a `(direction.x, -direction.z)`. Si `|u.x| <= epsilon` y `|u.z| <= epsilon`, devuelve `{ kind: 'point', position: { x: through.x, y: -through.z } }`; si no, devuelve `{ kind: 'line', through, direction }`.
- **Casos de proyección:** una recta vertical produce proyección horizontal `point` y vertical `line`; una recta de punta produce horizontal `line` y vertical `point`; una recta de perfil produce dos proyecciones `line` verticales en papel con la misma `x = through.x`; una recta paralela a LT produce dos proyecciones `line` paralelas a LT, coincidentes con la LT si la recta está contenida en ella.
- **Trazas:** `getLineTraces` devuelve la intersección con PH (`horizontal`, plano `z = 0`) y con PV (`vertical`, plano `y = 0`). Una traza `point` es el punto 3D de intersección; sus posiciones en papel se obtienen con `toPaper` de SPEC 02.
- **Traza horizontal:** si `|u.z| <= epsilon`, devuelve `contained` cuando `|through.z| <= epsilon` y `none` en otro caso. Si no, calcula `t = -through.z / direction.z` y devuelve `{ kind: 'point', point: { x: through.x + t * direction.x, y: through.y + t * direction.y, z: 0 } }`.
- **Traza vertical:** si `|u.y| <= epsilon`, devuelve `contained` cuando `|through.y| <= epsilon` y `none` en otro caso. Si no, calcula `t = -through.y / direction.y` y devuelve `{ kind: 'point', point: { x: through.x + t * direction.x, y: 0, z: through.z + t * direction.z } }`.
- **Casos de trazas:** una recta paralela a LT fuera de PH y PV no tiene trazas (`none` en ambas); una recta contenida en LT tiene `contained` en ambas; una recta horizontal contenida en PH tiene traza horizontal `contained` y vertical finita si no es paralela a PV; una recta frontal contenida en PV tiene traza vertical `contained` y horizontal finita; una recta de perfil tiene ambas trazas finitas en la misma `x`, que pueden coincidir si la recta corta la LT.
- **Clasificación por dirección:** con `u` unitaria, sean `xZero = |u.x| <= epsilon`, `yZero = |u.y| <= epsilon` y `zZero = |u.z| <= epsilon`. `classifyLine` asigna un único `kind` según el patrón de componentes nulas:

| `kind` | Patrón de dirección | Nombre en español |
| --- | --- | --- |
| `oblique` | `!xZero && !yZero && !zZero` | oblicua |
| `horizontal` | `!xZero && !yZero && zZero` | horizontal |
| `frontal` | `!xZero && yZero && !zZero` | frontal |
| `parallel-to-ground-line` | `!xZero && yZero && zZero` | paralela a LT |
| `profile` | `xZero && !yZero && !zZero` | de perfil |
| `vertical` | `xZero && yZero && !zZero` | vertical (perpendicular a PH) |
| `perpendicular-to-vertical-plane` | `xZero && !yZero && zZero` | de punta (perpendicular a PV) |

- **Banderas de pertenencia:** `onHorizontalPlane = zZero && |through.z| <= epsilon`; `onVerticalPlane = yZero && |through.y| <= epsilon`; `onFirstBisector = |through.y - through.z| <= epsilon && |u.y - u.z| <= epsilon`; `onSecondBisector = |through.y + through.z| <= epsilon && |u.y + u.z| <= epsilon`. Las banderas son independientes de `kind`; por ejemplo, una recta contenida en LT tiene `kind: 'parallel-to-ground-line'` y las cuatro banderas en `true`.
- **Pertenencia punto-recta:** `isPointOnLine(point, line, epsilon = DEFAULT_EPSILON)` calcula `v = point - through`, `s = v · u` y la distancia perpendicular `|v - s * u|`; devuelve `true` si y solo si esa distancia es `<= epsilon`. No depende de la escala de `direction` ni de que el punto esté entre dos puntos concretos.

Convenciones de segmento:

- **Construcción:** `createSegment(start, end)` devuelve `null` si alguna coordenada no es finita; en caso contrario devuelve copias nuevas con `start` y `end`. Los extremos coincidentes son válidos y representan un segmento de longitud cero.
- **Proyecciones acotadas:** `getSegmentProjections` devuelve la proyección horizontal con `start = (start.x, start.y)` y `end = (end.x, end.y)`, y la vertical con `start = (start.x, -start.z)` y `end = (end.x, -end.z)`. No usa unión `line | point`: un extremo puede colapsar con el otro y ambos extremos se conservan siempre.
- **Longitud:** `getSegmentLength` devuelve la distancia euclídea 3D `|end - start|`, que es `0` para un segmento degenerado.
- **Pertenencia punto-segmento:** `isPointOnSegment(point, segment, epsilon = DEFAULT_EPSILON)` calcula `d = end - start` y `L = |d|`. Si `L <= epsilon`, devuelve `true` si y solo si `|point - start| <= epsilon`. Si `L > epsilon`, con `u = d / L`, `v = point - start`, `s = v · u`, devuelve `true` si y solo si `|v - s * u| <= epsilon` y `s >= -epsilon` y `s <= L + epsilon`. Los extremos están incluidos.

## Plan de implementación

1. **Tipos base y construcción de recta.** Crear `src/domain/line.ts` con `LINE_KINDS`, `LineKind`, `Line3`, `createLine` y `src/domain/line.test.ts`. Cubrir puntos finitos, coordenadas no finitas, puntos coincidentes exactos, distancia igual a `epsilon`, distancia justo por encima, `epsilon` personalizado y dirección `b - a` sin normalizar. Verificación: `npm run test -- src/domain/line.test.ts` y `npm run typecheck` pasan.
2. **Proyecciones de recta en papel.** Añadir `LINE_PROJECTION_KINDS`, `LineProjectionKind`, `LineProjection`, `LineProjections` y `toPaperLine`. Ampliar `line.test.ts` con proyecciones de recta oblicua, horizontal, frontal, paralela a LT, de perfil, vertical, de punta, recta contenida en LT, colapso por tolerancia y dirección proyectada sin normalizar. Verificación: `npm run test -- src/domain/line.test.ts` y `npm run typecheck` pasan.
3. **Trazas horizontal y vertical.** Añadir `LINE_TRACE_KINDS`, `LineTraceKind`, `LineTrace`, `LineTraces` y `getLineTraces`. Añadir tests de trazas finitas con coordenada de plano exactamente `0` y pertenencia a la recta, rectas paralelas a PH/PV con `none`, rectas contenidas con `contained`, recta contenida en LT con `contained` en ambas, recta de perfil con trazas en la misma `x`, y `epsilon` personalizado en los límites de paralelismo y contención. Verificación: `npm run test -- src/domain/line.test.ts` y `npm run typecheck` pasan.
4. **Clasificación de rectas.** Añadir `LineClassification` y `classifyLine`. Ampliar `line.test.ts` con un caso representativo de cada uno de los siete `kind`, invariancia ante signo de dirección y traslación, banderas de PH/PV/bisectores, recta de LT con las cuatro banderas activas, rectas paralelas a planos o bisectores pero no contenidas, y límites dentro/fuera de `epsilon` con `epsilon` personalizado. Verificación: `npm run test -- src/domain/line.test.ts` y `npm run typecheck` pasan.
5. **Pertenencia punto-recta.** Añadir `isPointOnLine`. Añadir tests de puntos sobre la recta con parámetros positivos y negativos, punto exterior, distancia exactamente igual a `epsilon`, distancia justo superior, dirección escalada y `epsilon` personalizado. Verificación: `npm run test -- src/domain/line.test.ts` y `npm run typecheck` pasan.
6. **Segmento: construcción, proyecciones y longitud.** Crear `src/domain/segment.ts` con `Segment3`, `SegmentProjection`, `SegmentProjections`, `createSegment`, `getSegmentProjections` y `getSegmentLength`, y `src/domain/segment.test.ts`. Cubrir validación de finitud, extremos coincidentes permitidos, proyecciones de un segmento 3D, segmento vertical o de punta con una proyección colapsada, segmento de longitud cero y longitud euclídea conocida. Verificación: `npm run test -- src/domain/segment.test.ts` y `npm run typecheck` pasan.
7. **Pertenencia punto-segmento.** Añadir `isPointOnSegment`. Ampliar `segment.test.ts` con extremos incluidos, punto interior, punto colineal más allá de cada extremo, punto fuera de la recta dentro del intervalo de proyección, punto justo fuera del extremo dentro de `epsilon`, segmento de longitud cero y `epsilon` personalizado. Verificación: `npm run test -- src/domain/segment.test.ts` y `npm run typecheck` pasan.
8. **Cierre de calidad.** Revisar exports públicos y nombres, confirmar que no hay imports de React, Three.js, Zustand, DOM ni Tauri, que no cambian `src/domain/point.ts`, `document.ts`, el esquema ni `package.json`, y ejecutar `npm run format` si hace falta. Verificación: `npm run check` termina con código 0.

## Criterios de aceptación

- [x] `src/domain/line.ts` exporta `LINE_KINDS`, `LineKind`, `LINE_PROJECTION_KINDS`, `LineProjectionKind`, `LINE_TRACE_KINDS`, `LineTraceKind`, `Line3`, `LineProjection`, `LineProjections`, `LineTrace`, `LineTraces`, `LineClassification`, `createLine`, `toPaperLine`, `getLineTraces`, `classifyLine` e `isPointOnLine`.
- [x] `createLine` devuelve `null` si alguna coordenada no es finita o si la distancia entre `a` y `b` es `<= epsilon`; acepta una recta con distancia justo superior y `epsilon` personalizado.
- [x] Una `Line3` válida contiene copias de `a` y `b` con `through = a` y `direction = b - a` sin normalizar; no comparte referencias mutables con las entradas.
- [x] `toPaperLine` devuelve proyecciones `line | point` con `(x, y)` para la horizontal y `(x, -z)` para la vertical, usando la dirección proyectada sin normalizar cuando no hay colapso.
- [x] Una recta vertical colapsa la proyección horizontal a `{ kind: 'point', position: { x: through.x, y: through.y } }`; una recta de punta colapsa la vertical a `{ kind: 'point', position: { x: through.x, y: -through.z } }`.
- [x] Una recta de perfil devuelve dos proyecciones `line` verticales en papel con `x = through.x`; una recta paralela a LT devuelve dos proyecciones `line` paralelas a LT y coincidentes con la LT si está contenida en ella.
- [x] `getLineTraces` devuelve `point | none | contained` para PH y PV; toda traza `point` tiene la coordenada del plano exactamente a `0` y satisface la ecuación de la recta.
- [x] Una recta paralela a PH/PV sin estar contenida devuelve `none` en la traza correspondiente; una recta contenida en PH/PV devuelve `contained`; una recta contenida en LT devuelve `contained` en ambas.
- [x] `classifyLine` asigna exactamente uno de los siete `kind` según el patrón de componentes nulas de la dirección unitaria; el resultado no cambia al invertir la dirección, trasladar la recta ni cambiar su escala de dirección.
- [x] `classifyLine` calcula `onHorizontalPlane`, `onVerticalPlane`, `onFirstBisector` y `onSecondBisector` con las fórmulas de la especificación, incluyendo una recta contenida en LT con las cuatro banderas activas y una recta paralela a un bisector pero no contenida con la bandera en `false`.
- [x] Las comparaciones de dirección y pertenencia usan `<= epsilon`, respetan `DEFAULT_EPSILON` por defecto y aceptan un `epsilon` personalizado; los tests cubren valores en el límite y justo fuera.
- [x] `isPointOnLine` devuelve `true` para puntos de la recta en cualquier parámetro, `true` con distancia perpendicular exactamente igual a `epsilon`, `false` por encima y es independiente de la escala de `direction`.
- [x] `src/domain/segment.ts` exporta `Segment3`, `SegmentProjection`, `SegmentProjections`, `createSegment`, `getSegmentProjections`, `getSegmentLength` e `isPointOnSegment`.
- [x] `createSegment` devuelve `null` con coordenadas no finitas, acepta extremos coincidentes y devuelve copias nuevas de `start` y `end`.
- [x] `getSegmentProjections` conserva ambos extremos proyectados en horizontal y vertical, incluso cuando coinciden; `getSegmentLength` devuelve la distancia euclídea 3D y `0` para un segmento degenerado.
- [x] `isPointOnSegment` incluye ambos extremos y el interior, rechaza puntos colineales fuera del segmento y puntos fuera de la recta, admite tolerancia en los extremos y trata un segmento de longitud `<= epsilon` como un punto con radio `epsilon`.
- [x] `src/domain/line.test.ts` y `src/domain/segment.test.ts` se ejecutan en entorno node con Vitest y cubren los casos normal, límite y degenerado descritos en el plan.
- [x] No hay cambios en `src/domain/point.ts`, `src/domain/document.ts`, `src/domain/document-schema.ts`, `package.json`, `docs/` ni en la UI; `src/domain/line.ts` y `src/domain/segment.ts` no importan React, Three.js, Zustand, DOM ni APIs de Tauri.
- [x] `npm run check` termina con código 0 sin dependencias nuevas.

## Decisiones tomadas y descartadas

- **Sí: solo geometría pura en F6.** `line.ts` y `segment.ts` no conocen documento, comandos ni UI; F7 añadirá entidades, esquema y comandos al conectar las herramientas y deberá actualizar entidad y aristas en el mismo comando según SPEC 04.
- **No: añadir `LineEntity`, `SegmentEntity`, esquema v3 o comandos en F6.** Ampliaría el alcance con migraciones y operaciones de documento que el roadmap agrupa con las herramientas de F7.
- **Sí: módulos separados `line.ts` y `segment.ts`.** Cada archivo tiene una responsabilidad clara; el segmento no depende de la recta salvo por tipos compartidos de `point.ts`.
- **Sí: `Line3 = { through, direction }` con dirección `b - a` sin normalizar.** Evita redondeos innecesarios al construir y permite normalizar solo donde la tolerancia lo necesita.
- **No: `Line3 = { a, b }` o dirección normalizada en el valor almacenado.** El primero recalcula la dirección en cada operación; el segundo introduce redondeo en la construcción sin aportar precisión.
- **Sí: constructores devuelven `null` para entradas inválidas.** Sigue la convención de `fromPaper` en `point.ts` y mantiene la geometría pura sin acoplarla a `DomainResult` ni a excepciones.
- **No: reutilizar `DomainResult` o lanzar excepciones en los constructores geométricos.** Mezcla errores de documento con geometría pura o rompe el estilo sin excepciones del dominio.
- **Sí: recta estricta con puntos coincidentes y segmento de longitud cero permitido.** La definición de recta exige dos puntos no coincidentes; un segmento entre dos puntos puede degenerar en un punto útil para previews y aristas.
- **Sí: proyecciones de recta como unión `line | point`.** Representa explícitamente rectas infinitas y proyecciones colapsadas sin ecuaciones implícitas ni ambigüedad de dos puntos iguales.
- **No: ecuaciones implícitas `Ax + By + C = 0` para proyecciones.** Añaden normalización y casos degenerados innecesarios para el render y los tests actuales.
- **Sí: recta de perfil con dos proyecciones `line` verticales iguales en `x`, sin objeto especial.** La coincidencia en papel es una consecuencia geométrica que F7 podrá renderizar sin deduplicar el modelo.
- **Sí: trazas como punto 3D con estado `none`/`contained`.** Mantiene el modelo 3D como fuente de verdad; las posiciones en papel se derivan con `toPaper` y no se duplican.
- **No: trazas como `Point3 | null` o como puntos de papel.** `null` confusiona ausencia de intersección con contención, y los puntos de papel duplican información derivada.
- **Sí: `kind` direccional exclusivo más banderas de pertenencia.** Evita ambigüedad en rectas que cumplen varias propiedades (por ejemplo, paralela a LT y contenida en PH/PV) y sigue el patrón de `classifyPoint`.
- **Sí: `vertical` es perpendicular a PH y `perpendicular-to-vertical-plane` es la recta de punta perpendicular a PV.** Los identificadores ingleses describen la dirección geométrica y evitan depender de la abreviatura española.
- **Sí: clasificación con dirección unitaria.** Hace que los umbrales de componentes nulas sean independientes de la escala de `direction`.
- **Sí: pertenencia a bisectores comprobando punto de paso y dirección.** Una recta está contenida en el plano si ambos cumplen la ecuación del bisector dentro de `epsilon`; no basta con una dirección paralela.
- **Sí: pertenencia punto-recta por distancia perpendicular y punto-segmento con extremos incluidos.** Son verificables, no dependen de parámetros concretos y cubren el segmento degenerado.
- **No: clasificación o trazas propias del segmento.** El segmento es una entidad acotada; si F7 necesita esos datos, construye una `Line3` con sus extremos.
- **No: nuevas dependencias ni cambios en documentación.** La arquitectura ya describe rectas y segmentos y F6 no cambia comandos ni comportamiento visible.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Una recta casi paralela a un plano genera coordenadas enormes al dividir por una componente de dirección diminuta. | Comprobar `|u.z| <= epsilon` o `|u.y| <= epsilon` antes de dividir y devolver `none` o `contained`; cubrir el límite con tests. |
| El cálculo de una traza deja una coordenada residual distinta de cero por coma flotante. | Fijar explícitamente `z: 0` o `y: 0` en el punto devuelto y verificar la pertenencia al plano en tests. |
| Las proyecciones de una recta de perfil coinciden en papel y pueden parecer un error de render. | Devolver ambas proyecciones explícitamente y cubrir el caso en tests; F7 decidirá cómo dibujarlas sin alterar el modelo. |
| Confusión entre recta vertical y recta de punta. | Documentar las fórmulas de dirección y proyección colapsada, usar identificadores descriptivos y probar ambos colapsos. |
| La tolerancia aplicada a componentes sin normalizar depende de la longitud de la dirección. | Normalizar `direction` internamente para clasificación, trazas, colapso y pertenencia; probar con direcciones escaladas y `epsilon` personalizado. |
| Un llamador construye manualmente una `Line3` con dirección nula o no finita. | `createLine` es la frontera de validación documentada; las funciones derivadas presuponen una `Line3` válida y los tests construyen siempre con `createLine`. |
| F7 olvida la integración atómica de entidades derivadas y aristas. | Registrar en la especificación que F7 debe añadir la entidad y sus dependencias en el mismo comando y validar extremos en el esquema, según el riesgo de SPEC 04. |

## Qué **no** entra en esta especificación

- Entidades de recta y segmento en el documento, esquema Zod v3, migración, comandos, historial y aristas de dependencia (F7).
- Herramientas, preview, snapping, renderizado, etiquetas, inspector, borrado seguro y E2E de rectas y segmentos (F7).
- Planos, trazas de plano, relaciones punto-plano y recta-plano (F8-F9).
- Vista 3D, plegado, rayos de proyección (F11), archivos y autoguardado (F12), exportación (F13), Tauri (F14), temas y pulido (F15), QA final (F16).
- Intersecciones, paralelismo, perpendicularidad, distancias y ángulos entre entidades.
- Clasificación o trazas propias de segmentos acotados.
- Cambios en `src/domain/point.ts`, `document.ts`, el esquema del documento, la UI, `docs/` o `package.json`.

Cada uno de esos puntos, si aplica, va en su propia spec o fase.
