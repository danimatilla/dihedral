# SPEC 02 — Fase 1: puntos y proyecciones (dominio)

> **Status:** Implemented
> **Depends on:** SPEC 01
> **Date:** 2026-12-20
> **Objective:** Modelar en `src/domain/point.ts` el punto 3D, sus proyecciones diédricas derivadas en papel, la conversión bidireccional coherente y su clasificación por posición, pertenencias y bisectores con tolerancia explícita.

## Por qué existe esta especificación

F1 es el núcleo geométrico del MVP: el documento, los comandos, el lienzo 2D y la vista 3D de fases posteriores consumen estos tipos y funciones. La spec fija las decisiones que condicionan todo lo demás: el punto como valor puro sin identidad, el sistema de papel con `y` positiva hacia abajo, la tolerancia explícita y la reconstrucción coherente desde dos proyecciones.

## Alcance

**Dentro:**

- Módulo `src/domain/point.ts` con `Point3`, `PaperPoint`, `PointPosition`, `PointClassification`, `PointProjections` y `DEFAULT_EPSILON`.
- Proyecciones derivadas del modelo 3D: horizontal `(x, y)` y vertical `(x, -z)`, más `toPaper` para obtener ambas.
- Conversión papel → 3D: reconstrucción `fromPaper` desde dos proyecciones coherentes y helpers de actualización de una sola proyección (`withHorizontalProjection` y `withVerticalProjection`).
- Clasificación del punto por cuadrante o posición límite (PH, PV, LT) y pertenencia a PH, PV, LT, primer bisector y segundo bisector.
- Tolerancia `epsilon` explícita con constante `DEFAULT_EPSILON = 1e-9` y override opcional en las funciones que comparan.
- Tests unitarios en `src/domain/point.test.ts` de casos normales, límite, tolerancia personalizada, conversiones y entradas inválidas.
- Eliminación de `src/domain/.gitkeep`, que deja de ser necesario al existir archivos en la carpeta.
- Verificación con `npm run check` sin añadir dependencias.

**Fuera del alcance (para specs futuras):**

- Modelo de documento, identificadores, etiquetas, capas, esquema Zod, comandos e historial undo/redo (F2).
- Grafo de dependencias entre entidades y propagación de cambios (F3).
- Herramienta de punto, creación desde una sola proyección en papel, arrastre, snapping, inspector y cualquier UI o comando `MoveProjection` (F4-F5).
- Decisión pendiente de cómo inicializar la coordenada no determinada al colocar un punto desde una proyección en papel; corresponde a F5.
- Rectas, segmentos, planos, trazas y relaciones de pertenencia entre entidades (F6-F9).
- Render 2D, vista 3D, animación de plegado, persistencia y exportación (F4, F11-F13).
- Cambios en `README.md`, `AGENTS.md` o `docs/`; las fórmulas y convenciones ya están fijadas en `docs/ARCHITECTURE.md`.

## Modelo de datos

```ts
// src/domain/point.ts
export const DEFAULT_EPSILON = 1e-9;

export type Point3 = { x: number; y: number; z: number };
export type PaperPoint = { x: number; y: number };

export type PointPosition =
  | 'first-quadrant'
  | 'second-quadrant'
  | 'third-quadrant'
  | 'fourth-quadrant'
  | 'on-horizontal-plane'
  | 'on-vertical-plane'
  | 'on-ground-line';

export type PointClassification = {
  position: PointPosition;
  onHorizontalPlane: boolean;
  onVerticalPlane: boolean;
  onGroundLine: boolean;
  onFirstBisector: boolean;
  onSecondBisector: boolean;
};

export type PointProjections = {
  horizontal: PaperPoint;
  vertical: PaperPoint;
};

export function projectHorizontal(point: Point3): PaperPoint;
export function projectVertical(point: Point3): PaperPoint;
export function toPaper(point: Point3): PointProjections;
export function fromPaper(
  horizontal: PaperPoint,
  vertical: PaperPoint,
  epsilon?: number,
): Point3 | null;
export function withHorizontalProjection(point: Point3, horizontal: PaperPoint): Point3;
export function withVerticalProjection(point: Point3, vertical: PaperPoint): Point3;
export function classifyPoint(point: Point3, epsilon?: number): PointClassification;
```

Convenciones y semántica:

- **Espacio 3D:** `x` es la distancia sobre la línea de tierra (positiva a la derecha); `y` es el alejamiento (positivo delante del PV); `z` es la cota (positiva sobre el PH).
- **Sistema de papel:** `PaperPoint` usa coordenadas de papel tipo SVG; `x` es positiva a la derecha sobre la LT e `y` es positiva hacia abajo. La LT es `y = 0`.
- **Proyección horizontal:** `projectHorizontal({ x, y, z })` devuelve `{ x, y }`.
- **Proyección vertical:** `projectVertical({ x, y, z })` devuelve `{ x, y: -z }`.
- **Ambas proyecciones:** `toPaper(point)` devuelve `{ horizontal: projectHorizontal(point), vertical: projectVertical(point) }`.
- **Reconstrucción:** `fromPaper(horizontal, vertical, epsilon = DEFAULT_EPSILON)` devuelve `{ x: horizontal.x, y: horizontal.y, z: -vertical.y }` cuando todas las coordenadas son finitas y `|horizontal.x - vertical.x| <= epsilon`; en cualquier otro caso devuelve `null`.
- **Actualizar la proyección horizontal:** `withHorizontalProjection(point, horizontal)` devuelve `{ x: horizontal.x, y: horizontal.y, z: point.z }`.
- **Actualizar la proyección vertical:** `withVerticalProjection(point, vertical)` devuelve `{ x: vertical.x, y: point.y, z: -vertical.y }`.
- **Precondición de finitud:** `Point3` y `PaperPoint` presuponen coordenadas finitas en proyecciones, helpers de actualización y clasificación. Solo `fromPaper` valida finitud porque recibe dos proyecciones independientes; la validación de documentos llegará con Zod en F2.
- **Tolerancia:** todas las comparaciones usan `<= epsilon`. `classifyPoint` y `fromPaper` aceptan un `epsilon` opcional que sustituye a `DEFAULT_EPSILON`.
- **Pertenencia a planos y LT:** `onHorizontalPlane` es `|z| <= epsilon`; `onVerticalPlane` es `|y| <= epsilon`; `onGroundLine` es `onHorizontalPlane && onVerticalPlane`.
- **Bisectores:** `onFirstBisector` es `|y - z| <= epsilon` (cuadrantes 1 y 3); `onSecondBisector` es `|y + z| <= epsilon` (cuadrantes 2 y 4). Un punto en LT pertenece a ambos.
- **Posición:** se evalúa con esta precedencia: `on-ground-line`; si no, `on-horizontal-plane` cuando `onHorizontalPlane`; si no, `on-vertical-plane` cuando `onVerticalPlane`; si no, `first-quadrant` (`y > epsilon` y `z > epsilon`), `second-quadrant` (`y < -epsilon` y `z > epsilon`), `third-quadrant` (`y < -epsilon` y `z < -epsilon`) o `fourth-quadrant` (`y > epsilon` y `z < -epsilon`).

## Plan de implementación

1. **Tipos base, tolerancia y proyecciones derivadas.** Crear `src/domain/point.ts` con `DEFAULT_EPSILON`, `Point3`, `PaperPoint`, `PointProjections`, `projectHorizontal`, `projectVertical` y `toPaper`. Eliminar `src/domain/.gitkeep`. Añadir `src/domain/point.test.ts` con pruebas de proyección en los cuatro cuadrantes y en PH, PV y LT, comprobando `(x, y)` para la horizontal y `(x, -z)` para la vertical. Verificación: `npm run test` y `npm run typecheck` pasan.
2. **Reconstrucción coherente papel → 3D.** Añadir `fromPaper` con validación de coordenadas finitas y de `x` común dentro de `epsilon`, usando `horizontal.x` como `x` cuando son coherentes. Añadir tests de round-trip en los cuatro cuadrantes y posiciones límite, `x` con diferencia dentro y fuera de tolerancia, y coordenadas no finitas. Verificación: `npm run test` y `npm run typecheck` pasan.
3. **Actualización de una sola proyección.** Añadir `withHorizontalProjection` y `withVerticalProjection`. Añadir tests que comprueben que la horizontal actualiza `x` e `y` conservando `z`, y que la vertical actualiza `x` y `z` conservando `y`, con la otra proyección derivada coherente. Verificación: `npm run test` y `npm run typecheck` pasan.
4. **Clasificación y pertenencias.** Añadir `PointPosition`, `PointClassification` y `classifyPoint` con `epsilon` opcional. Añadir tests de los cuatro cuadrantes, PH, PV, LT, primer y segundo bisector, precedencia de posiciones límite, valores justo en `epsilon` y fuera de `epsilon`, y override de tolerancia. Verificación: `npm run test` y `npm run typecheck` pasan.
5. **Cierre de calidad.** Formatear con `npm run format` si es necesario y ejecutar `npm run check` para confirmar lint, typecheck, test y build en verde sin cambios en la UI ni dependencias nuevas. Verificación: `npm run check` termina con código 0.

## Criterios de aceptación

- [ ] `src/domain/point.ts` exporta `DEFAULT_EPSILON`, `Point3`, `PaperPoint`, `PointPosition`, `PointClassification`, `PointProjections`, `projectHorizontal`, `projectVertical`, `toPaper`, `fromPaper`, `withHorizontalProjection`, `withVerticalProjection` y `classifyPoint`.
- [ ] `DEFAULT_EPSILON` vale `1e-9`; `classifyPoint` y `fromPaper` aceptan un `epsilon` opcional que sustituye al valor por defecto.
- [ ] `projectHorizontal({ x, y, z })` devuelve `{ x, y }` y `projectVertical({ x, y, z })` devuelve `{ x, y: -z }`; `toPaper` devuelve ambas proyecciones.
- [ ] `fromPaper(toPaper(p).horizontal, toPaper(p).vertical)` devuelve un `Point3` igual a `p` en los cuatro cuadrantes, PH, PV, LT y ambos bisectores.
- [ ] `fromPaper` devuelve `null` si alguna coordenada no es finita o si `|horizontal.x - vertical.x| > epsilon`; si la diferencia es `<= epsilon`, devuelve un punto con `x = horizontal.x`.
- [ ] `withHorizontalProjection` actualiza `x` e `y` y conserva `z`; `withVerticalProjection` actualiza `x` y `z` y conserva `y`.
- [ ] `classifyPoint` devuelve `first-quadrant` para `y > epsilon` y `z > epsilon`, `second-quadrant` para `y < -epsilon` y `z > epsilon`, `third-quadrant` para `y < -epsilon` y `z < -epsilon`, y `fourth-quadrant` para `y > epsilon` y `z < -epsilon`.
- [ ] `classifyPoint` devuelve `on-horizontal-plane` cuando `|z| <= epsilon` y `|y| > epsilon`; `on-vertical-plane` cuando `|y| <= epsilon` y `|z| > epsilon`; y `on-ground-line` cuando ambos están dentro de `epsilon`.
- [ ] `onHorizontalPlane` es `|z| <= epsilon`, `onVerticalPlane` es `|y| <= epsilon`, `onGroundLine` es ambos, `onFirstBisector` es `|y - z| <= epsilon` y `onSecondBisector` es `|y + z| <= epsilon`; un punto en LT pertenece a ambos bisectores.
- [ ] Un punto del primer bisector fuera de LT como `(0, 2, 2)` o `(0, -2, -2)` tiene `onFirstBisector: true` y `onSecondBisector: false`; uno del segundo bisector como `(0, 2, -2)` o `(0, -2, 2)` tiene `onSecondBisector: true` y `onFirstBisector: false`.
- [ ] Los tests de `src/domain/point.test.ts` se ejecutan en entorno `node` y cubren casos normales, límite, `epsilon` personalizado y rechazo de entradas incoherentes o no finitas.
- [ ] `src/domain/point.ts` no importa React, Three.js, Zustand, DOM ni APIs de Tauri, y `package.json` no gana dependencias.
- [ ] `src/domain/.gitkeep` ya no existe.
- [ ] `npm run check` termina con código 0 (lint, typecheck, test y build).

## Decisiones tomadas y descartadas

- **Sí: el punto es un valor puro `Point3` con funciones derivadas.** F1 queda como geometría pura y F2 añade entidades de documento, identidad y comandos.
- **No: introducir `PointEntity` con `id` o etiqueta en F1.** La identidad, las etiquetas y las capas pertenecen al modelo de documento de F2.
- **Sí: sistema de papel con `y` positiva hacia abajo (SVG) y LT en `y = 0`.** Coincide con `docs/ARCHITECTURE.md`: la vertical `(x, -z)` queda por encima de la LT para `z > 0` y la horizontal `(x, y)` por debajo para `y > 0`.
- **Sí: proyecciones derivadas y puras, sin almacenar estado 2D.** El modelo 3D es la única fuente de verdad y evita contradicciones entre proyecciones.
- **Sí: `DEFAULT_EPSILON = 1e-9` con override opcional en `classifyPoint` y `fromPaper`.** La tolerancia es explícita y ajustable en tests o escalas futuras sin ensuciar las llamadas comunes.
- **Sí: comparaciones con `<= epsilon` y sin redondeo ni snapping en las proyecciones.** Un valor exactamente en el límite cuenta como pertenencia; las proyecciones conservan la precisión recibida.
- **Sí: `fromPaper` devuelve `Point3 | null`.** Separa la entrada inválida sin excepciones y resuelve la coherencia de dos proyecciones independientes; usa `horizontal.x` cuando ambas `x` difieren como mucho `epsilon`.
- **No: un tipo `Result` o lanzar excepciones en `fromPaper`.** Hay un único motivo de fallo y `null` es suficiente; F2 aportará errores estructurados de validación con Zod.
- **Sí: helpers `withHorizontalProjection` y `withVerticalProjection`.** Modelan la edición de una proyección actualizando `x` y la coordenada correspondiente sin duplicar la verdad 2D.
- **No: crear un `Point3` desde una sola proyección con coordenada desconocida a cero.** Es la decisión pendiente de F5 y no debe cerrarse implícitamente en F1.
- **Sí: un enum de posición con siete estados y pertenencias separadas.** Distingue cuadrantes de posiciones límite sin combinar `quadrant: null` con flags ambiguos; la precedencia es LT, PH/PV y cuadrante.
- **Sí: nombres `firstBisector` (`y = z`) y `secondBisector` (`y = -z`).** Se corresponden con el primer y segundo bisector habituales; los puntos de LT pertenecen a ambos.
- **Sí: precondición de coordenadas finitas fuera de `fromPaper`.** Las proyecciones y la clasificación devuelven valores simples y la validación fuerte queda en `fromPaper` y en el esquema Zod de F2.
- **Sí: todo el dominio de F1 en `src/domain/point.ts` con tests en `src/domain/point.test.ts`.** Es un módulo cohesionado y pequeño; evita ciclos de imports, barrels y archivos innecesarios.
- **Sí: Vitest en entorno `node`.** El dominio no necesita DOM y la configuración de SPEC 01 ya incluye `src/**/*.test.ts` con entorno `node` por defecto.
- **No: añadir dependencias o tocar UI en F1.** Zod, Zustand, Immer, Three.js y React llegan en las fases que los necesitan.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Confusión entre `PaperPoint.y` (papel, positiva hacia abajo) y `Point3.y` (alejamiento). | Fórmulas explícitas en la spec y tests de los cuatro cuadrantes que fijan la posición de ambas proyecciones respecto a la LT. |
| `1e-9` puede resultar demasiado estricto o holgado para escalas futuras o documentos importados. | `classifyPoint` y `fromPaper` aceptan `epsilon` opcional; revisar el valor por defecto cuando F2 fije unidades y rangos del documento. |
| Las funciones que no validan finitud pueden propagar `NaN` si un llamador omite la validación. | F1 solo consume datos internos controlados; F2 valida todo documento con Zod antes de llamar al dominio y los tests cubren la validación de `fromPaper`. |

## Qué **no** entra en esta especificación

- Modelo de documento, identificadores, etiquetas, capas, esquema Zod, comandos e historial (F2).
- Dependencias entre entidades y propagación de cambios (F3).
- Herramienta de punto, creación desde una proyección en papel, arrastre, snapping, inspector y UI (F4-F5).
- Rectas, segmentos, planos, trazas y relaciones de pertenencia entre entidades (F6-F9).
- Render 2D, vista 3D, plegado, persistencia y exportación (F4, F11-F13).
- Cambios en documentación del proyecto; las fórmulas ya están fijadas en `docs/ARCHITECTURE.md`.

Cada uno de esos puntos, si aplica, va en su propia spec o fase.
