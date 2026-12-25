import type { EntityId } from '../../domain/document';
import type { PaperPoint } from '../../domain/point';
import type { ProjectionKind, SceneProjection } from './paperScene';
import { BASE_PIXELS_PER_UNIT, clampZoom } from './viewport';
import type { ViewportTransform } from './viewport';

export const SNAP_RADIUS_PX = 10;

export type SnapGuide =
  | { kind: 'projection'; position: PaperPoint }
  | { kind: 'x-alignment'; x: number }
  | { kind: 'ground-line'; y: 0 };

export type SnapResult = {
  position: PaperPoint;
  guides: SnapGuide[];
};

type SnapOptions = {
  enabled: boolean;
  excludePointIds?: readonly EntityId[];
};

function getPaperRadius(viewport: ViewportTransform): number {
  return SNAP_RADIUS_PX / (clampZoom(viewport.zoom) * BASE_PIXELS_PER_UNIT);
}

function findClosestProjection(
  cursor: PaperPoint,
  radius: number,
  projections: readonly SceneProjection[],
  kind: ProjectionKind,
  excluded: ReadonlySet<EntityId>,
): SceneProjection | null {
  let closest: SceneProjection | null = null;
  let bestDistance = Infinity;

  for (const projection of projections) {
    if (excluded.has(projection.pointId) || projection.kind !== kind) {
      continue;
    }
    const distance = Math.hypot(cursor.x - projection.position.x, cursor.y - projection.position.y);
    if (distance <= radius && distance < bestDistance) {
      closest = projection;
      bestDistance = distance;
    }
  }

  return closest;
}

function findClosestX(
  cursor: PaperPoint,
  radius: number,
  projections: readonly SceneProjection[],
  excluded: ReadonlySet<EntityId>,
): number | null {
  let closestX: number | null = null;
  let bestDistance = Infinity;

  for (const projection of projections) {
    if (excluded.has(projection.pointId)) {
      continue;
    }
    const distance = Math.abs(cursor.x - projection.position.x);
    if (distance <= radius && distance < bestDistance) {
      closestX = projection.position.x;
      bestDistance = distance;
    }
  }

  return closestX;
}

function snapToGrid(value: number, radius: number): number {
  const rounded = Math.round(value);
  return Math.abs(value - rounded) <= radius ? rounded : value;
}

export function snapPaperPoint(
  cursor: PaperPoint,
  viewport: ViewportTransform,
  projections: readonly SceneProjection[],
  kind: ProjectionKind,
  options: SnapOptions,
): SnapResult {
  if (!options.enabled) {
    return { position: cursor, guides: [] };
  }

  const radius = getPaperRadius(viewport);
  const excluded = new Set(options.excludePointIds ?? []);
  const matchingProjection = findClosestProjection(cursor, radius, projections, kind, excluded);
  if (matchingProjection) {
    const position = { ...matchingProjection.position };
    return { position, guides: [{ kind: 'projection', position }] };
  }

  const guides: SnapGuide[] = [];
  const alignedX = findClosestX(cursor, radius, projections, excluded);
  let x = cursor.x;
  let y = cursor.y;
  let xSnapped = false;
  let ySnapped = false;

  if (alignedX !== null) {
    x = alignedX;
    xSnapped = true;
    guides.push({ kind: 'x-alignment', x: alignedX });
  }

  if (Math.abs(cursor.y) <= radius) {
    y = 0;
    ySnapped = true;
    guides.push({ kind: 'ground-line', y: 0 });
  }

  if (!xSnapped) {
    x = snapToGrid(x, radius);
  }
  if (!ySnapped) {
    y = snapToGrid(y, radius);
  }

  return { position: { x, y }, guides };
}
