# Roadmap

Plan de implementación del MVP de Dihedral. Las estimaciones son orientativas y se expresan en días de desarrollo efectivo, incluyendo tests.

> **Estado:** F0-F8 implementadas (Hito 1 completado, Hito 2 en curso). Siguiente: F9 — Herramientas de planos y comprobaciones.

## Resumen

| Hito | Fases | Contenido | Estado | Estimación |
|---|---|---|---|---:|
| 1 | F0-F5 | Base técnica, núcleo del dominio y primer flujo usable con puntos | Completado | 9-14 d |
| 2 | F6-F10 | Rectas, segmentos, planos, relaciones y organización de la escena | En curso (F9) | 10-15 d |
| 3 | F11-F13 | Vista 3D con plegado, archivos web y exportación | Pendiente | 6-9 d |
| 4 | F14 | Empaquetado de escritorio con Tauri 2 | Pendiente | 2-4 d |
| 5 | F15-F16 | Pulido UX, QA final y release | Pendiente | 5-8 d |

**Total orientativo:** 32-50 días de desarrollo efectivo. El rango anterior (18-24 días) no cubría el alcance real; conviene no fijar fechas de release hasta cerrar el Hito 2.

## Plataforma objetivo

- **MVP:** web y escritorio en Windows, macOS y Linux.
- **Preparado para después:** móvil/tablet (Android/iOS) mediante Tauri 2 mobile y UI táctil específica.
- **Enfoque MVP:** no empaquetar móvil ni diseñar una UI táctil completa, pero evitar decisiones que bloqueen esa evolución.

## Principios de planificación

- Una fase = una responsabilidad principal y un criterio de salida verificable.
- Primer flujo vertical usable en F5: crear, editar, borrar y deshacer cambios sobre puntos.
- El dominio se construye por entidades y se prueba con casos normales y degenerados.
- La calidad es continua: cada fase incluye sus tests; la fase final solo hace hardening y release.
- Al cerrar cada fase se marca su spec como verificada y se actualiza el estado en este roadmap, `README.md` y `AGENTS.md`.
- La CI crece con el proyecto en lugar de quedar toda para el final.
- Los elementos recortables están marcados para poder acortar el plazo sin tocar el núcleo.

## Núcleo y ampliaciones recortables

El resto del alcance se considera núcleo de la release 0.1.0.

| Elemento | Fase | Si se recorta |
|---|---|---|
| Guías 2D (línea, segmento, círculo y texto) | F10 | La escena sigue teniendo capas, visibilidad, bloqueo y estilos. |
| Rayos de proyección | F11 | La vista 3D y la animación de plegado siguen completas. |
| Lista de recientes | F12 | Nuevo, abrir, guardar, guardar como, autoguardado y recuperación siguen disponibles. |
| Exportación PNG | F13 | La exportación SVG, que reutiliza el modelo de escena, sigue disponible. |
| Tema Blueprint y proyecto de ejemplo | F15 | Papel técnico, atajos, ayuda, estados vacíos y errores siguen pulidos. |

Si se recortan todos, el ahorro orientativo es de 3-5 días.

## Calidad continua e CI

- Cada fase termina con lint, tests, build y CI en verde; la documentación se actualiza si cambia comportamiento o estructura.
- La CI se amplía por hitos: F0 añade `lint`/`test`/`build` web; F4 añade smoke E2E en los tres motores; F14 añade build y artefactos de Tauri en tres sistemas; F16 añade artefactos de release.
- WebKit se prueba desde F4 en cada cambio con UI, no solo al final.
- F16 no estrena la QA: solo hace regresión, rendimiento, accesibilidad y release.

## Decisiones a cerrar

- **Creación de punto en papel (cerrada en F5, SPEC 05):** semiplano pulsado: encima de LT se crea en PV (`y = 0`, `z` desde la vertical), debajo en PH (`z = 0`, `y` desde la horizontal) y sobre LT en `y = z = 0`.
- **Tauri, antes de F14:** spike opcional de 0,5 días tras F0 para validar el toolchain local sin añadir código productivo; la integración real y la validación en Windows, macOS y Linux corresponden a F14.

## Hito 1 — Base y primer flujo usable (F0-F5)

Primer resultado demostrable en navegador: un documento con puntos que se pueden crear, seleccionar, arrastrar, borrar y deshacer/rehacer con snapping.

### Fase 0 — Base técnica

> **Estado:** Completada ([SPEC 00](../specs/00-base-tecnica.md)).

- Crear proyecto con Vite + React + TypeScript.
- Configurar Tailwind CSS + Radix UI, ESLint, Prettier, Vitest y estructura de carpetas.
- Añadir CI con `lint`, `test` y `build` web en cada PR.
- Dejar un shell vacío que arranque.
- No incluye: git-flow, ya operativo; temas completos; layout del editor; Tauri.

**Criterio de salida:** la app arranca, pasan lint/test/build y la CI está verde en un PR de prueba.

**Estimación:** 0,5-1 d.

### Fase 1 — Puntos y proyecciones (dominio)

> **Estado:** Completada ([SPEC 01](../specs/01-puntos-y-proyecciones.md)).

- Modelar `Point3`, el sistema de papel, la conversión papel ↔ 3D y la tolerancia explícita (`epsilon`).
- Implementar la entidad punto, sus proyecciones vertical/horizontal derivadas y su cuadrante/posición.
- Cubrir pertenencia a PH, PV, LT y bisectores.
- Tests unitarios de casos normales y límite.

**Criterio de salida:** las proyecciones se derivan del modelo 3D y los casos límite están testeados.

**Estimación:** 1-1,5 d.

### Fase 2 — Documento y comandos (dominio)

> **Estado:** Completada ([SPEC 02](../specs/02-documento-y-comandos.md)).

- Definir el modelo de documento y el esquema `.dihedral` versionado con Zod, con estrategia de migraciones.
- Implementar comandos puros para crear, mover y borrar entidades, con validación, aplicación e inverso.
- Implementar historial undo/redo.
- Tests de validación de documentos, reversibilidad y rechazo de entradas inválidas.

**Criterio de salida:** un documento válido hace round-trip y cada comando se deshace y rehace correctamente.

**Estimación:** 2-3 d.

### Fase 3 — Dependencias (dominio)

> **Estado:** Completada ([SPEC 03](../specs/03-dependencias.md)).

- Registrar referencias entre entidades y validar que el grafo sea acíclico.
- Propagar cambios en orden topológico.
- Definir la política de borrado con dependientes: borrar dependientes o cancelar.
- Tests de ciclos, orden de propagación y borrado seguro.

**Criterio de salida:** no se permiten ciclos y mover o borrar una entidad base mantiene el documento coherente.

**Estimación:** 1-1,5 d.

### Fase 4 — Lienzo 2D y shell

> **Estado:** Completada ([SPEC 04](../specs/04-lienzo-2d-y-shell.md)).

- Montar el layout base: barra superior, panel de herramientas, lienzo, inspector y panel 3D, con paneles colapsables y uso en ventanas estrechas.
- Render SVG de papel, cuadrícula, línea de tierra, cuadrantes y ejes de referencia.
- Implementar zoom, paneo y ajuste de vista con Pointer Events.
- Renderizar entidades, etiquetas y estilos desde un documento de ejemplo de solo lectura.
- Definir los tokens visuales mínimos del tema Papel técnico.
- Smoke E2E en Chromium, Firefox y WebKit de carga, render y navegación.

**Criterio de salida:** el documento de ejemplo se ve y se navega con fluidez en los tres motores.

**Estimación:** 2-3 d.

### Fase 5 — Edición de puntos y snapping

> **Estado:** Completada ([SPEC 05](../specs/05-edicion-puntos-y-snapping.md)).

- Cerrar la decisión de creación de punto en papel.
- Implementar hit-testing en coordenadas de mundo y selección simple/múltiple.
- Añadir la herramienta punto, el inspector numérico y el arrastre de proyecciones: la horizontal modifica `y`, la vertical modifica `z` y `x` permanece compartida.
- Implementar snapping a rejilla, línea de tierra, puntos y proyecciones, con desactivación temporal mediante modificador.
- Conectar borrado y undo/redo a la UI.
- E2E de crear, mover, borrar, deshacer y rehacer puntos.

**Criterio de salida:** se construye y edita un escenario de puntos con precisión y coherencia 2D/3D.

**Estimación:** 3-4 d.

## Hito 2 — Fundamentos completos (F6-F10)

Se completan los fundamentos del sistema diédrico: rectas, segmentos, planos, relaciones de pertenencia y organización de la escena.

### Fase 6 — Rectas y segmentos (dominio)

> **Estado:** Completada ([SPEC 06](../specs/06-rectas-y-segmentos.md)).

- Definir la recta por dos puntos no coincidentes y derivar sus proyecciones y trazas horizontal y vertical.
- Clasificar rectas: horizontal, frontal, paralela a LT, de perfil, vertical, de punta, contenida en PH/PV y en bisectores.
- Implementar el segmento entre dos puntos.
- Implementar la pertenencia punto-recta.
- Tests de todos los tipos y casos degenerados.

**Criterio de salida:** las proyecciones, trazas y clasificaciones son correctas para cada tipo de recta y para el segmento.

**Estimación:** 2-3 d.

### Fase 7 — Herramientas de rectas y segmentos

> **Estado:** Completada ([SPEC 07](../specs/07-herramientas-rectas-y-segmentos.md)).

- Crear rectas y segmentos a partir de puntos con preview y snapping.
- Renderizar proyecciones, trazas y etiquetas.
- Propagar el movimiento de puntos base a las entidades dependientes.
- Aplicar borrado seguro con dependientes y mostrar propiedades en el inspector.
- E2E de creación, edición y borrado.

**Criterio de salida:** se pueden construir y editar rectas y segmentos sin romper dependencias.

**Estimación:** 2-3 d.

### Fase 8 — Planos y relaciones (dominio)

> **Estado:** Completada ([SPEC 08](../specs/08-planos-y-relaciones.md)).

- Admitir planos definidos por tres puntos no alineados, punto y recta, dos rectas que se cortan o son paralelas, y trazas directas.
- Derivar trazas `P`/`P'` y clasificar planos: proyectantes, paralelos a PH/PV, de perfil, paralelos a LT y que contienen LT.
- Implementar pertenencia punto-plano y recta-plano.
- Tests de definiciones, trazas y degenerados.

**Criterio de salida:** los planos se derivan correctamente de cada definición admitida y las relaciones están testeadas.

**Estimación:** 2-3 d.

### Fase 9 — Herramientas de planos y comprobaciones

- Crear planos con las definiciones admitidas y renderizar sus trazas.
- Mostrar el estado del plano en el inspector.
- Hacer visibles las comprobaciones de pertenencia punto-recta, punto-plano y recta-plano durante la selección.
- E2E del flujo de creación y consulta de planos.

**Criterio de salida:** se pueden construir planos y consultar relaciones desde la UI.

**Estimación:** 2-3 d.

### Fase 10 — Capas, estilos y guías 2D

- Crear, renombrar y ordenar capas, con visibilidad y bloqueo.
- Aplicar estilos por entidad y por capa.
- Añadir guías 2D: línea, segmento, círculo y texto. **Recortable.**
- Persistir capas, estilos y guías en el documento.
- Tests y E2E de organización de la escena.

**Criterio de salida:** la escena se puede organizar, ocultar, bloquear y anotar.

**Estimación:** 2-3 d.

## Hito 3 — 3D, archivos y exportación (F11-F13)

Se completa la explicación visual del dibujo y la persistencia local en web antes de empaquetar para escritorio.

### Fase 11 — Vista 3D y plegado

- Crear la escena con PH, PV, LT y entidades sincronizadas con el dominio.
- Añadir órbita, paneo, zoom y reset.
- Resaltar en 3D la selección 2D y viceversa.
- Mostrar rayos de proyección. **Recortable.**
- Animar el plegado del PH desde 90° hasta 0° hasta coincidir con el papel.
- Verificar comportamiento en WebKit y en los webviews de escritorio.

**Criterio de salida:** la vista 3D explica el dibujo 2D y el plegado coincide con las proyecciones.

**Estimación:** 3-4 d.

### Fase 12 — Archivos web y autoguardado

- Crear el adaptador web en `src/platform/` con IndexedDB y File System Access API, con fallback de descarga/subida.
- Implementar nuevo, abrir, guardar y guardar como.
- Implementar autoguardado y recuperación de sesión.
- Añadir lista de recientes. **Recortable.**
- Tests y E2E de creación, guardado, reapertura y recuperación sin pérdida de datos.

**Criterio de salida:** un usuario puede crear, guardar, reabrir y recuperar un documento en web.

**Estimación:** 2-3 d.

### Fase 13 — Exportación SVG y PNG

- Exportar SVG reutilizando el modelo de escena 2D.
- Exportar PNG a partir de la misma escena. **Recortable.**
- Unificar la exportación en un único punto de entrada.

**Criterio de salida:** las exportaciones reproducen fielmente el lienzo y comparten el modelo de escena.

**Estimación:** 1-2 d.

## Hito 4 — Escritorio (F14)

La capa de archivos ya existe; esta fase añade el adaptador nativo y el empaquetado.

### Fase 14 — Tauri

- Integrar Tauri 2 sobre la base web existente.
- Implementar el adaptador de archivos nativo con diálogos y sistema de archivos.
- Asociar la extensión `.dihedral` y configurar iconos e instaladores.
- Configurar build y smoke test en Windows, macOS y Linux, idealmente con matrix en CI.
- No incluir empaquetado móvil.

**Criterio de salida:** la app de escritorio abre, guarda y exporta archivos locales y compila en los tres sistemas.

**Estimación:** 2-4 d.

## Hito 5 — Pulido y release (F15-F16)

### Fase 15 — Pulido UX y temas

- Completar el tema Blueprint y ajustar Papel técnico. **Recortables: tema Blueprint y proyecto de ejemplo.**
- Pulir atajos y añadir ayuda de atajos.
- Añadir estados vacíos y mensajes de error.
- Incluir un proyecto de ejemplo. **Recortable.**
- Revisar layout en ventanas estrechas e interacción por teclado.

**Criterio de salida:** la interfaz es coherente en español, accesible por teclado y funciona en ambos temas si no se recortan.

**Estimación:** 2-3 d.

### Fase 16 — QA, hardening y release

- Ejecutar tests E2E de los flujos críticos en Chromium, Firefox y WebKit.
- Revisar rendimiento con escenas grandes.
- Revisar accesibilidad básica de teclado y contraste.
- Hacer smoke test de los instaladores en los tres sistemas de escritorio.
- Corregir bugs y preparar la release 0.1.0.

**Criterio de salida:** MVP estable para uso local en web y escritorio, publicado como release 0.1.0.

**Estimación:** 3-5 d.

## Fuera del MVP

- Intersecciones, paralelismo, perpendicularidad, distancias y ángulos.
- Abatimientos, giros y cambios de plano.
- Superficies, secciones, desarrollos, poliedros, esfera, toro y sombras.
- Ejercicios guiados, teoría y validación automática.
- Vista auxiliar de perfil completa.
- Cuentas, sincronización en la nube y colaboración.
- Empaquetado móvil/tablet y UI táctil específica.
