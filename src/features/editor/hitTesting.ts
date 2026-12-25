import type { EntityId } from '../../domain/document';
import type { PaperPoint } from '../../domain/point';
import type { ProjectionKind, SceneProjection } from './paperScene';
import type { PaperScene } from './paperScene';
import { screenToWorld, worldToScreen } from './viewport';
import type { CanvasPoint, ViewportTransform } from './viewport';

export const HIT_TEST_RADIUS_PX = 10;
export const DRAG_THRESHOLD_PX = 3;
export const MARQUEE_MIN_SIZE_PX = 4;

export type HitCandidate = {
  pointId: EntityId;
  kind: ProjectionKind;
  distancePx: number;
};

type RankedCandidate = HitCandidate & { order: number };

export function hitTestProjections(
  point: CanvasPoint,
  viewport: ViewportTransform,
  projections: readonly SceneProjection[],
): HitCandidate[] {
  const candidates: RankedCandidate[] = [];

  projections.forEach((projection, order) => {
    const screen = worldToScreen(projection.position, viewport);
    const distancePx = Math.hypot(point.x - screen.x, point.y - screen.y);
    if (distancePx <= HIT_TEST_RADIUS_PX) {
      candidates.push({
        pointId: projection.pointId,
        kind: projection.kind,
        distancePx,
        order,
      });
    }
  });

  candidates.sort(
    (first, second) => first.distancePx - second.distancePx || first.order - second.order,
  );
  return candidates.map(({ pointId, kind, distancePx }) => ({ pointId, kind, distancePx }));
}

function isInside(
  point: PaperPoint,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
): boolean {
  return point.x >= minX && point.x <= maxX && point.y >= minY && point.y <= maxY;
}

export function getMarqueeSelection(
  start: CanvasPoint,
  end: CanvasPoint,
  viewport: ViewportTransform,
  scene: PaperScene,
): EntityId[] {
  if (
    Math.abs(end.x - start.x) < MARQUEE_MIN_SIZE_PX ||
    Math.abs(end.y - start.y) < MARQUEE_MIN_SIZE_PX
  ) {
    return [];
  }

  const first = screenToWorld(start, viewport);
  const last = screenToWorld(end, viewport);
  const minX = Math.min(first.x, last.x);
  const maxX = Math.max(first.x, last.x);
  const minY = Math.min(first.y, last.y);
  const maxY = Math.max(first.y, last.y);

  const selected = new Set<EntityId>();
  const order = new Map<EntityId, number>();
  scene.projections.forEach((projection, index) => {
    if (!order.has(projection.pointId)) {
      order.set(projection.pointId, index);
    }
    if (isInside(projection.position, minX, maxX, minY, maxY)) {
      selected.add(projection.pointId);
    }
  });

  return [...selected].sort(
    (firstId, secondId) => (order.get(firstId) as number) - (order.get(secondId) as number),
  );
}
