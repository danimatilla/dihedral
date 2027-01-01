# Decisiones

Registro breve de decisiones del proyecto.

## 2026-04-20 — Alcance del MVP

- **Decisión:** crear un editor de dibujo diédrico libre, no una plataforma de ejercicios ni de teoría.
- **Motivo:** priorizar una herramienta útil y clara antes de añadir capas pedagógicas.
- **Consecuencia:** ejercicios, teoría y validación quedan fuera del MVP.

## 2026-04-20 — Fundamentos primero

- **Decisión:** limitar el MVP a punto, recta y plano, con soporte de edición y visualización.
- **Motivo:** cubre la base del sistema diédrico y permite validar el modelo geométrico.
- **Consecuencia:** intersecciones, abatimientos, giros, cambios de plano y superficies se dejan para fases posteriores.

## 2026-04-20 — Web y escritorio con Tauri 2

- **Decisión:** usar una sola base web y empaquetarla con Tauri 2 para escritorio.
- **Motivo:** reduce duplicación y permite distribuir versión instalable en Windows.
- **Consecuencia:** la capa de archivos debe abstraer navegador/escritorio.

## 2026-04-20 — Plataformas objetivo

- **Decisión:** soportar web y escritorio en Windows, macOS y Linux en el MVP. No descartar otras plataformas.
- **Motivo:** cubrir los entornos de escritorio principales con una sola base y dejar abierta la evolución.
- **Consecuencia:** CI y pruebas deben considerar los tres sistemas de escritorio y navegadores con motor WebKit.

## 2026-04-20 — Móvil y tablet preparados, no implementados

- **Decisión:** preparar la base para móvil/tablet, pero no incluir empaquetado móvil ni UI táctil específica en el MVP.
- **Motivo:** evitar coste de reescritura sin ampliar el alcance inicial.
- **Consecuencia:** usar Pointer Events, layout responsivo básico y capa de plataforma desde el inicio; Tauri 2 mobile queda para una fase futura.

## 2026-04-20 — Stack principal

- **Decisión:** React + TypeScript + Vite; SVG para 2D; Three.js + React Three Fiber para 3D; Zustand + Immer; Zod; Tailwind CSS + Radix UI.
- **Motivo:** equilibrio entre velocidad de desarrollo, control geométrico y mantenibilidad.
- **Consecuencia:** el dominio geométrico debe permanecer independiente de la UI y del render.

## 2026-04-20 — Modelo 3D como fuente de verdad

- **Decisión:** almacenar entidades en coordenadas 3D y derivar las proyecciones diédricas.
- **Motivo:** evita inconsistencias entre vistas y simplifica la sincronización 2D/3D.
- **Consecuencia:** las interacciones 2D se traducen a cambios del modelo 3D.

## 2026-04-20 — Local-first, sin cuentas

- **Decisión:** no incluir cuentas, backend ni sincronización en la nube en el MVP.
- **Motivo:** reducir alcance y proteger la privacidad por defecto.
- **Consecuencia:** persistencia en IndexedDB y archivos `.dihedral`; la arquitectura debe dejar abierta una futura capa de sync.

## 2026-04-20 — Contenido original

- **Decisión:** usar dibujotecni.com solo como referencia de temario.
- **Motivo:** evitar copiar material protegido por derechos de autor.
- **Consecuencia:** textos, ejercicios y recursos gráficos deben ser propios.

## 2026-04-20 — Documentación en español

- **Decisión:** mantener README y documentación del proyecto en español.
- **Motivo:** el producto y su contexto de uso son en español.
- **Consecuencia:** el código y los identificadores se mantienen en inglés para consistencia técnica.

## 2026-04-20 — Flujo de trabajo Git

- **Decisión:** usar git-flow completo en GitHub, con `develop` como rama predeterminada y desarrollador único.
- **Motivo:** separar integración (`develop`) de releases publicadas (`main`) y mantener un proceso claro para features, releases y hotfixes.
- **Consecuencia:** merges híbridos (squash en features hacia `develop`; merge commit en releases/hotfixes y back-merges) y protección de ramas. CI obligatoria antes de merge; los checks `lint`, `typecheck`, `test` y `build` están exigidos en `develop` y `main`. Detalle en [WORKFLOW.md](./WORKFLOW.md).

## 2026-04-20 — Licencia

- **Decisión:** publicar el proyecto como open source bajo licencia MIT.
- **Motivo:** licencia simple y permisiva, adecuada para un proyecto en fase inicial.
- **Consecuencia:** se añade `LICENSE` y se referencia desde `README.md`.

## 2026-12-19 — Plan por hitos y alcance recortable

- **Decisión:** reorganizar el roadmap en 5 hitos y 16 fases pequeñas, con un primer flujo usable de puntos en la Fase 5. Mantener todo el alcance del MVP, pero marcar como recortables las guías 2D, los rayos de proyección, la lista de recientes, la exportación PNG, el tema Blueprint y el proyecto de ejemplo.
- **Motivo:** evitar fases que mezclen disciplinas o concentren la QA al final, y permitir acortar el plazo sin tocar el núcleo geométrico, la vista 3D con plegado ni la persistencia local.
- **Consecuencia:** cada fase tiene una responsabilidad, un criterio de salida y calidad continua; la release 0.1.0 puede publicarse con o sin recortables. Detalle en [ROADMAP.md](./ROADMAP.md).

## 2026-12-20 — Checks obligatorios activos

- **Decisión:** exigir `lint`, `typecheck`, `test` y `build` en la protección de `develop` y `main`, con `strict: false`.
- **Motivo:** evitar merges sin verificación y mantener el flujo de desarrollador único sin fricción por ramas desactualizadas.
- **Consecuencia:** los PRs no se pueden mergear hasta que pasen los cuatro checks; `label` sigue siendo informativo.

## 2026-12-21 — Constantes de dominio con `as const`

- **Decisión:** definir valores de dominio repetidos (`PointPosition`, tipos de comando, modos de colisión y códigos de error) como objetos `as const` con tipos derivados por unión, en lugar de literales dispersos o `enum`.
- **Motivo:** evitar strings mágicos, mantener autocompletado/narrowing y una única fuente de verdad sin romper `erasableSyntaxOnly`.
- **Consecuencia:** los literales quedan fijados por contrato (tests los verifican); nuevas variantes se añaden en la constante y el tipo se actualiza automáticamente.

## 2026-12-25 — Textos de UI preparados para futura localización

- **Decisión:** mantener la interfaz en español durante el MVP, pero agrupar los textos visibles (etiquetas, mensajes de error y estados vacíos) en constantes por módulo, sin mezclarlos con la lógica ni introducir idioma en `src/domain/`.
- **Motivo:** permitir añadir idiomas más adelante sin reescribir componentes ni alterar el dominio.
- **Consecuencia:** los mensajes de error del store de documento viven en `ERROR_MESSAGES` (`src/features/editor/documentStore.ts`); cuando se añada i18n se sustituirán estas constantes por claves de catálogo. No se añaden dependencias de localización en el MVP.

## 2026-12-31 — Rectas y segmentos por referencia y propagación validada

- **Decisión:** persistir en el documento `.dihedral` (esquema v3) únicamente referencias `pointIds` en `LineEntity` y `SegmentEntity`, sin coordenadas ni proyecciones cacheadas, con migraciones deterministas desde v1 y v2 mediante `migrateDocument` mientras `parseDocument` valida solo v3 estricto. En `dependencies`, `entityId` puede ser un punto, una recta o un segmento, pero `dependsOn` solo referencia puntos existentes. La validez de las rectas dependientes ante cambios de sus puntos base se garantiza con `recomputeDependentEntity` como validador de propagación que devuelve `null` (sin emitir comandos extra) en puntos y segmentos y `DEGENERATE_LINE` si una recta degenera, sin geometría cacheada. El borrado en cascada calcula la anticadena de raíces efectivas de la selección y, cuando hay dependientes fuera de ella, exige confirmación mediante diálogo modal antes de ejecutar un único lote atómico deshacible en un paso.
- **Motivo:** mantener una única fuente de verdad geométrica en los puntos 3D y evitar estado derivado contradictorio; conservar la compatibilidad hacia atrás de `.dihedral` sin relajar la validación del formato vigente; impedir de forma atómica rectas degeneradas sin llenar el historial de comandos vacíos; y evitar borrados accidentales de dependencias con deshacer exacto y de un solo paso.
- **Consecuencia:** proyecciones, longitudes, trazas y clasificaciones se derivan siempre desde el dominio en cada render o consulta; `move-point` (normal y `merge`) y `set-entity-points` rechazan con `DEGENERATE_LINE` cualquier recta cuyos extremos lleguen a coincidir a `DEFAULT_EPSILON`, pero permiten segmentos de longitud cero; el merge de puntos remapea `pointIds` y guarda la tupla previa con `set-entity-points` en su inversa; y cancelar el diálogo de borrado deja documento, historial y selección intactos.

## 2027-01-01 — Plano por punto y normal con constructores validados

- **Decisión:** representar el plano en `src/domain/plane.ts` como `Plane3 = { point, normal }` con la normal sin normalizar, y derivar trazas `P`/`P′`, clasificación y relaciones desde la forma unitaria `u · p = delta`. Los cuatro constructores (tres puntos, punto y recta, dos rectas y trazas directas) devuelven `null` ante entradas no finitas o definiciones degeneradas (colinealidad, punto sobre la recta, rectas coincidentes o alabeadas, trazas incompatibles, `contained` y LT ambigua).
- **Motivo:** converger en una única representación para todas las definiciones admitidas sin almacenar proyecciones ni estado derivado, y hacer que colinealidad, paralelismo y pertenencia sean independientes de la escala de normales y direcciones mediante `epsilon` explícito.
- **Consecuencia:** las definiciones ambiguas o imposibles se rechazan en la frontera del dominio sin excepciones, las comparaciones operan sobre vectores unitarios internos y F9 podrá integrar planos en el documento y la UI reutilizando el mismo contrato geométrico.
