# Arquitectura

## Visión general

Dihedral es una aplicación local-first con una base de código compartida para web y escritorio.

- **Web/escritorio UI:** React + TypeScript + Vite.
- **2D:** SVG para precisión, selección y exportación vectorial.
- **3D:** Three.js + React Three Fiber para visualización sincronizada.
- **Estado:** Zustand + Immer.
- **Validación:** Zod.
- **Escritorio:** Tauri 2.

La lógica geométrica vive en `src/domain/` y no depende de la UI: `point.ts`, `line.ts`, `segment.ts` y `plane.ts` implementan la geometría pura con tolerancia explícita (`DEFAULT_EPSILON`), y el resto del dominio (documento, esquema, comandos y dependencias) se construye sobre ella.

## Plataformas

| Plataforma | Estado | Notas |
|---|---|---|
| Web | MVP | Build de Vite para navegadores modernos (Chromium, Firefox, WebKit/Safari) |
| Windows | MVP | Tauri 2 + WebView2 |
| macOS | MVP | Tauri 2 + WKWebView |
| Linux | MVP | Tauri 2 + WebKitGTK |
| Android / iOS | Futuro | Tauri 2 mobile, sin reescribir dominio ni editor |

### Principios de portabilidad

- Una sola base de código; el dominio no conoce la plataforma.
- La UI no importa APIs de Tauri o navegador directamente para capacidades de plataforma.
- Las capacidades de archivos/persistencia pasan por adaptadores en `src/platform/`.
- La interacción del lienzo usa Pointer Events, no solo eventos de ratón.
- El layout debe ser usable en ventanas estrechas; la UI táctil específica queda fuera del MVP.

## Modelo de coordenadas

El modelo 3D es la fuente de verdad. Las proyecciones se derivan del modelo, no al revés.

### Espacio 3D

- `x`: distancia sobre la línea de tierra. Positiva hacia la derecha.
- `y`: alejamiento. Positivo delante del plano vertical.
- `z`: cota. Positiva por encima del plano horizontal.

Un punto se representa como:

```ts
type Point3 = { x: number; y: number; z: number };
```

### Proyecciones en papel

La proyección vertical se dibuja sobre el plano vertical; la horizontal se abate sobre el mismo papel girando el PH alrededor de la línea de tierra.

- Proyección vertical: `V(x, z) = (x, -z)`
- Proyección horizontal abatida: `H(x, y) = (x, y)`

La línea de tierra es el eje `y = 0` en el sistema de papel SVG.

### Consecuencia

Mover una proyección actualiza la coordenada correspondiente del modelo 3D y vuelve a derivar la otra proyección. Esto evita inconsistencias entre 2D y 3D.

## Entidades

### Punto

- Definición: coordenadas `(x, y, z)`.
- Datos derivados: proyecciones `a` y `a'`, cuadrante/posición, pertenencia a PH/PV/LT/bisectores.

### Recta

- Definición MVP: dos puntos no coincidentes.
- Datos derivados: proyecciones `r` y `r'`, trazas horizontal `H` y vertical `V`, clasificación.
- Casos especiales: horizontal, frontal, paralela a LT, de perfil, vertical, de punta, contenida en PH/PV, en bisectores.

### Plano

- Modelo en `src/domain/plane.ts`: `Plane3 = { point, normal }` con la normal sin normalizar; la ecuación unitaria `u · p = delta` deriva trazas, clasificación y relaciones.
- Definiciones admitidas con validación en los constructores (devuelven `null` ante entradas no finitas o definiciones degeneradas):
  - tres puntos no alineados;
  - punto y recta;
  - dos rectas que se cortan o son paralelas;
  - trazas directas.
- Datos derivados: trazas `P` (`line | none | contained` en `(x, y)`) y `P'` (en `(x, -z)`), clasificación (`kind` exclusivo más banderas de PH, PV y LT), pertenencia punto-plano y recta-plano, y paralelismo recta-plano y plano-plano.
- Casos especiales: proyectante perpendicular a PH/PV, paralelo a PH/PV, de perfil, paralelo a LT, que contiene a LT.

### Segmento

- Definición: dos puntos.
- Uso: arista o tramo visible, sin semántica infinita de recta.

### Guías 2D

- Línea, segmento, círculo y texto.
- No participan en el modelo diédrico salvo como ayuda visual.

## Dependencias

Las entidades forman un grafo dirigido acíclico (DAG). En el documento v3 las dependencias se persisten como aristas planas `{ entityId, dependsOn }` en el array `dependencies`:

- `dependsOn` está limitado a IDs de puntos existentes: las rectas y los segmentos solo dependen de sus dos puntos base, y una arista cuyo `dependsOn` sea una línea o un segmento se rechaza.
- `entityId` (el dependiente) puede ser un ID de punto, de línea (`lines`) o de segmento (`segments`) existente.
- Las herramientas de creación registran las aristas de una recta o segmento recién creado en el mismo `batch` que su `create-line`/`create-segment` (mediante `set-dependencies`), de modo que deshacer elimina entidad y aristas en un solo paso.

Reglas:

- No se permiten ciclos (`DEPENDENCY_CYCLE`), autodependencias ni aristas duplicadas.
- Las actualizaciones se propagan en orden topológico mediante un validador `propagate` (`recomputeDependentEntity` en el editor). Como rectas y segmentos se derivan por referencia de sus puntos base, `recomputeDependentEntity` devuelve `null` (ningún comando adicional) para puntos y segmentos, y valida las rectas devolviendo `DEGENERATE_LINE` si degeneran. Así la propagación no añade entradas extra a `history.past` y un único `undo` revierte todo el cambio atómicamente.
- El borrado (`delete-entity`) admite políticas `reject` (falla con `HAS_DEPENDENTS` si hay dependientes) y `cascade` (borra transitivamente los dependientes en orden seguro).
- En el store del editor (`src/features/editor/documentStore.ts`), `deleteSelected` calcula la anticadena de raíces efectivas de la selección (omite elementos que ya son dependientes de otro elemento seleccionado). Si no hay dependientes externos a esa anticadena, borra de inmediato en un único `batch` (o comando único si solo hay una raíz); si los hay, abre confirmación modal rellenando `pendingDelete` (`entityIds` y `dependentIds` ordenados) sin tocar documento, historial ni selección. `confirmDelete` ejecuta el borrado en cascada en un único paso de historial y `cancelDelete` cierra dejando todo intacto. Las inversas de borrado reconstruyen las entidades por colección (puntos, luego rectas, luego segmentos) en su `index` original y después restauran las aristas borradas con `set-dependencies`.

## Comandos e historial

Las ediciones se modelan como comandos puros sobre el documento (`src/domain/document.ts`). Los tipos de comando vigentes (`COMMAND_TYPES`) son:

- `create-point`, `move-point` (con `collision` opcional `keep-both` por defecto o `merge`)
- `create-line`, `create-segment` (con `index` opcional; crean solo la entidad por referencia, sin aristas)
- `set-entity-points` (cambia `pointIds` de una línea o segmento existente; rechaza puntos con `ENTITY_NOT_FOUND`, `NO_OP_COMMAND` si la tupla no cambia y `DEGENERATE_LINE` si la recta degenera)
- `set-dependencies` (fija el bloque `dependsOn` —solo puntos— de un `entityId` de cualquier colección)
- `delete-entity` (`onDependents`: `reject` o `cascade`)
- `batch` (lista plana de comandos primitivos aplicados de forma atómica)

Cada comando primitivo define validación de entrada, aplicación al estado y cálculo de su inverso para `undo` (la inversa de `batch` es un `batch` con las inversas en orden inverso):

- Las inversas por colección de `create-line` y `create-segment` son `delete-entity`, y la de `set-entity-points` es otro `set-entity-points` con la tupla anterior. Ninguna colección ni tupla `pointIds` se comparte por referencia mutable con el documento de entrada.
- `move-point` (normal y `merge`) rechaza atómicamente con `DEGENERATE_LINE` cualquier destino que haga coincidir a `DEFAULT_EPSILON` los extremos de una recta dependiente, dejando `document` e `history` intactos, mientras permite que un segmento quede con longitud cero. Sin merge su inversa es otro `move-point` a la posición previa (`collision: 'keep-both'`). El merge remapea `source.id` a `target.id` en `pointIds` de líneas y segmentos y su inversa es un `batch` que empieza por `create-point` del punto absorbido en su `index` original, sigue con los `set-entity-points` que restauran la tupla previa de las líneas y luego los segmentos afectados, y continúa con los bloques `set-dependencies` que restauran sus bloques de dependencias originales.
- Los `batch` del historial son planos (sin `batch` anidados). Las inversas de borrados en cascada emiten primero `create-point`, luego `create-line` y después `create-segment` en el orden de sus arrays originales, y al final los bloques `set-dependencies`, de forma que `undo` en secuencias simples y en lotes de borrados solapados restaura exactamente el documento previo.
- `executeCommand` acepta un validador de propagación opcional (`propagate`) y exige propagación (`PROPAGATION_REQUIRED`) cuando una entidad base tiene dependientes y no se proporciona validador.
- El historial (`createHistory`, `undo`, `redo`) guarda comandos inversos acotados (`DEFAULT_HISTORY_LIMIT = 100` por defecto), sin snapshots de estado derivado.

## Render 2D

- SVG como representación principal.
- Capas visuales: papel/cuadrícula, LT, construcciones, entidades, etiquetas, selección, snapping.
- El hit-testing usa geometría en coordenadas de mundo.
- La exportación SVG reutiliza el mismo modelo de escena.
- La interacción de puntero (selección, arrastre, paneo) se implementa con Pointer Events.

## Render 3D

- Escena con PH, PV y LT.
- Puntos como marcadores, rectas como segmentos extendidos acotados al volumen de vista, planos como polígonos recortados.
- Rayos de proyección opcionales para explicar correspondencia 2D/3D.
- Animación de plegado: rotación del PH alrededor de LT desde 90° hasta 0°.

La vista 3D solo consume estado derivado del dominio.

## Documento `.dihedral`

Formato JSON versionado (`SCHEMA_VERSION = 3`). `Document` es `DocumentV3`, con esquema Zod estricto (`.strict()`, sin claves extra) y exactamente estos campos:

- `schemaVersion`: literal `3`.
- `points`: array de `PointEntity` (`{ id, x, y, z }`), puntos en coordenadas 3D. El orden del array es el orden del documento (y el índice que determina etiquetas de puntos).
- `lines`: array de `LineEntity` (`{ id, pointIds: [EntityId, EntityId] }`), referencias ordenadas a dos puntos existentes, distintos e no coincidentes a `DEFAULT_EPSILON`. El orden del array determina la etiqueta derivada (`r`, `s`, …, `z`, `aa`, …).
- `segments`: array de `SegmentEntity` (`{ id, pointIds: [EntityId, EntityId] }`), referencias a dos puntos existentes; se permiten `pointIds` iguales o extremos coincidentes (longitud cero).
- `dependencies`: array de aristas `{ entityId, dependsOn }` (`DependencyEdge`).

No se persisten coordenadas duplicadas de rectas/segmentos, proyecciones 2D, trazas, longitudes ni metadatos de vista: todo ello se deriva del modelo.

Tipos anteriores conservados para migración:

- `DocumentV1` (`schemaVersion: 1`): `{ schemaVersion, points }`.
- `DocumentV2` (`schemaVersion: 2`): `{ schemaVersion, points, dependencies }`.

Requisitos:

- `parseDocument` acepta JSON o un objeto ya parseado y valida **únicamente v3** con `documentSchema` (Zod estricto más cinco etapas de `superRefine` en orden: IDs únicos de puntos, IDs únicos entre `points`/`lines`/`segments`, referencias `pointIds` existentes en `points`, rectas no degeneradas vía `createLine` con `DEFAULT_EPSILON` —aceptando segmentos coincidentes— e integridad/aciclicidad de `dependencies`). Cualquier fallo devuelve `INVALID_DOCUMENT`; documentos v1 o v2 no se aceptan en `parseDocument`.
- `serializeDocument` serializa a JSON un `Document` v3; el ida y vuelta `parseDocument(serializeDocument(doc))` preserva entidades, orden y dependencias.
- `migrateDocument` es la función de apertura compatible con versiones previas: valida v1 o v2 con sus esquemas estrictos propios y los convierte a v3 (`v1` añade `lines: []`, `segments: []` y `dependencies: []`; `v2` conserva `points` y `dependencies` e inicializa `lines` y `segments` a `[]`), delega v3 en `parseDocument` y rechaza versiones no soportadas o JSON inválido con `INVALID_DOCUMENT`.

## Persistencia y plataforma

La persistencia se abstrae detrás de interfaces para soportar web y escritorio sin acoplar la UI.

- **IndexedDB:** autosave, recientes y recuperación en web.
- **Archivo local web:** File System Access API cuando esté disponible; fallback con selector de archivos y descarga.
- **Archivo local escritorio:** diálogos y sistema de archivos de Tauri.
- **Sin nube:** no hay cuentas, sync ni telemetría.

Interfaz prevista:

- `DocumentStorage`: guardar/cargar/autosave/recientes.
- `FilePicker`: abrir/guardar/exportar según capacidades de la plataforma.

## Extensibilidad

El MVP se limita a fundamentos, pero el modelo debe dejar espacio para:

- nuevas operaciones (`intersection`, `abatement`, `rotation`, `planeChange`);
- nuevos tipos de entidad (curvas, superficies, figuras);
- ejercicios/validación como capa separada, no mezclada con el editor libre;
- empaquetado móvil futuro (Tauri 2 mobile) y adaptaciones táctiles específicas;
- futura localización de la UI: los textos visibles se agrupan por módulo y nunca viven en `src/domain/`, de modo que puedan sustituirse por catálogos de idiomas (detalle en [DECISIONS.md](./DECISIONS.md)).

## Riesgos técnicos

- **Casos degenerados:** rectas de perfil, planos paralelos a LT o que contienen a LT requieren representación explícita.
- **Precisión numérica:** usar tolerancias y evitar comparaciones directas de flotantes.
- **Sincronización 2D/3D:** evitar doble fuente de verdad.
- **Rendimiento:** SVG debe mantenerse fluido en escenas medianas; medir antes de optimizar.
- **WebKit:** diferencias de comportamiento/rendimiento en Safari y WebKitGTK; probar desde fases tempranas.
- **Archivos en web:** la disponibilidad de File System Access API no es uniforme; el fallback debe formar parte del diseño.
