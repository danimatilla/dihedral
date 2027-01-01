import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Popover } from 'radix-ui';
import type { EntityId, PointEntity } from '../domain/document';
import { toPaper, withHorizontalProjection, withVerticalProjection } from '../domain/point';
import type { PaperPoint, Point3 } from '../domain/point';
import { applyDragPreview, EDITOR_TOOLS, useDocumentStore } from '../features/editor/documentStore';
import type { DragPreview, EditorTool } from '../features/editor/documentStore';
import { useEditorStore } from '../features/editor/editorStore';
import {
  DRAG_THRESHOLD_PX,
  getMarqueeSelection,
  hitTestProjections,
  hitTestStrokes,
} from '../features/editor/hitTesting';
import type { HitCandidate, StrokeHitCandidate } from '../features/editor/hitTesting';
import { pointFromPaperClick } from '../features/editor/pointCreation';
import {
  buildPaperScene,
  clipLineProjectionToRect,
  getSceneBounds,
  PROJECTION_KINDS,
} from '../features/editor/paperScene';
import type {
  ClippedLineProjection,
  PaperScene,
  ProjectionKind,
  SceneLine,
  SceneProjection,
} from '../features/editor/paperScene';
import { snapPaperPoint } from '../features/editor/snapping';
import type { SnapGuide } from '../features/editor/snapping';
import {
  WHEEL_ZOOM_SENSITIVITY,
  ZOOM_STEP_FACTOR,
  getVisibleGridLines,
  screenToWorld,
  worldToScreen,
} from '../features/editor/viewport';
import type { CanvasPoint, CanvasSize, ViewportTransform } from '../features/editor/viewport';

type PaperCanvasProps = {
  scene: PaperScene;
};

type ActivePointer = { x: number; y: number };
type PanState = { pointerId: number; lastX: number; lastY: number };
type PinchMetrics = { distance: number; midX: number; midY: number };
type DragState = {
  pointIds: EntityId[];
  kind: ProjectionKind;
  origin: Point3;
  startPaper: PaperPoint;
};
type PrimaryGesture = {
  pointerId: number;
  startCanvas: CanvasPoint;
  startClientX: number;
  startClientY: number;
  lastClientX: number;
  lastClientY: number;
  viewport: ViewportTransform;
  hitCandidates: HitCandidate[];
  strokeHit: StrokeHitCandidate | null;
  drag: DragState | null;
  marqueeActive: boolean;
};
type StackResolution =
  { kind: 'select'; pointId: EntityId } | { kind: 'open-selector'; pointIds: EntityId[] };
type StackSelectorState = {
  pointIds: EntityId[];
  kind: ProjectionKind;
  anchor: CanvasPoint;
};
type StackGroup = {
  key: string;
  kind: ProjectionKind;
  screen: CanvasPoint;
  pointIds: EntityId[];
};
type MarqueeRect = { start: CanvasPoint; end: CanvasPoint };
type VisibleSceneLine = { item: SceneLine; clip: ClippedLineProjection };

const INTERACTIVE_TARGET_SELECTOR = 'input, textarea, select, button, a, [contenteditable]';
const WHEEL_DELTA_MODE_LINE = 1;
const WHEEL_DELTA_MODE_PAGE = 2;

function getElementSize(element: HTMLElement): CanvasSize {
  const rect = element.getBoundingClientRect();
  return { width: rect.width, height: rect.height };
}

function getCanvasPoint(element: HTMLElement, clientX: number, clientY: number): CanvasPoint {
  const rect = element.getBoundingClientRect();
  return { x: clientX - rect.left, y: clientY - rect.top };
}

function getPinchMetrics(pointers: ReadonlyMap<number, ActivePointer>): PinchMetrics {
  const [first, second] = [...pointers.values()];
  if (!first || !second) {
    return { distance: 0, midX: 0, midY: 0 };
  }
  return {
    distance: Math.hypot(second.x - first.x, second.y - first.y),
    midX: (first.x + second.x) / 2,
    midY: (first.y + second.y) / 2,
  };
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return target.isContentEditable || target.closest(INTERACTIVE_TARGET_SELECTOR) !== null;
}

function resolveStackedHit(
  candidates: readonly HitCandidate[],
  selectedIds: readonly EntityId[],
): StackResolution {
  const first = candidates[0];
  if (!first) {
    return { kind: 'open-selector', pointIds: [] };
  }
  const tied = candidates.filter((candidate) => candidate.distancePx === first.distancePx);
  const ids = [...new Set(tied.map((candidate) => candidate.pointId))];
  if (ids.length === 1) {
    return { kind: 'select', pointId: ids[0] as EntityId };
  }
  const selected = ids.filter((id) => selectedIds.includes(id));
  if (selected.length === 1) {
    return { kind: 'select', pointId: selected[0] as EntityId };
  }
  return { kind: 'open-selector', pointIds: ids };
}

function createDragState(
  gesture: PrimaryGesture,
  documentPoints: readonly PointEntity[],
  selectedIds: readonly EntityId[],
): DragState | null {
  const resolution = resolveStackedHit(gesture.hitCandidates, selectedIds);
  if (resolution.kind !== 'select') {
    return null;
  }
  const candidate = gesture.hitCandidates.find((item) => item.pointId === resolution.pointId);
  const found = documentPoints.find((point) => point.id === resolution.pointId);
  if (!candidate || !found) {
    return null;
  }
  const origin: Point3 = { x: found.x, y: found.y, z: found.z };
  return {
    pointIds: selectedIds.includes(resolution.pointId) ? [...selectedIds] : [resolution.pointId],
    kind: candidate.kind,
    origin,
    startPaper: toPaper(origin)[candidate.kind],
  };
}

function getStackGroups(
  projections: readonly SceneProjection[],
  viewport: ViewportTransform,
): StackGroup[] {
  const groups = new Map<string, StackGroup>();
  projections.forEach((projection) => {
    const screen = worldToScreen(projection.position, viewport);
    const key = `${projection.kind}:${screen.x}:${screen.y}`;
    const group = groups.get(key);
    if (group) {
      group.pointIds.push(projection.pointId);
    } else {
      groups.set(key, { key, kind: projection.kind, screen, pointIds: [projection.pointId] });
    }
  });
  return [...groups.values()].filter((group) => group.pointIds.length > 1);
}

function getProjectionLabel(
  projections: readonly SceneProjection[],
  pointId: EntityId,
  kind: ProjectionKind,
): string {
  return (
    projections.find((item) => item.pointId === pointId && item.kind === kind)?.label ?? pointId
  );
}

function getDragTo(drag: DragState, target: PaperPoint): Point3 {
  if (drag.pointIds.length === 1) {
    return drag.kind === PROJECTION_KINDS.HORIZONTAL
      ? withHorizontalProjection(drag.origin, target)
      : withVerticalProjection(drag.origin, target);
  }

  const dx = target.x - drag.startPaper.x;
  const dy = target.y - drag.startPaper.y;
  return drag.kind === PROJECTION_KINDS.HORIZONTAL
    ? { x: drag.origin.x + dx, y: drag.origin.y + dy, z: drag.origin.z }
    : { x: drag.origin.x + dx, y: drag.origin.y, z: drag.origin.z - dy };
}

function planeColorToken(kind: ProjectionKind): string {
  return kind === PROJECTION_KINDS.HORIZONTAL
    ? 'var(--color-projection-horizontal)'
    : 'var(--color-projection-vertical)';
}

function isCreationTool(tool: EditorTool): boolean {
  return tool === EDITOR_TOOLS.LINE || tool === EDITOR_TOOLS.SEGMENT;
}

function getLineLabelAnchor(
  clip: ClippedLineProjection,
  kind: ProjectionKind,
  viewport: ViewportTransform,
): CanvasPoint {
  if ('start' in clip) {
    const a = worldToScreen(clip.start, viewport);
    const b = worldToScreen(clip.end, viewport);
    const t = kind === PROJECTION_KINDS.HORIZONTAL ? 0.35 : 0.65;
    return { x: a.x + (b.x - a.x) * t - 6, y: a.y + (b.y - a.y) * t - 6 };
  }

  const screen = worldToScreen(clip.position, viewport);
  return { x: screen.x + 10, y: screen.y - 10 };
}

function capturePointer(element: HTMLElement, pointerId: number): void {
  try {
    element.setPointerCapture?.(pointerId);
  } catch {
    // The pointer can be released before capture is requested.
  }
}

function releasePointer(element: HTMLElement, pointerId: number): void {
  try {
    if (element.hasPointerCapture?.(pointerId)) {
      element.releasePointerCapture(pointerId);
    }
  } catch {
    // The pointer can already be gone on release.
  }
}

export function PaperCanvas({ scene }: PaperCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewport = useEditorStore((state) => state.viewport);
  const canvasSize = useEditorStore((state) => state.canvasSize);
  const hasInitialFit = useEditorStore((state) => state.hasInitialFit);
  const activePointersRef = useRef<Map<number, ActivePointer>>(new Map());
  const panRef = useRef<PanState | null>(null);
  const pinchRef = useRef<PinchMetrics | null>(null);
  const primaryRef = useRef<PrimaryGesture | null>(null);
  const spacePressedRef = useRef(false);
  const altPressedRef = useRef(false);
  const document = useDocumentStore((state) => state.document);
  const selectedIds = useDocumentStore((state) => state.selectedIds);
  const activeTool = useDocumentStore((state) => state.activeTool);
  const anchorPointId = useDocumentStore((state) => state.anchorPointId);
  const dragPreview = useDocumentStore((state) => state.dragPreview);
  const [isPanning, setIsPanning] = useState(false);
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [stackSelector, setStackSelector] = useState<StackSelectorState | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [marqueeRect, setMarqueeRect] = useState<MarqueeRect | null>(null);
  const [hoveredPointId, setHoveredPointId] = useState<EntityId | null>(null);
  const bounds = useMemo(() => getSceneBounds(scene), [scene]);
  const visualScene = useMemo(
    () => (dragPreview ? buildPaperScene(applyDragPreview(document, dragPreview)) : scene),
    [document, dragPreview, scene],
  );
  const visiblePaperRect = useMemo(() => {
    const topLeft = screenToWorld({ x: 0, y: 0 }, viewport);
    const bottomRight = screenToWorld({ x: canvasSize.width, y: canvasSize.height }, viewport);
    return { minX: topLeft.x, maxX: bottomRight.x, minY: topLeft.y, maxY: bottomRight.y };
  }, [canvasSize, viewport]);
  const visibleLines = useMemo<VisibleSceneLine[]>(
    () =>
      visualScene.lines
        .map((item) => ({ item, clip: clipLineProjectionToRect(item.geometry, visiblePaperRect) }))
        .filter((entry): entry is VisibleSceneLine => entry.clip !== null),
    [visualScene, visiblePaperRect],
  );
  const stackGroups = useMemo(
    () => getStackGroups(visualScene.projections, viewport),
    [visualScene, viewport],
  );
  const selectedProjections = useMemo(
    () => visualScene.projections.filter((projection) => selectedIds.includes(projection.pointId)),
    [visualScene, selectedIds],
  );

  const updateDragPreview = useCallback(
    (
      gesture: PrimaryGesture,
      clientX: number,
      clientY: number,
      suppressSnap: boolean,
    ): DragPreview | null => {
      const element = containerRef.current;
      const drag = gesture.drag;
      if (!element || !drag) {
        return null;
      }
      const cursor = screenToWorld(getCanvasPoint(element, clientX, clientY), gesture.viewport);
      const editor = useDocumentStore.getState();
      const { position, guides } = snapPaperPoint(
        cursor,
        gesture.viewport,
        scene.projections,
        drag.kind,
        {
          enabled: editor.snapEnabled && !suppressSnap,
          excludePointIds: drag.pointIds,
        },
      );
      setSnapGuides(guides);
      const preview: DragPreview = {
        pointIds: drag.pointIds,
        kind: drag.kind,
        origin: drag.origin,
        to: getDragTo(drag, position),
      };
      editor.setDragPreview(preview);
      return preview;
    },
    [scene],
  );

  const cancelPrimaryGesture = useCallback(() => {
    const gesture = primaryRef.current;
    if (!gesture) {
      return;
    }
    primaryRef.current = null;
    const element = containerRef.current;
    if (element) {
      releasePointer(element, gesture.pointerId);
    }
    useDocumentStore.getState().setDragPreview(null);
    setSnapGuides([]);
  }, []);

  const [prevActiveTool, setPrevActiveTool] = useState(activeTool);
  if (prevActiveTool !== activeTool) {
    setPrevActiveTool(activeTool);
    setHoveredPointId(null);
  }

  useEffect(() => {
    const element = containerRef.current;
    if (!element) {
      return;
    }

    const measure = (size: CanvasSize) => {
      useEditorStore.getState().setCanvasSize(size);
      if (size.width > 0 && size.height > 0 && bounds) {
        useEditorStore.getState().fitInitialView(bounds);
      }
    };

    measure(getElementSize(element));

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) {
        return;
      }
      const { width, height } = entry.contentRect;
      measure({ width, height });
    });
    observer.observe(element);

    return () => observer.disconnect();
  }, [bounds]);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) {
      return;
    }

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta =
        event.deltaMode === WHEEL_DELTA_MODE_LINE
          ? event.deltaY * 16
          : event.deltaMode === WHEEL_DELTA_MODE_PAGE
            ? event.deltaY * 400
            : event.deltaY;
      const factor = Math.exp(-delta * WHEEL_ZOOM_SENSITIVITY);
      const anchor = getCanvasPoint(element, event.clientX, event.clientY);
      useEditorStore.getState().zoomAt(anchor, factor);
    };

    element.addEventListener('wheel', handleWheel, { passive: false });
    return () => element.removeEventListener('wheel', handleWheel);
  }, []);

  useEffect(() => {
    const releaseSpace = () => {
      spacePressedRef.current = false;
      altPressedRef.current = false;
      setIsSpacePressed(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Alt') {
        altPressedRef.current = true;
        const gesture = primaryRef.current;
        if (gesture?.drag) {
          updateDragPreview(gesture, gesture.lastClientX, gesture.lastClientY, true);
        }
        return;
      }

      if (useDocumentStore.getState().pendingDelete !== null) {
        return;
      }

      if (isInteractiveTarget(event.target)) {
        return;
      }

      const undoRedo =
        (event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'z';
      if (undoRedo) {
        event.preventDefault();
        const editor = useDocumentStore.getState();
        if (event.shiftKey) {
          editor.redo();
        } else {
          editor.undo();
        }
        return;
      }
      if (event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        useDocumentStore.getState().redo();
        return;
      }
      if (
        (event.key === 'Delete' || event.key === 'Backspace') &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey
      ) {
        const editor = useDocumentStore.getState();
        if (editor.selectedIds.length > 0) {
          event.preventDefault();
          editor.deleteSelected();
        }
        return;
      }

      if (event.key === 'Escape') {
        if (primaryRef.current?.drag) {
          event.preventDefault();
          cancelPrimaryGesture();
        } else if (stackSelector) {
          setStackSelector(null);
        } else if (useDocumentStore.getState().anchorPointId !== null) {
          useDocumentStore.getState().clearAnchorPoint();
        } else {
          useDocumentStore.getState().setTool(EDITOR_TOOLS.SELECT);
        }
        setHoveredPointId(null);
        return;
      }

      if (event.code === 'Space' || event.key === ' ') {
        if (!event.repeat) {
          spacePressedRef.current = true;
          setIsSpacePressed(true);
        }
        return;
      }

      const store = useEditorStore.getState();
      if (event.key === '0') {
        event.preventDefault();
        if (bounds) {
          store.fitView(bounds);
        } else {
          store.resetView();
        }
      } else if (event.key === '+' || event.key === '=') {
        event.preventDefault();
        store.zoomAtCenter(ZOOM_STEP_FACTOR);
      } else if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        store.zoomAtCenter(1 / ZOOM_STEP_FACTOR);
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space' || event.key === ' ') {
        releaseSpace();
      } else if (event.key === 'Alt') {
        altPressedRef.current = false;
        const gesture = primaryRef.current;
        if (gesture?.drag) {
          updateDragPreview(gesture, gesture.lastClientX, gesture.lastClientY, event.altKey);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', releaseSpace);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', releaseSpace);
    };
  }, [bounds, cancelPrimaryGesture, stackSelector, updateDragPreview]);

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const element = containerRef.current;
      if (!element) {
        return;
      }

      const isMiddleButton = event.button === 1;
      const isSpacePan = event.button === 0 && spacePressedRef.current;
      if (isMiddleButton) {
        event.preventDefault();
      }

      if (isMiddleButton || isSpacePan) {
        capturePointer(element, event.pointerId);
        panRef.current = { pointerId: event.pointerId, lastX: event.clientX, lastY: event.clientY };
        setIsPanning(true);
        return;
      }

      if (event.pointerType === 'touch') {
        activePointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        capturePointer(element, event.pointerId);
        if (activePointersRef.current.size === 2) {
          panRef.current = null;
          setIsPanning(false);
          primaryRef.current = null;
          useDocumentStore.getState().setDragPreview(null);
          setSnapGuides([]);
          setMarqueeRect(null);
          pinchRef.current = getPinchMetrics(activePointersRef.current);
          return;
        }
      }

      if (event.button !== 0) {
        return;
      }

      const viewport = useEditorStore.getState().viewport;
      const canvasPoint = getCanvasPoint(element, event.clientX, event.clientY);
      const pointHits = hitTestProjections(canvasPoint, viewport, visualScene.projections);
      const strokeHit =
        useDocumentStore.getState().activeTool === EDITOR_TOOLS.SELECT && pointHits.length === 0
          ? (hitTestStrokes(canvasPoint, viewport, visualScene, visiblePaperRect)[0] ?? null)
          : null;
      if (isCreationTool(useDocumentStore.getState().activeTool)) {
        setStackSelector(null);
      }
      capturePointer(element, event.pointerId);
      primaryRef.current = {
        pointerId: event.pointerId,
        startCanvas: canvasPoint,
        startClientX: event.clientX,
        startClientY: event.clientY,
        lastClientX: event.clientX,
        lastClientY: event.clientY,
        viewport,
        hitCandidates: pointHits,
        strokeHit,
        drag: null,
        marqueeActive: false,
      };
    },
    [visualScene, visiblePaperRect],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const element = containerRef.current;
      if (!element) {
        return;
      }

      const pointers = activePointersRef.current;
      if (event.pointerType === 'touch' && pointers.has(event.pointerId)) {
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      }

      if (pointers.size === 2) {
        const current = getPinchMetrics(pointers);
        const previous = pinchRef.current;
        if (previous && previous.distance > 0 && current.distance > 0) {
          const anchor = getCanvasPoint(element, current.midX, current.midY);
          const store = useEditorStore.getState();
          store.zoomAt(anchor, current.distance / previous.distance);
          store.pan(current.midX - previous.midX, current.midY - previous.midY);
        }
        pinchRef.current = current;
        return;
      }

      const pan = panRef.current;
      if (pan && pan.pointerId === event.pointerId) {
        useEditorStore.getState().pan(event.clientX - pan.lastX, event.clientY - pan.lastY);
        panRef.current = { ...pan, lastX: event.clientX, lastY: event.clientY };
        return;
      }

      const currentCanvas = getCanvasPoint(element, event.clientX, event.clientY);
      const tool = useDocumentStore.getState().activeTool;
      if (tool === EDITOR_TOOLS.LINE || tool === EDITOR_TOOLS.SEGMENT) {
        const next =
          hitTestProjections(
            currentCanvas,
            useEditorStore.getState().viewport,
            visualScene.projections,
          )[0]?.pointId ?? null;
        setHoveredPointId((prev) => (prev === next ? prev : next));
      } else {
        setHoveredPointId((prev) => (prev === null ? prev : null));
      }

      const gesture = primaryRef.current;
      if (gesture?.pointerId !== event.pointerId) {
        return;
      }
      gesture.lastClientX = event.clientX;
      gesture.lastClientY = event.clientY;

      if (gesture.marqueeActive) {
        setMarqueeRect({ start: gesture.startCanvas, end: currentCanvas });
        return;
      }

      if (!gesture.drag) {
        const moved = Math.hypot(
          event.clientX - gesture.startClientX,
          event.clientY - gesture.startClientY,
        );
        if (moved <= DRAG_THRESHOLD_PX) {
          return;
        }
        if (gesture.hitCandidates.length === 0 && !gesture.strokeHit) {
          if (useDocumentStore.getState().activeTool === EDITOR_TOOLS.SELECT) {
            gesture.marqueeActive = true;
            setMarqueeRect({ start: gesture.startCanvas, end: currentCanvas });
          }
          return;
        }
        const editor = useDocumentStore.getState();
        const drag = createDragState(gesture, editor.document.points, editor.selectedIds);
        if (!drag) {
          return;
        }
        if (
          drag.pointIds.length === 1 &&
          !editor.selectedIds.includes(drag.pointIds[0] as EntityId)
        ) {
          editor.setSelection(drag.pointIds);
        }
        gesture.drag = drag;
      }

      updateDragPreview(
        gesture,
        event.clientX,
        event.clientY,
        altPressedRef.current || event.altKey,
      );
    },
    [updateDragPreview, visualScene],
  );

  const handlePointerEnd = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const element = containerRef.current;
      if (element) {
        releasePointer(element, event.pointerId);
      }
      activePointersRef.current.delete(event.pointerId);
      if (panRef.current?.pointerId === event.pointerId) {
        panRef.current = null;
        setIsPanning(false);
      }
      if (activePointersRef.current.size < 2) {
        pinchRef.current = null;
      }

      const gesture = primaryRef.current;
      if (gesture?.pointerId !== event.pointerId) {
        return;
      }
      primaryRef.current = null;

      const currentCanvas = element ? getCanvasPoint(element, event.clientX, event.clientY) : null;
      if (gesture.marqueeActive) {
        setMarqueeRect(null);
        if (event.type === 'pointerup' && currentCanvas) {
          const selected = getMarqueeSelection(
            gesture.startCanvas,
            currentCanvas,
            gesture.viewport,
            scene,
          );
          useDocumentStore.getState().setSelection(selected);
        }
        return;
      }

      const suppressSnap = altPressedRef.current || event.altKey;
      if (gesture.drag) {
        if (event.type === 'pointerup') {
          updateDragPreview(gesture, event.clientX, event.clientY, suppressSnap);
          useDocumentStore.getState().commitDrag();
        } else {
          useDocumentStore.getState().setDragPreview(null);
        }
        setSnapGuides([]);
        return;
      }

      if (event.type !== 'pointerup' || !element || !currentCanvas) {
        setHoveredPointId(null);
        return;
      }
      const moved = Math.hypot(
        event.clientX - gesture.startClientX,
        event.clientY - gesture.startClientY,
      );

      const editor = useDocumentStore.getState();
      const toggle = event.shiftKey || event.ctrlKey || event.metaKey;
      if (moved > DRAG_THRESHOLD_PX) {
        const isStrokeClick =
          editor.activeTool === EDITOR_TOOLS.SELECT &&
          gesture.hitCandidates.length === 0 &&
          gesture.strokeHit;
        if (!isStrokeClick) {
          return;
        }
      }
      if (isCreationTool(editor.activeTool)) {
        const hits = hitTestProjections(
          currentCanvas,
          useEditorStore.getState().viewport,
          visualScene.projections,
        );
        const first = hits[0];
        if (first) {
          editor.handleCreationPointClick(first.pointId);
        }
        return;
      }

      if (
        editor.activeTool === EDITOR_TOOLS.SELECT &&
        gesture.hitCandidates.length === 0 &&
        gesture.strokeHit
      ) {
        if (toggle) {
          editor.toggleSelection(gesture.strokeHit.entityId);
        } else {
          editor.setSelection([gesture.strokeHit.entityId]);
        }
        return;
      }

      if (gesture.hitCandidates.length > 0) {
        const resolution = resolveStackedHit(gesture.hitCandidates, editor.selectedIds);
        if (resolution.kind === 'select') {
          if (toggle) {
            editor.toggleSelection(resolution.pointId);
          } else {
            editor.setSelection([resolution.pointId]);
          }
        } else {
          const kind =
            gesture.hitCandidates.find((candidate) =>
              resolution.pointIds.includes(candidate.pointId),
            )?.kind ?? PROJECTION_KINDS.HORIZONTAL;
          setStackSelector({ pointIds: resolution.pointIds, kind, anchor: currentCanvas });
        }
        return;
      }

      if (editor.activeTool === EDITOR_TOOLS.SELECT) {
        if (!toggle) {
          editor.clearSelection();
        }
        return;
      }

      const point = pointFromPaperClick(currentCanvas, gesture.viewport, scene.projections, {
        snapEnabled: editor.snapEnabled && !suppressSnap,
      });
      editor.createPoint(point);
    },
    [scene, updateDragPreview, visualScene],
  );

  const grid = getVisibleGridLines(viewport, canvasSize);
  const groundLineY = worldToScreen({ x: 0, y: 0 }, viewport).y;
  const referenceAxisX = worldToScreen({ x: 0, y: 0 }, viewport).x;
  const ready = canvasSize.width > 0 && canvasSize.height > 0 && hasInitialFit;
  const marquee = marqueeRect
    ? {
        x: Math.min(marqueeRect.start.x, marqueeRect.end.x),
        y: Math.min(marqueeRect.start.y, marqueeRect.end.y),
        width: Math.abs(marqueeRect.end.x - marqueeRect.start.x),
        height: Math.abs(marqueeRect.end.y - marqueeRect.start.y),
      }
    : null;
  const cursorClass = isPanning
    ? 'cursor-grabbing'
    : isSpacePressed
      ? 'cursor-grab'
      : 'cursor-default';
  const anchorPoint = anchorPointId
    ? (document.points.find((point) => point.id === anchorPointId) ?? null)
    : null;
  const hoveredPoint = hoveredPointId
    ? (document.points.find((point) => point.id === hoveredPointId) ?? null)
    : null;
  const creationPreview =
    isCreationTool(activeTool) && anchorPoint && hoveredPoint && hoveredPointId !== anchorPointId
      ? { anchor: toPaper(anchorPoint), hover: toPaper(hoveredPoint) }
      : null;
  const creationHover =
    isCreationTool(activeTool) && hoveredPoint
      ? { pointId: hoveredPoint.id, paper: toPaper(hoveredPoint) }
      : null;
  const showStackBadges = activeTool === EDITOR_TOOLS.SELECT || activeTool === EDITOR_TOOLS.POINT;

  return (
    <div
      ref={containerRef}
      data-testid="paper-canvas"
      data-ready={ready ? 'true' : undefined}
      data-stack-selector-open={stackSelector ? 'true' : undefined}
      data-snap-active={snapGuides.length > 0 ? 'true' : undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onPointerLeave={() => setHoveredPointId(null)}
      onAuxClick={(event) => {
        if (event.button === 1) {
          event.preventDefault();
        }
      }}
      className={`relative h-full w-full touch-none overflow-hidden bg-paper-bg select-none ${cursorClass}`}
    >
      <svg
        width={canvasSize.width}
        height={canvasSize.height}
        viewBox={`0 0 ${canvasSize.width} ${canvasSize.height}`}
        className="block h-full w-full"
        aria-label="Lienzo de dibujo diédrico"
      >
        <g data-layer="paper">
          <rect
            x={0}
            y={0}
            width={canvasSize.width}
            height={canvasSize.height}
            fill="var(--color-paper-bg)"
          />
        </g>

        <g data-layer="grid">
          {grid.vertical.map((line, index) => (
            <line
              key={`v-${index}`}
              x1={line.position}
              y1={0}
              x2={line.position}
              y2={canvasSize.height}
              stroke={line.major ? 'var(--color-paper-grid-major)' : 'var(--color-paper-grid)'}
              strokeWidth={line.major ? 1 : 0.5}
            />
          ))}
          {grid.horizontal.map((line, index) => (
            <line
              key={`h-${index}`}
              x1={0}
              y1={line.position}
              x2={canvasSize.width}
              y2={line.position}
              stroke={line.major ? 'var(--color-paper-grid-major)' : 'var(--color-paper-grid)'}
              strokeWidth={line.major ? 1 : 0.5}
            />
          ))}
        </g>

        <g data-layer="reference">
          <line
            x1={referenceAxisX}
            y1={0}
            x2={referenceAxisX}
            y2={canvasSize.height}
            stroke="var(--color-reference-axis)"
            strokeWidth={1}
            strokeDasharray="6 4"
          />
        </g>

        <g data-layer="ground-line">
          <line
            x1={0}
            y1={groundLineY}
            x2={canvasSize.width}
            y2={groundLineY}
            stroke="var(--color-ground-line)"
            strokeWidth={2}
          />
          <text
            x={12}
            y={groundLineY - 8}
            fill="var(--color-ink-muted)"
            fontSize={12}
            textAnchor="start"
          >
            PV
          </text>
          <text
            x={12}
            y={groundLineY + 16}
            fill="var(--color-ink-muted)"
            fontSize={12}
            textAnchor="start"
          >
            PH
          </text>
        </g>

        <g data-layer="snap-guides">
          {snapGuides.map((guide, index) => {
            if (guide.kind === 'projection') {
              const screen = worldToScreen(guide.position, viewport);
              return (
                <circle
                  key={`projection-${index}`}
                  data-testid="snap-guide"
                  data-guide-kind="projection"
                  cx={screen.x}
                  cy={screen.y}
                  r={9}
                  fill="none"
                  stroke="var(--color-snap-guide)"
                  strokeWidth={2}
                />
              );
            }
            if (guide.kind === 'x-alignment') {
              const x = worldToScreen({ x: guide.x, y: 0 }, viewport).x;
              return (
                <line
                  key={`x-${index}`}
                  data-testid="snap-guide"
                  data-guide-kind="x-alignment"
                  x1={x}
                  y1={0}
                  x2={x}
                  y2={canvasSize.height}
                  stroke="var(--color-snap-guide)"
                  strokeWidth={1}
                  strokeDasharray="4 4"
                />
              );
            }
            return (
              <line
                key={`ground-${index}`}
                data-testid="snap-guide"
                data-guide-kind="ground-line"
                x1={0}
                y1={groundLineY}
                x2={canvasSize.width}
                y2={groundLineY}
                stroke="var(--color-snap-guide)"
                strokeWidth={1}
                strokeDasharray="4 4"
              />
            );
          })}
        </g>

        <g data-layer="strokes">
          {visibleLines.map(({ item, clip }) => {
            const selected = selectedIds.includes(item.lineId) ? 'true' : undefined;
            const color = planeColorToken(item.kind);

            if ('position' in clip) {
              const screen = worldToScreen(clip.position, viewport);
              return (
                <circle
                  key={item.key}
                  data-testid="line-point-projection"
                  data-line-id={item.lineId}
                  data-kind={item.kind}
                  data-line-projection="point"
                  data-selected={selected}
                  cx={screen.x}
                  cy={screen.y}
                  r={4}
                  fill={color}
                />
              );
            }

            const start = worldToScreen(clip.start, viewport);
            const end = worldToScreen(clip.end, viewport);
            const isDashedProfile = item.isProfile && item.kind === PROJECTION_KINDS.HORIZONTAL;

            return (
              <line
                key={item.key}
                data-testid="line-stroke"
                data-line-id={item.lineId}
                data-kind={item.kind}
                data-line-projection="line"
                data-selected={selected}
                x1={start.x}
                y1={start.y}
                x2={end.x}
                y2={end.y}
                strokeWidth={1.5}
                stroke={color}
                data-profile={item.isProfile ? 'true' : undefined}
                strokeDasharray={isDashedProfile ? '6 4' : undefined}
              />
            );
          })}
          {visualScene.segments.map((item) => {
            const start = worldToScreen(item.start, viewport);
            const end = worldToScreen(item.end, viewport);

            return (
              <line
                key={item.key}
                data-testid="segment-stroke"
                data-segment-id={item.segmentId}
                data-kind={item.kind}
                data-selected={selectedIds.includes(item.segmentId) ? 'true' : undefined}
                x1={start.x}
                y1={start.y}
                x2={end.x}
                y2={end.y}
                strokeWidth={2}
                strokeLinecap="round"
                stroke={planeColorToken(item.kind)}
              />
            );
          })}
          {creationPreview &&
            [PROJECTION_KINDS.HORIZONTAL, PROJECTION_KINDS.VERTICAL].map((kind) => {
              const from = worldToScreen(creationPreview.anchor[kind], viewport);
              const to = worldToScreen(creationPreview.hover[kind], viewport);
              return (
                <line
                  key={`creation-preview:${kind}`}
                  data-testid="creation-preview-stroke"
                  data-kind={kind}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                  stroke={planeColorToken(kind)}
                />
              );
            })}
        </g>

        <g data-layer="projections">
          {visualScene.projections.map((projection) => {
            const screen = worldToScreen(projection.position, viewport);
            const isHorizontal = projection.kind === PROJECTION_KINDS.HORIZONTAL;
            const selected = selectedIds.includes(projection.pointId) ? 'true' : undefined;

            return isHorizontal ? (
              <circle
                key={projection.key}
                cx={screen.x}
                cy={screen.y}
                r={4}
                fill="var(--color-projection-horizontal)"
                data-point-id={projection.pointId}
                data-projection={PROJECTION_KINDS.HORIZONTAL}
                data-selected={selected}
              />
            ) : (
              <polygon
                key={projection.key}
                points={`${screen.x},${screen.y - 5} ${screen.x + 5},${screen.y} ${screen.x},${screen.y + 5} ${screen.x - 5},${screen.y}`}
                fill="var(--color-projection-vertical)"
                data-point-id={projection.pointId}
                data-projection={PROJECTION_KINDS.VERTICAL}
                data-selected={selected}
              />
            );
          })}
        </g>

        <g data-layer="traces">
          {visualScene.traces.map((trace) => {
            const screen = worldToScreen(trace.position, viewport);

            return trace.kind === PROJECTION_KINDS.HORIZONTAL ? (
              <circle
                key={trace.key}
                data-testid="trace-marker"
                data-trace={trace.kind}
                data-line-id={trace.lineId}
                cx={screen.x}
                cy={screen.y}
                r={3.5}
                fill="none"
                stroke="var(--color-projection-horizontal)"
                strokeWidth={1.5}
              />
            ) : (
              <rect
                key={trace.key}
                data-testid="trace-marker"
                data-trace={trace.kind}
                data-line-id={trace.lineId}
                x={screen.x - 3}
                y={screen.y - 3}
                width={6}
                height={6}
                fill="none"
                stroke="var(--color-projection-vertical)"
                strokeWidth={1.5}
              />
            );
          })}
        </g>

        <g data-layer="labels">
          {visualScene.projections.map((projection) => {
            const screen = worldToScreen(projection.position, viewport);
            const isHorizontal = projection.kind === PROJECTION_KINDS.HORIZONTAL;

            return (
              <text
                key={projection.key}
                x={screen.x + 8}
                y={isHorizontal ? screen.y + 16 : screen.y - 10}
                fill="var(--color-ink)"
                fontSize={12}
                data-point-id={projection.pointId}
                data-projection={projection.kind}
                data-label={projection.label}
                data-selected={selectedIds.includes(projection.pointId) ? 'true' : undefined}
              >
                {projection.label}
              </text>
            );
          })}
          {visibleLines.map(({ item, clip }) => {
            const position = getLineLabelAnchor(clip, item.kind, viewport);
            return (
              <text
                key={item.key}
                data-testid="line-label"
                data-line-label={item.label}
                data-line-id={item.lineId}
                data-kind={item.kind}
                x={position.x}
                y={position.y}
                fill={planeColorToken(item.kind)}
                fontSize={12}
              >
                {item.label}
              </text>
            );
          })}
          {visualScene.traces.map((trace) => {
            const screen = worldToScreen(trace.position, viewport);
            return (
              <text
                key={trace.key}
                data-testid="trace-label"
                data-trace-label={trace.label}
                data-trace={trace.kind}
                data-line-id={trace.lineId}
                x={screen.x + 8}
                y={screen.y - 8}
                fill={planeColorToken(trace.kind)}
                fontSize={11}
              >
                {trace.label}
              </text>
            );
          })}
        </g>

        <g data-layer="selection">
          {visibleLines
            .filter(({ item }) => selectedIds.includes(item.lineId))
            .map(({ item, clip }) => {
              if ('position' in clip) {
                const screen = worldToScreen(clip.position, viewport);
                return (
                  <circle
                    key={item.key}
                    data-testid="stroke-selection-halo"
                    data-line-id={item.lineId}
                    data-kind={item.kind}
                    cx={screen.x}
                    cy={screen.y}
                    r={8}
                    fill="none"
                    stroke="var(--color-selection)"
                    strokeWidth={1.5}
                  />
                );
              }

              const start = worldToScreen(clip.start, viewport);
              const end = worldToScreen(clip.end, viewport);
              return (
                <line
                  key={item.key}
                  data-testid="stroke-selection-halo"
                  data-line-id={item.lineId}
                  data-kind={item.kind}
                  x1={start.x}
                  y1={start.y}
                  x2={end.x}
                  y2={end.y}
                  stroke="var(--color-selection)"
                  strokeWidth={6}
                  strokeOpacity={0.35}
                  strokeLinecap="round"
                />
              );
            })}
          {visualScene.segments
            .filter((item) => selectedIds.includes(item.segmentId))
            .map((item) => {
              const start = worldToScreen(item.start, viewport);
              const end = worldToScreen(item.end, viewport);
              return (
                <line
                  key={item.key}
                  data-testid="stroke-selection-halo"
                  data-segment-id={item.segmentId}
                  data-kind={item.kind}
                  x1={start.x}
                  y1={start.y}
                  x2={end.x}
                  y2={end.y}
                  stroke="var(--color-selection)"
                  strokeWidth={6}
                  strokeOpacity={0.35}
                  strokeLinecap="round"
                />
              );
            })}
          {selectedProjections.map((projection) => {
            const screen = worldToScreen(projection.position, viewport);
            return (
              <circle
                key={projection.key}
                data-testid="selection-halo"
                data-point-id={projection.pointId}
                data-projection={projection.kind}
                cx={screen.x}
                cy={screen.y}
                r={8}
                fill="var(--color-selection-fill)"
                fillOpacity={0.45}
                stroke="var(--color-selection)"
                strokeWidth={1.5}
              />
            );
          })}
          {creationHover && (
            <>
              {[PROJECTION_KINDS.HORIZONTAL, PROJECTION_KINDS.VERTICAL].map((kind) => {
                const screen = worldToScreen(creationHover.paper[kind], viewport);
                return (
                  <circle
                    key={`creation-hover:${kind}`}
                    data-testid="creation-hover-highlight"
                    data-point={creationHover.pointId}
                    data-kind={kind}
                    cx={screen.x}
                    cy={screen.y}
                    r={11}
                    fill="none"
                    stroke="var(--color-selection)"
                    strokeWidth={1.5}
                  />
                );
              })}
            </>
          )}
        </g>

        <g data-layer="marquee">
          {marquee && (
            <rect
              data-testid="marquee"
              x={marquee.x}
              y={marquee.y}
              width={marquee.width}
              height={marquee.height}
              fill="var(--color-selection-fill)"
              fillOpacity={0.25}
              stroke="var(--color-selection)"
              strokeWidth={1}
              strokeDasharray="4 3"
            />
          )}
        </g>

        <g data-layer="stack-badges">
          {showStackBadges &&
            stackGroups.map((group) => (
              <g
                key={group.key}
                data-testid="stack-badge"
                data-stack-count={group.pointIds.length}
                data-point-id={group.pointIds[0]}
                data-projection={group.kind}
                className="cursor-pointer"
                onPointerDown={(event) => event.stopPropagation()}
                onPointerUp={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  setStackSelector({
                    pointIds: group.pointIds,
                    kind: group.kind,
                    anchor: group.screen,
                  });
                }}
              >
                <circle
                  cx={group.screen.x + 13}
                  cy={group.screen.y - 10}
                  r={8}
                  fill="var(--color-selection)"
                />
                <text
                  x={group.screen.x + 13}
                  y={group.screen.y - 10}
                  fill="var(--color-surface)"
                  fontSize={10}
                  textAnchor="middle"
                  dominantBaseline="central"
                >
                  {group.pointIds.length}
                </text>
              </g>
            ))}
        </g>
      </svg>

      {stackSelector && (
        <Popover.Root
          open
          onOpenChange={(open) => {
            if (!open) {
              setStackSelector(null);
            }
          }}
        >
          <Popover.Anchor
            style={{
              position: 'absolute',
              left: stackSelector.anchor.x,
              top: stackSelector.anchor.y,
              width: 1,
              height: 1,
            }}
          />
          <Popover.Portal>
            <Popover.Content
              data-testid="stack-selector"
              side="right"
              align="start"
              sideOffset={8}
              className="z-10 flex flex-col gap-1 rounded border border-border bg-surface p-2 shadow-md"
            >
              <Popover.Title className="text-xs text-ink-muted">Elegir punto</Popover.Title>
              {stackSelector.pointIds.map((pointId) => (
                <button
                  key={pointId}
                  type="button"
                  className="rounded px-2 py-1 text-left text-sm text-ink hover:bg-selection-fill"
                  onClick={() => {
                    useDocumentStore.getState().setSelection([pointId]);
                    setStackSelector(null);
                  }}
                >
                  {getProjectionLabel(scene.projections, pointId, stackSelector.kind)}
                </button>
              ))}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      )}
    </div>
  );
}

export default PaperCanvas;
