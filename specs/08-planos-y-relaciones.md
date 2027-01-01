# SPEC 08 — Fase 8: planos y relaciones (dominio)

> **Status:** Implemented
> **Depends on:** SPEC 01, SPEC 06
> **Date:** 2027-01-01
> **Objective:** Modelar en `src/domain/plane.ts` el plano definido por puntos, rectas o trazas directas, con trazas `P`/`P′`, clasificación, pertenencia y paralelismo con tolerancia explícita.

## Por qué existe esta especificación

F1 fijó el punto 3D y sus proyecciones, y F6 fijó la recta y el segmento como geometría pura. F8 introduce la tercera entidad fundamental del sistema diédrico: el plano. El roadmap agrupa F8 con «Planos y relaciones (dominio)», de modo que esta spec cierra únicamente el contrato geométrico y deja para F9 la integración con el documento versionado, las herramientas de creación, el renderizado de trazas y el inspector.

El modelo 3D sigue siendo la fuente de verdad. Un plano se guarda como punto de paso y normal sin normalizar, y sus trazas `P` (sobre PH) y `P′` (sobre PV), su clasificación y sus relaciones se derivan siempre en dominio. Las cuatro formas de definición admitidas por el roadmap (tres puntos no alineados, punto y recta, dos rectas que se cortan o son paralelas, y trazas directas) convergen en un único tipo `Plane3`, sin duplicar representaciones ni almacenar proyecciones.

La frontera de validación son los constructores: devuelven `null` ante entradas no finitas o definiciones degeneradas (puntos colineales, punto sobre la recta, rectas alabeadas o coincidentes, trazas incompatibles). Todas las comparaciones usan `epsilon` explícito con `DEFAULT_EPSILON` por defecto, y las comparaciones de direcciones y normales usan vectores unitarios internos para no depender de la escala.

## Alcance

**Dentro:**

- Módulo puro `src/domain/plane.ts` con `Plane3`, creación validada y constructores desde tres puntos, punto y recta, dos rectas y trazas directas.
- Trazas horizontal y vertical en papel como `line | none | contained`, con `getPlaneTraces` y `createPlaneFromTraces`.
- Clasificación de planos con `kind` exclusivo más banderas independientes de pertenencia a PH, PV y LT.
- Pertenencia punto-plano, paralelismo recta-plano, pertenencia recta-plano y paralelismo plano-plano con tolerancia explícita.
- Rechazo de definiciones degeneradas y casos límite: puntos colineales o coincidentes, punto perteneciente a la recta, rectas coincidentes, paralelas y alabeadas, planos paralelos o contenidos en PH/PV/LT, planos de perfil y trazas colapsadas.
- Tests unitarios en `src/test/domain/plane.test.ts` en entorno node con Vitest para todas las funciones, casos normales, límites de tolerancia y degenerados.
- Cierre de calidad con `npm run check` sin añadir dependencias.
- Cierre documental de fase en `README.md`, `AGENTS.md`, `docs/ROADMAP.md`, `docs/DECISIONS.md`, `docs/ARCHITECTURE.md` y en esta spec (`Status` `Implemented` y criterios marcados), ejecutado solo en la fase de implementación.

**Fuera del alcance (para specs futuras):**

- `PlaneEntity`, documento `schemaVersion: 4`, migración v3→v4, comandos `create-plane`/`set-*`, aristas de dependencia, propagación y borrado seguro (F9).
- Herramienta de planos en `ToolRail`, creación por clics, escena de papel, trazas `P`/`P′` en SVG, etiquetas, selección, inspector y E2E (F9).
- Comprobaciones de pertenencia en la UI durante la selección y sus textos en español (F9).
- Intersección recta-plano, intersección entre dos planos, ángulos y distancias entre entidades, fuera del MVP.
- Modificaciones en `src/domain/point.ts`, `src/domain/line.ts`, `src/domain/segment.ts`, `src/domain/document.ts`, `src/domain/document-schema.ts`, `src/domain/dependencies.ts`, `package.json` ni en ningún archivo de UI.
- Vista 3D, capas, estilos, guías 2D, persistencia de archivos, exportación, Tauri, temas y QA final.

## Modelo de datos

Esta especificación reutiliza sin cambios `src/domain/point.ts` (`Point3`, `PaperPoint`, `DEFAULT_EPSILON = 1e-9`, `toPaper`), `src/domain/line.ts` (`Line3`, `createLine`, `isPointOnLine`) y `src/domain/segment.ts` (`Segment3`). `src/domain/plane.ts` no importa React, Three.js, Zustand, DOM ni APIs de Tauri.

```ts
// src/domain/plane.ts
import { DEFAULT_EPSILON, type PaperPoint, type Point3 } from './point';
import type { Line3 } from './line';

export const PLANE_KINDS = {
  OBLIQUE: 'oblique',
  PARALLEL_TO_HORIZONTAL_PLANE: 'parallel-to-horizontal-plane',
  PARALLEL_TO_VERTICAL_PLANE: 'parallel-to-vertical-plane',
  PERPENDICULAR_TO_HORIZONTAL_PLANE: 'perpendicular-to-horizontal-plane',
  PERPENDICULAR_TO_VERTICAL_PLANE: 'perpendicular-to-vertical-plane',
  PROFILE: 'profile',
  PARALLEL_TO_GROUND_LINE: 'parallel-to-ground-line',
  CONTAINS_GROUND_LINE: 'contains-ground-line',
} as const;

export type PlaneKind = (typeof PLANE_KINDS)[keyof typeof PLANE_KINDS];

export const PLANE_TRACE_KINDS = {
  LINE: 'line',
  NONE: 'none',
  CONTAINED: 'contained',
} as const;

export type PlaneTraceKind = (typeof PLANE_TRACE_KINDS)[keyof typeof PLANE_TRACE_KINDS];

export type Plane3 = {
  point: Point3;
  normal: Point3; // n, not normalized
};

export type PlaneTrace =
  | { kind: 'line'; through: PaperPoint; direction: PaperPoint }
  | { kind: 'none' }
  | { kind: 'contained' };

export type PlaneTraces = {
  horizontal: PlaneTrace; // P, intersection with PH abatido a (x, y)
  vertical: PlaneTrace; // P′, intersection with PV en (x, -z)
};

export type PlaneClassification = {
  kind: PlaneKind;
  onHorizontalPlane: boolean;
  onVerticalPlane: boolean;
  containsGroundLine: boolean;
};

export function createPlane(point: Point3, normal: Point3, epsilon?: number): Plane3 | null;
export function createPlaneFromThreePoints(
  a: Point3,
  b: Point3,
  c: Point3,
  epsilon?: number,
): Plane3 | null;
export function createPlaneFromPointAndLine(
  point: Point3,
  line: Line3,
  epsilon?: number,
): Plane3 | null;
export function createPlaneFromTwoLines(
  first: Line3,
  second: Line3,
  epsilon?: number,
): Plane3 | null;
export function createPlaneFromTraces(
  horizontal: PlaneTrace,
  vertical: PlaneTrace,
  epsilon?: number,
): Plane3 | null;
export function getPlaneTraces(plane: Plane3, epsilon?: number): PlaneTraces;
export function classifyPlane(plane: Plane3, epsilon?: number): PlaneClassification;
export function isPointOnPlane(point: Point3, plane: Plane3, epsilon?: number): boolean;
export function isLineParallelToPlane(line: Line3, plane: Plane3, epsilon?: number): boolean;
export function isLineOnPlane(line: Line3, plane: Plane3, epsilon?: number): boolean;
export function isPlaneParallelToPlane(
  first: Plane3,
  second: Plane3,
  epsilon?: number,
): boolean;
```

Convenciones generales:

- **Ecuación:** con `n = plane.normal` sin normalizar y `u = n / |n|`, el plano es `n · (p - plane.point) = 0`, equivalente a `u · p = delta` con `delta = u · plane.point` (distancia firmada al origen). Las funciones internas trabajan con `u` y `delta` para que las tolerancias no dependan de la escala de `n`.
- **Tolerancia:** todas las comparaciones usan `<= epsilon` con `epsilon = DEFAULT_EPSILON` por defecto. Los valores no finitos o no positivos de `epsilon` quedan fuera del contrato.
- **Copias defensivas:** `createPlane` devuelve copias nuevas de `point` y `normal`, sin compartir referencias con las entradas.
- **Validación de `createPlane`:** devuelve `null` si alguna coordenada de `point` o `normal` no es finita o si `|normal| <= epsilon`. Todos los constructores devuelven `Plane3 | null`; las funciones derivadas presuponen un `Plane3` válido construido por ellos.
- **Producto vectorial:** `cross(a, b) = (a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x)`.

Constructores:

- **`createPlaneFromThreePoints(a, b, c, epsilon)`:** rechaza entradas no finitas; calcula `ab = b - a` y `ac = c - a`, normaliza ambos a `uab` y `uac`, y forma `n = cross(uab, uac)`. Si `|n| <= epsilon` (puntos colineales o coincidentes) devuelve `null`. En otro caso devuelve `createPlane(a, n, epsilon)`. El normal resultante es perpendicular al plano y su magnitud no depende del tamaño del triángulo.
- **`createPlaneFromPointAndLine(point, line, epsilon)`:** valida `point` finito y `line` con dirección finita y no nula (`createLine(line.through, ...)` no aplica; se comprueba `Number.isFinite` de `line.direction` y `|line.direction| > epsilon`). Sea `ul = line.direction / |line.direction|` y `v = point - line.through`. Calcula `n = cross(ul, v)`. Si `|n| <= epsilon` (el punto pertenece a la recta dentro de `epsilon`, luego hay infinitos planos) devuelve `null`. En otro caso devuelve `createPlane(line.through, n, epsilon)`.
- **`createPlaneFromTwoLines(first, second, epsilon)`:** valida ambas rectas con coordenadas finitas y dirección no nula. Sean `ua` y `ub` sus direcciones unitarias, `crossDir = cross(ua, ub)` y `sin = |crossDir|`.
  - Si `sin > epsilon` (direcciones no paralelas): las rectas deben ser coplanarias, es decir `|(second.through - first.through) · (crossDir / sin)| <= epsilon`. Si no, son alabeadas y devuelve `null`. Si sí, devuelve `createPlane(first.through, crossDir, epsilon)`.
  - Si `sin <= epsilon` (direcciones paralelas): sea `v = second.through - first.through` y `n = cross(ua, v)`. Si `|n| <= epsilon` las rectas coinciden dentro de `epsilon` y hay infinitos planos, así que devuelve `null`. En otro caso devuelve `createPlane(first.through, n, epsilon)`.
- **`createPlaneFromTraces(horizontal, vertical, epsilon)`:** reconstruye el plano a partir de sus trazas en papel y sirve de inversa de `getPlaneTraces` salvo en los casos ambiguos documentados. Reglas por `kind`:
  - `line + line`: para cada traza se calcula su intersección con LT (`Y = 0` en papel H `(x, y)` y en papel V `(x, Y)`). Una traza es paralela a LT si `|direction.y| <= epsilon`, con `offset = through.y`; en otro caso `x = through.x - (through.y * direction.x) / direction.y`.
    - Si ninguna es paralela a LT: exige `|xHorizontal - xVertical| <= epsilon`, toma `point = { x: (xHorizontal + xVertical) / 2, y: 0, z: 0 }`, construye las direcciones 3D `dh = { x: horizontal.direction.x, y: horizontal.direction.y, z: 0 }` y `dv = { x: vertical.direction.x, y: 0, z: -vertical.direction.y }`, normaliza ambas y devuelve `createPlane(point, cross(dh, dv), epsilon)` si `|cross| > epsilon`; si no, devuelve `null`.
    - Si ambas son paralelas a LT: con `yH = horizontal.through.y` y `zV = -vertical.through.y`, exige `|yH| > epsilon || |zV| > epsilon` (si ambos son `0`, ambas trazas son LT y hay infinitos planos). Devuelve `createPlane({ x: 0, y: yH, z: 0 }, { x: 0, y: zV, z: yH }, epsilon)`.
    - Si solo una es paralela a LT: devuelve `null`.
  - `none + line`: exige `|vertical.direction.y| <= epsilon` y devuelve `createPlane({ x: 0, y: 0, z: -vertical.through.y }, { x: 0, y: 0, z: 1 }, epsilon)` (plano paralelo a PH, `z = -vertical.through.y`).
  - `line + none`: exige `|horizontal.direction.y| <= epsilon` y devuelve `createPlane({ x: 0, y: horizontal.through.y, z: 0 }, { x: 0, y: 1, z: 0 }, epsilon)` (plano paralelo a PV, `y = horizontal.through.y`).
  - Cualquier `contained` o `none + none`: devuelve `null`. Un plano que coincide con PH o con PV tiene ambas trazas `contained` sobre LT, de modo que las trazas no determinan un plano único y la definición directa se rechaza.

Trazas en `getPlaneTraces(plane, epsilon)`:

- **Traza horizontal `P` (intersección con PH, `z = 0`):** con `u = (ux, uy, uz)` y `delta = u · plane.point`, la recta en PH satisface `ux * x + uy * y = delta`.
  - Si `|ux| <= epsilon && |uy| <= epsilon`: el plano es paralelo a PH; devuelve `contained` si `|delta| <= epsilon` (el plano es PH) y `none` en otro caso.
  - En otro caso devuelve `{ kind: 'line', through, direction }` con `direction = { x: -uy, y: ux }` sin normalizar, y `through = |uy| > epsilon ? { x: 0, y: delta / uy } : { x: delta / ux, y: 0 }`.
- **Traza vertical `P′` (intersección con PV, `y = 0`):** en papel vertical `(x, Y)` con `Y = -z`, la recta satisface `ux * x - uz * Y = delta`.
  - Si `|ux| <= epsilon && |uz| <= epsilon`: el plano es paralelo a PV; devuelve `contained` si `|delta| <= epsilon` (el plano es PV) y `none` en otro caso.
  - En otro caso devuelve `{ kind: 'line', through, direction }` con `direction = { x: uz, y: ux }` sin normalizar, y `through = |ux| > epsilon ? { x: delta / ux, y: 0 } : { x: 0, y: -delta / uz }`.
- **Coherencia:** toda traza `line` satisface la ecuación del plano al elevarla a 3D (`(x, y, 0)` para `P`, `(x, 0, -Y)` para `P′`), y las trazas `line` de un plano que corta LT se intersectan en papel en el mismo `x` sobre `Y = 0`.

Clasificación en `classifyPlane(plane, epsilon)`:

- Se definen `xZero = |ux| <= epsilon`, `yZero = |uy| <= epsilon`, `zZero = |uz| <= epsilon`, sobre la normal unitaria `u`.
- Banderas independientes: `onHorizontalPlane = xZero && yZero && |delta| <= epsilon` (plano PH), `onVerticalPlane = xZero && zZero && |delta| <= epsilon` (plano PV), `containsGroundLine = xZero && |delta| <= epsilon` (contiene LT: `y = 0, z = 0` para todo `x`).
- `kind` exclusivo por prioridad de especificidad:

| Prioridad | Condición | `kind` | Nombre en español |
| --- | --- | --- | --- |
| 1 | `xZero && yZero` | `parallel-to-horizontal-plane` | Paralelo a PH (o PH si `onHorizontalPlane`) |
| 2 | `xZero && zZero` | `parallel-to-vertical-plane` | Paralelo a PV (o PV si `onVerticalPlane`) |
| 3 | `!xZero && yZero && zZero` | `profile` | De perfil (`x = c`) |
| 4 | `xZero && |delta| <= epsilon` | `contains-ground-line` | Contiene LT (distinto de PH y PV) |
| 5 | `xZero` | `parallel-to-ground-line` | Paralelo a LT (sin contenerla) |
| 6 | `zZero` | `perpendicular-to-horizontal-plane` | Proyectante perpendicular a PH |
| 7 | `yZero` | `perpendicular-to-vertical-plane` | Proyectante perpendicular a PV |
| 8 | resto | `oblique` | Oblicuo |

Relaciones con tolerancia explícita:

- **`isPointOnPlane(point, plane, epsilon)`:** devuelve `true` si y solo si `|u · (point - plane.point)| <= epsilon`.
- **`isLineParallelToPlane(line, plane, epsilon)`:** con `ul = line.direction / |line.direction|`, devuelve `true` si y solo si `|u · ul| <= epsilon` (la dirección de la recta es perpendicular a la normal).
- **`isLineOnPlane(line, plane, epsilon)`:** devuelve `true` si y solo si `isPointOnPlane(line.through, plane, epsilon) && isLineParallelToPlane(line, plane, epsilon)`.
- **`isPlaneParallelToPlane(first, second, epsilon)`:** con `uFirst` y `uSecond` unitarias, devuelve `true` si y solo si `|cross(uFirst, uSecond)| <= epsilon` (incluye planos coincidentes).

## Plan de implementación

Cada paso deja `npm run typecheck` y los tests unitarios en verde y es commiteable de forma independiente. Las rutas de tests son las espejo reales bajo `src/test/`.

1. **Tipos base y `createPlane`.** Crear `src/domain/plane.ts` con `Plane3`, `createPlane` y helpers internos (`isFinitePoint`, `isFiniteVector`, `cross`, `getUnitNormal`, `getSignedOffset`), y `src/test/domain/plane.test.ts`. Cubrir copias defensivas, coordenadas no finitas, normal nula, normal con magnitud igual a `epsilon` y justo por encima, y `epsilon` personalizado. Verificación: `npm run test -- src/test/domain/plane.test.ts` y `npm run typecheck` pasan.
2. **Constructores desde puntos y rectas.** Añadir `createPlaneFromThreePoints`, `createPlaneFromPointAndLine` y `createPlaneFromTwoLines`. Ampliar `plane.test.ts` con tres puntos no alineados, colineales y coincidentes, punto fuera y sobre la recta, rectas que se cortan, paralelas distintas, coincidentes y alabeadas, invariancia ante escala de `normal` y de direcciones, y límites de `epsilon`. Verificación: `npm run test -- src/test/domain/plane.test.ts` y `npm run typecheck` pasan.
3. **Trazas `P`/`P′`.** Añadir `PLANE_TRACE_KINDS`, `PlaneTrace`, `PlaneTraces`, `getPlaneTraces` y `createPlaneFromTraces` según las reglas del modelo de datos. Ampliar `plane.test.ts` con trazas finitas de plano oblicuo y de perfil, trazas `none` y `contained` de planos paralelos y coincidentes con PH/PV, trazas paralelas a LT, corte en LT en el mismo `x`, rechazo de trazas incompatibles, `contained`, `none + none` y LT ambigua, e ida y vuelta `getPlaneTraces` → `createPlaneFromTraces` (con normal y punto equivalentes) para planos oblicuos, de perfil, paralelos a PH/PV y paralelos a LT. Verificación: `npm run test -- src/test/domain/plane.test.ts` y `npm run typecheck` pasan.
4. **Clasificación.** Añadir `PLANE_KINDS`, `PlaneKind`, `PlaneClassification` y `classifyPlane`. Ampliar `plane.test.ts` con un caso representativo de cada uno de los ocho `kind`, las tres banderas (PH, PV, contiene LT), invariancia ante signo y escala de la normal y traslación del punto de paso, y límites dentro y fuera de `epsilon` con `epsilon` personalizado. Verificación: `npm run test -- src/test/domain/plane.test.ts` y `npm run typecheck` pasan.
5. **Relaciones.** Añadir `isPointOnPlane`, `isLineParallelToPlane`, `isLineOnPlane` e `isPlaneParallelToPlane`. Ampliar `plane.test.ts` con puntos dentro y fuera a distancia exactamente `epsilon` y justo por encima, rectas contenidas, paralelas y secantes, recta con punto de paso fuera del plano pero dirección paralela, planos paralelos y coincidentes frente a planos que se cortan, y escala de normales y direcciones. Verificación: `npm run test -- src/test/domain/plane.test.ts` y `npm run typecheck` pasan.
6. **Cierre de calidad.** Revisar exports públicos y nombres, confirmar que `src/domain/plane.ts` solo importa de `./point` y `./line` que no hay imports de React, Three.js, Zustand, DOM ni Tauri, que no cambian archivos fuera del alcance y que `package.json` no gana dependencias. Verificación: `npm run check` termina con código 0.
7. **Cierre documental de fase (solo en la implementación de F8).** Actualizar únicamente en este paso de la fase de implementación, nunca durante la redacción de esta spec: en `README.md` la línea de estado a F0-F8 implementadas y siguiente F9; en `AGENTS.md` la viñeta `- **Estado:**` acorde; en `docs/ROADMAP.md` el estado general y el bloque `> **Estado:** Completada ([SPEC 08](../specs/08-planos-y-relaciones.md)).` tras el encabezado de Fase 8; en `docs/DECISIONS.md` una entrada con `- **Decisión:**`, `- **Motivo:**` y `- **Consecuencia:**` sobre la representación `point + normal` y las definiciones degeneradas; en `docs/ARCHITECTURE.md` la descripción del dominio geométrico para incluir `plane.ts`; y en `specs/08-planos-y-relaciones.md` cambiar `> **Status:** Draft` por `> **Status:** Implemented` y marcar todos los `- [ ]` verificados como `- [x]`. Verificación: `npm run lint` termina con código 0 y `git diff --stat` solo muestra archivos documentales de este paso.

## Criterios de aceptación

- [x] `src/domain/plane.ts` exporta `PLANE_KINDS`, `PlaneKind`, `PLANE_TRACE_KINDS`, `PlaneTraceKind`, `Plane3`, `PlaneTrace`, `PlaneTraces`, `PlaneClassification`, `createPlane`, `createPlaneFromThreePoints`, `createPlaneFromPointAndLine`, `createPlaneFromTwoLines`, `createPlaneFromTraces`, `getPlaneTraces`, `classifyPlane`, `isPointOnPlane`, `isLineParallelToPlane`, `isLineOnPlane` e `isPlaneParallelToPlane`.
- [x] `createPlane` devuelve `null` con coordenadas no finitas o `|normal| <= epsilon`, acepta `|normal| > epsilon` y devuelve copias nuevas de `point` y `normal`.
- [x] `createPlaneFromThreePoints` devuelve un plano válido para tres puntos no alineados y `null` para puntos colineales o coincidentes, con tolerancia independiente del tamaño del triángulo.
- [x] `createPlaneFromPointAndLine` devuelve un plano válido para un punto fuera de la recta y `null` cuando el punto pertenece a la recta dentro de `epsilon`.
- [x] `createPlaneFromTwoLines` devuelve un plano para rectas secantes coplanarias y para rectas paralelas distintas, y `null` para rectas alabeadas y coincidentes.
- [x] `createPlaneFromTraces` reconstruye planos a partir de dos trazas `line` que se cortan en LT o son paralelas a LT, de `none + line` para planos paralelos a PH y de `line + none` para planos paralelos a PV, y rechaza trazas incompatibles, `contained`, `none + none` y LT ambigua.
- [x] `getPlaneTraces` devuelve `P` en `(x, y)` y `P′` en `(x, -z)`, con `line | none | contained`, y toda traza `line` satisface la ecuación del plano elevada a 3D.
- [x] Para todo plano con trazas reconstruibles, `createPlaneFromTraces(getPlaneTraces(plane))` devuelve un plano paralelo y con la misma ecuación dentro de `epsilon`.
- [x] `classifyPlane` asigna exactamente uno de los ocho `kind` y calcula `onHorizontalPlane`, `onVerticalPlane` y `containsGroundLine` según las fórmulas de la especificación, con invariancia ante signo y escala de la normal.
- [x] `isPointOnPlane`, `isLineParallelToPlane`, `isLineOnPlane` e `isPlaneParallelToPlane` respetan `<= epsilon`, aceptan `epsilon` personalizado y son independientes de la escala de `normal` y de `direction`.
- [x] `src/test/domain/plane.test.ts` cubre los casos normal, límite y degenerado del plan y se ejecuta en entorno node con Vitest.
- [x] `src/domain/plane.ts` no importa React, Three.js, Zustand, DOM ni APIs de Tauri y no se modifica ningún archivo fuera del alcance ni `package.json`.
- [x] `npm run check` termina con código 0.

## Decisiones tomadas y descartadas

- **Sí: solo geometría pura en F8, sin documento v4 ni UI.** Coincide con el reparto del roadmap (F8 dominio, F9 herramientas y comprobaciones) y con el patrón de SPEC 06, manteniendo PRs pequeños y decisiones de esquema en la spec que las introduce.
- **No: `PlaneEntity`, migración v3→v4 o `create-plane` en F8.** Mezclar persistencia y comandos con las cuatro definiciones geométricas y las relaciones inflaría el alcance y obligaría a rehacer migraciones antes de validar el dominio.
- **Sí: `Plane3 = { point, normal }` con normal sin normalizar.** Representa cualquier plano sin restricciones de escala, es estable para el render futuro y permite derivar ecuación, trazas y pertenencia desde una única fuente.
- **No: ecuación `{ normal, constant }` o guardar los tres puntos base.** La forma implícita es menos legible para depurar, y los tres puntos base no representan de forma natural definiciones por punto+recta, dos rectas o trazas directas.
- **Sí: cuatro constructores dedicados que convergen en `Plane3`.** Cada definición del roadmap tiene una frontera de validación explícita y todos los consumidores reciben el mismo tipo.
- **No: una única función con un discriminador `definition: 'three-points' | ...`.** Obligaría a almacenar la definición original o a despachar en cada consulta sin aportar precisión geométrica.
- **Sí: constructores devuelven `null` ante definiciones degeneradas.** Sigue la convención de `createLine`, `createSegment` y `fromPaper`, sin mezclar geometría pura con `DomainResult` ni excepciones.
- **Sí: comparaciones sobre vectores unitarios internos.** Hace que colinealidad, paralelismo y pertenencia sean independientes de la escala de la normal y de las direcciones de entrada, como en SPEC 06.
- **Sí: trazas como `line | none | contained` en papel.** Distingue plano paralelo a un plano de proyecto sin intersección de plano contenido, y permite la definición directa por trazas sin almacenar proyecciones como verdad.
- **No: trazas como `Point3 | null` o como rectas 3D.** Una traza de plano es una recta, no un punto; `null` perdería la distinción entre paralelo y contenido, y las rectas 3D duplicarían información ya derivable del plano.
- **Sí: `createPlaneFromTraces` rechaza `contained` y LT ambigua.** PH, PV y cualquier plano que contiene LT producen trazas que no determinan un plano único; devolver `null` evita elegir arbitrariamente entre infinitas soluciones.
- **Sí: `kind` exclusivo por prioridad más tres banderas.** Separa geometría direccional de pertenencia exacta a PH, PV y LT, siguiendo el patrón de `classifyLine`; las banderas resuelven los casos límite sin añadir `kind` ambiguos.
- **No: un `kind` distinto para PH y PV o para cada proyectante.** Las banderas `onHorizontalPlane` y `onVerticalPlane` ya identifican PH y PV, y los dos tipos de proyectante se distinguen por el plano perpendicular correspondiente.
- **Sí: pertenencia recta-plano derivada de punto de paso y dirección.** No requiere muestrear puntos de la recta y es exacta dentro de `epsilon` para rectas infinitas.
- **No: intersección recta-plano ni intersección plano-plano en F8.** No aparecen en el roadmap de F8 y pertenecen a operaciones posteriores fuera del MVP.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Un producto vectorial de vectores casi paralelos amplifica errores de coma flotante y produce normales inestables. | Normalizar los vectores antes del producto, comprobar `|cross| <= epsilon` antes de dividir o construir, y cubrir los límites exactos con tests. |
| Rectas 3D alabeadas parecen secantes si solo se comprueba la dirección. | Verificar la coplanaridad con `|(second.through - first.through) · uCross| <= epsilon` además de `sin > epsilon`, y testear un caso alabeado explícito. |
| Las trazas de PH, PV y de los planos que contienen LT son ambiguas o coinciden sobre LT. | Rechazar `contained` y el caso de trazas paralelas a LT con `yH = zV = 0` en `createPlaneFromTraces`, documentando que no hay plano único. |
| El orden de prioridad de `classifyPlane` puede solapar PH, PV y planos que contienen LT. | Evaluar `parallel-to-horizontal-plane` y `parallel-to-vertical-plane` antes que `contains-ground-line`, y verificar en tests las banderas de PH, PV y LT. |
| Distintas escalas de `normal` o de `direction` cambian el resultado de las comparaciones. | Trabajar siempre con normales y direcciones unitarias internas y repetir los tests con vectores escalados y `epsilon` personalizado. |
| Una traza `line` con dirección casi paralela a LT genera un `x` de intersección enorme. | Comprobar `|direction.y| <= epsilon` antes de resolver la intersección con LT y tratarla como paralela; cubrir el límite con tests. |

## Qué **no** entra en esta especificación

- `PlaneEntity`, documento v4, migraciones, comandos, historial, aristas de dependencia, propagación y borrado seguro de planos (F9).
- Herramienta `Plano`, creación por clics, renderizado de trazas `P`/`P′`, etiquetas, selección, inspector y E2E de planos (F9).
- Comprobaciones de pertenencia visibles en la interfaz durante la selección (F9).
- Intersección recta-plano, intersección entre dos planos, ángulos y distancias entre entidades.
- Vista 3D, plegado, capas, estilos, guías 2D, archivos `.dihedral`, autoguardado, exportación, Tauri, temas y QA final.
- Cambios en `src/domain/point.ts`, `line.ts`, `segment.ts`, `document.ts`, `document-schema.ts`, `dependencies.ts`, `package.json` o en cualquier archivo de UI.

Cada uno de esos puntos, si aplica, va en su propia spec o fase.
