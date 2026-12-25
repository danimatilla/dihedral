# Arquitectura

## Visión general

Dihedral es una aplicación local-first con una base de código compartida para web y escritorio.

- **Web/escritorio UI:** React + TypeScript + Vite.
- **2D:** SVG para precisión, selección y exportación vectorial.
- **3D:** Three.js + React Three Fiber para visualización sincronizada.
- **Estado:** Zustand + Immer.
- **Validación:** Zod.
- **Escritorio:** Tauri 2.

La lógica geométrica vive en `src/domain/` y no depende de la UI.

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

- Definiciones admitidas:
  - tres puntos no alineados;
  - punto y recta;
  - dos rectas que se cortan o son paralelas;
  - trazas directas.
- Datos derivados: trazas `P` y `P'`, clasificación, relación con LT.
- Casos especiales: proyectante horizontal/vertical, paralelo a PH/PV, de perfil, paralelo a LT, que contiene a LT.

### Segmento

- Definición: dos puntos.
- Uso: arista o tramo visible, sin semántica infinita de recta.

### Guías 2D

- Línea, segmento, círculo y texto.
- No participan en el modelo diédrico salvo como ayuda visual.

## Dependencias

Las entidades forman un grafo dirigido acíclico.

- Un punto puede ser base de rectas, planos y segmentos.
- Una recta puede ser base de planos.
- Borrar o mover una entidad base recalcula sus dependientes.

Reglas:

- No se permiten ciclos.
- El borrado debe pedir resolución: borrar dependientes o cancelar.
- Las actualizaciones se propagan en orden topológico.

## Comandos e historial

Las ediciones se modelan como comandos puros sobre el documento.

Ejemplos:

- `CreatePoint`
- `MoveProjection`
- `CreateLineFromPoints`
- `CreatePlaneFromTraces`
- `DeleteEntities`
- `SetStyle`

Cada comando debe definir:

- validación de entrada;
- aplicación al estado;
- inverso para undo;
- efectos sobre dependencias.

El historial guarda comandos o snapshots acotados. La estrategia concreta se fijará en la implementación, priorizando corrección.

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

Formato JSON versionado.

Campos previstos:

- `version`
- `metadata` (nombre, fechas, unidades, preferencias)
- `entities`
- `layers`
- `view` (cámara 2D/3D, visibilidad de ayudas)

Requisitos:

- Validación con Zod al abrir/importar.
- Migraciones por versión.
- Tolerancia a campos futuros cuando sea seguro.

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
