import { useEffect, useMemo, useRef } from 'react';
import { useEditorStore } from './editorStore';
import { PROJECTION_KINDS } from './paperScene';
import type { PaperScene } from './paperScene';
import { getVisibleGridLines, worldToScreen } from './viewport';
import type { CanvasSize } from './viewport';

type PaperCanvasProps = {
  scene: PaperScene;
};

function getElementSize(element: HTMLElement): CanvasSize {
  const rect = element.getBoundingClientRect();
  return { width: rect.width, height: rect.height };
}

export function PaperCanvas({ scene }: PaperCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewport = useEditorStore((state) => state.viewport);
  const canvasSize = useEditorStore((state) => state.canvasSize);
  const hasInitialFit = useEditorStore((state) => state.hasInitialFit);
  const bounds = useMemo(() => {
    if (scene.projections.length === 0) {
      return null;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const projection of scene.projections) {
      const { x, y } = projection.position;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return { minX, maxX, minY, maxY };
  }, [scene]);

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

  const grid = getVisibleGridLines(viewport, canvasSize);
  const groundLineY = worldToScreen({ x: 0, y: 0 }, viewport).y;
  const referenceAxisX = worldToScreen({ x: 0, y: 0 }, viewport).x;
  const ready = canvasSize.width > 0 && canvasSize.height > 0 && hasInitialFit;

  return (
    <div
      ref={containerRef}
      data-testid="paper-canvas"
      data-ready={ready ? 'true' : undefined}
      className="relative h-full w-full touch-none overflow-hidden bg-paper-bg select-none"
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
