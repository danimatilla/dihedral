import type { Point3 } from '../../domain/point';
import { PROJECTION_KINDS } from './paperScene';
import type { ProjectionKind, SceneProjection } from './paperScene';
import { SNAP_RADIUS_PX, snapPaperPoint } from './snapping';
import { BASE_PIXELS_PER_UNIT, clampZoom, screenToWorld } from './viewport';
import type { CanvasPoint, ViewportTransform } from './viewport';

export function pointFromPaperClick(
  canvasPoint: CanvasPoint,
  viewport: ViewportTransform,
  projections: readonly SceneProjection[],
  options: { snapEnabled: boolean },
): Point3 {
  const raw = screenToWorld(canvasPoint, viewport);
  const paperRadius = SNAP_RADIUS_PX / (clampZoom(viewport.zoom) * BASE_PIXELS_PER_UNIT);
  const onGroundLine = options.snapEnabled && Math.abs(raw.y) <= paperRadius;
  const kind: ProjectionKind =
    onGroundLine || raw.y <= 0 ? PROJECTION_KINDS.VERTICAL : PROJECTION_KINDS.HORIZONTAL;

  const { position } = snapPaperPoint(raw, viewport, projections, kind, {
    enabled: options.snapEnabled,
    excludePointIds: [],
  });

  if (onGroundLine || position.y === 0) {
    return { x: position.x, y: 0, z: 0 };
  }

  return kind === PROJECTION_KINDS.VERTICAL
    ? { x: position.x, y: 0, z: -position.y }
    : { x: position.x, y: position.y, z: 0 };
}
