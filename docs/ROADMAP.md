# Roadmap

Plan de implementación del MVP de Dihedral. Las estimaciones son orientativas.

## Resumen

| Fase | Contenido | Estado | Estimación |
|---|---|---|---:|
| 0 | Base del proyecto, tooling, temas y layout | Pendiente | 1 día |
| 1 | Dominio geométrico, documento, comandos y tests | Pendiente | 2-3 días |
| 2 | Lienzo 2D, render, selección y snapping | Pendiente | 3-4 días |
| 3 | Herramientas de punto, recta, plano, segmento y guías | Pendiente | 4-5 días |
| 4 | Vista 3D y animación de plegado | Pendiente | 2-3 días |
| 5 | Archivos, autoguardado, exportación y ayuda | Pendiente | 2-3 días |
| 6 | Empaquetado Tauri y build web | Pendiente | 2-3 días |
| 7 | QA, rendimiento, accesibilidad y release | Pendiente | 2 días |

**Total orientativo:** 18-24 días.

## Plataforma objetivo

- **MVP:** web y escritorio en Windows, macOS y Linux.
- **Preparado para después:** móvil/tablet (Android/iOS) mediante Tauri 2 mobile y UI táctil específica.
- **Enfoque MVP:** no empaquetar móvil ni diseñar una UI táctil completa, pero evitar decisiones que bloqueen esa evolución.

## Fase 0 — Base

- Crear proyecto con Vite + React + TypeScript.
- Configurar ESLint, Prettier, Vitest y estructura de carpetas.
- Definir tokens visuales y temas **Papel técnico** / **Blueprint**.
- Montar layout base: barra superior, panel de herramientas, lienzo, inspector, panel 3D.
- Dejar paneles colapsables y layout usable en ventanas estrechas.
- Definir capa `platform/` para aislar capacidades de navegador y escritorio.
- Verificar entorno Tauri en Windows, macOS y Linux (WebView2/WebKitGTK, Rust, toolchains).
- Inicializar Git con git-flow (`main` + `develop`) y protección de ramas en GitHub.
- Añadir plantilla de PR y skill/comandos de apoyo al flujo Git; dejar CI para cuando exista el scaffold.

**Criterio de salida:** la app arranca en web, muestra el layout y pasa lint/test/build.

## Fase 1 — Dominio

- Modelar entidades: punto, recta, plano, segmento y guía.
- Implementar proyecciones y conversión papel ↔ modelo 3D.
- Calcular trazas y clasificaciones de puntos, rectas y planos.
- Implementar dependencias entre entidades con validación acíclica.
- Definir esquema del documento `.dihedral` con Zod y versión inicial.
- Implementar comandos puros y base de undo/redo.

**Criterio de salida:** tests unitarios cubren geometría, validación y comandos.

## Fase 2 — Lienzo 2D

- Render SVG de línea de tierra, cuadrantes, rejilla y ejes de referencia.
- Implementar zoom, paneo y ajuste de vista con Pointer Events.
- Renderizar proyecciones, etiquetas y estilos.
- Selección simple/múltiple y resaltado.
- Snapping a rejilla, puntos, proyecciones y línea de tierra.
- Exportación SVG.
- Probar interacción básica en Chromium, Firefox y WebKit.

**Criterio de salida:** se pueden visualizar y seleccionar entidades con navegación fluida.

## Fase 3 — Herramientas y edición

- Herramientas: seleccionar, punto, recta, plano, segmento y guías.
- Inspector numérico para coordenadas y propiedades.
- Arrastre de proyecciones con coherencia geométrica.
- Gestión de capas, visibilidad, bloqueo y estilos.
- Borrado seguro con dependientes.
- Comprobaciones de pertenencia punto-recta, punto-plano y recta-plano.
- Mantener hit-testing e interacción independientes del dispositivo de entrada.

**Criterio de salida:** se puede construir y editar una escena de fundamentos completa.

## Fase 4 — Vista 3D

- Escena 3D con PH, PV, LT y entidades sincronizadas.
- Controles de órbita, paneo, zoom y reset.
- Rayos de proyección y resaltado sincronizado con 2D.
- Animación de plegado del PH hasta coincidir con la representación en papel.
- Verificar comportamiento en WebKit y en los webviews de escritorio.

**Criterio de salida:** la vista 3D explica el dibujo 2D y el plegado coincide con las proyecciones.

## Fase 5 — Archivos y UX

- Nuevo, abrir, guardar, guardar como.
- Autoguardado y recuperación de sesión.
- Lista de recientes.
- Exportación PNG.
- Proyecto de ejemplo y guía rápida de atajos.
- Pulido de atajos, estados vacíos y mensajes de error.
- Implementar almacenamiento por adaptadores: navegador (IndexedDB + descarga/subida con fallback) y Tauri (diálogos/fs nativos).

**Criterio de salida:** un usuario puede crear, guardar, reabrir y exportar un documento sin perder datos.

## Fase 6 — Escritorio

- Integrar Tauri 2.
- Usar diálogos nativos y acceso a sistema de archivos.
- Asociar extensión `.dihedral`.
- Configurar iconos e instaladores.
- Validar build web y desktop desde la misma base en Windows, macOS y Linux.
- No incluir empaquetado móvil en esta fase.

**Criterio de salida:** la app se ejecuta como desktop en Windows, macOS y Linux y abre/guarda archivos locales.

## Fase 7 — QA y release

- Tests E2E de flujos principales.
- E2E web en Chromium, Firefox y WebKit.
- Revisión de rendimiento con escenas grandes.
- Revisión de accesibilidad básica de teclado y contraste.
- Smoke test de empaquetado de escritorio en los tres sistemas.
- Corrección de bugs y preparación de release MVP.

**Criterio de salida:** MVP estable para uso local en web y escritorio.

## Fuera del MVP

- Intersecciones, paralelismo, perpendicularidad, distancias y ángulos.
- Abatimientos, giros y cambios de plano.
- Superficies, secciones, desarrollos, poliedros, esfera, toro y sombras.
- Ejercicios guiados, teoría y validación automática.
- Vista auxiliar de perfil completa.
- Cuentas, sincronización en la nube y colaboración.
- Empaquetado móvil/tablet y UI táctil específica.
