import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { EDITOR_TOOLS, useDocumentStore } from './documentStore';
import { useEditorStore } from './editorStore';
import { DRAG_THRESHOLD_PX, hitTestProjections } from './hitTesting';
import type { HitCandidate } from './hitTesting';
import { pointFromPaperClick } from './pointCreation';
import { getSceneBounds, PROJECTION_KINDS } from './paperScene';
import type { PaperScene } from './paperScene';
import type { EntityId } from '../../domain/document';
import {
  WHEEL_ZOOM_SENSITIVITY,
  ZOOM_STEP_FACTOR,
  getVisibleGridLines,
  worldToScreen,
} from './viewport';
import type { CanvasPoint, CanvasSize } from './viewport';

type PaperCanvasProps = {
  scene: PaperScene;
};

type ActivePointer = { x: number; y: number };
type PanState = { pointerId: number; lastX: number; lastY: number };
type PinchMetrics = { distance: number; midX: number; midY: number };
type PrimaryGesture = {
  pointerId: number;
  startX: number;
  startY: number;
  hitCandidates: HitCandidate[];
};
type StackResolution =
  { kind: 'select'; pointId: EntityId } | { kind: 'open-selector'; pointIds: EntityId[] };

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
  const [isPanning, setIsPanning] = useState(false);
  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [stackSelector, setStackSelector] = useState<EntityId[] | null>(null);
  const bounds = useMemo(() => getSceneBounds(scene), [scene]);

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
      setIsSpacePressed(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (isInteractiveTarget(event.target)) {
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
      if (event.key === '0' && bounds) {
        event.preventDefault();
        store.fitView(bounds);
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
  }, [bounds]);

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
          pinchRef.current = getPinchMetrics(activePointersRef.current);
          return;
        }
      }

      if (event.button !== 0) {
        return;
      }

      const canvasPoint = getCanvasPoint(element, event.clientX, event.clientY);
      const hitCandidates = hitTestProjections(
        canvasPoint,
        useEditorStore.getState().viewport,
        scene.projections,
      );
      capturePointer(element, event.pointerId);
      primaryRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        hitCandidates,
      };
    },
    [scene],
  );

  const handlePointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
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
    }
  }, []);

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

      if (event.type !== 'pointerup' || !element) {
        return;
      }
      const moved = Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY);
      if (moved > DRAG_THRESHOLD_PX) {
        return;
      }

      const editor = useDocumentStore.getState();
      if (editor.activeTool !== EDITOR_TOOLS.POINT) {
        return;
      }
      if (gesture.hitCandidates.length > 0) {
        const resolution = resolveStackedHit(gesture.hitCandidates, editor.selectedIds);
        if (resolution.kind === 'select') {
          editor.setSelection([resolution.pointId]);
        } else {
          setStackSelector(resolution.pointIds);
        }
        return;
      }

      const point = pointFromPaperClick(
        getCanvasPoint(element, event.clientX, event.clientY),
        useEditorStore.getState().viewport,
        scene.projections,
        { snapEnabled: editor.snapEnabled && !event.altKey },
      );
      editor.createPoint(point);
    },
    [scene],
  );

  const grid = getVisibleGridLines(viewport, canvasSize);
  const groundLineY = worldToScreen({ x: 0, y: 0 }, viewport).y;
  const referenceAxisX = worldToScreen({ x: 0, y: 0 }, viewport).x;
  const ready = canvasSize.width > 0 && canvasSize.height > 0 && hasInitialFit;
  const cursorClass = isPanning
    ? 'cursor-grabbing'
    : isSpacePressed
      ? 'cursor-grab'
      : 'cursor-default';

  return (
    <div
      ref={containerRef}
      data-testid="paper-canvas"
      data-ready={ready ? 'true' : undefined}
      data-stack-selector-open={stackSelector ? 'true' : undefined}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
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

        <g data-layer="projections">
          {scene.projections.map((projection) => {
            const screen = worldToScreen(projection.position, viewport);
            const isHorizontal = projection.kind === PROJECTION_KINDS.HORIZONTAL;

            return isHorizontal ? (
              <circle
                key={projection.key}
                cx={screen.x}
                cy={screen.y}
                r={4}
                fill="var(--color-projection-horizontal)"
                data-point-id={projection.pointId}
                data-projection={PROJECTION_KINDS.HORIZONTAL}
              />
            ) : (
              <polygon
                key={projection.key}
                points={`${screen.x},${screen.y - 5} ${screen.x + 5},${screen.y} ${screen.x},${screen.y + 5} ${screen.x - 5},${screen.y}`}
                fill="var(--color-projection-vertical)"
                data-point-id={projection.pointId}
                data-projection={PROJECTION_KINDS.VERTICAL}
              />
            );
          })}
        </g>

        <g data-layer="labels">
          {scene.projections.map((projection) => {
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
              >
                {projection.label}
              </text>
            );
          })}
        </g>
      </svg>
    </div>
  );
}

export default PaperCanvas;
