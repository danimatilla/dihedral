import { describe, expect, it } from 'vitest';
import { PROJECTION_KINDS } from '../../../features/editor/paperScene';
import type { SceneProjection } from '../../../features/editor/paperScene';
import { pointFromPaperClick } from '../../../features/editor/pointCreation';
import { SNAP_RADIUS_PX } from '../../../features/editor/snapping';
import type { ViewportTransform } from '../../../features/editor/viewport';
import { worldToScreen } from '../../../features/editor/viewport';

const VIEWPORT: ViewportTransform = { zoom: 1, panX: 400, panY: 300 };
const RADIUS = SNAP_RADIUS_PX / 40;

function projection(
  pointId: string,
  kind: 'horizontal' | 'vertical',
  x: number,
  y: number,
): SceneProjection {
  return {
    key: `${pointId}:${kind}`,
    pointId,
    kind: kind === 'horizontal' ? PROJECTION_KINDS.HORIZONTAL : PROJECTION_KINDS.VERTICAL,
    position: { x, y },
    label: kind === 'horizontal' ? 'a' : "a'",
  };
}

function paperClick(x: number, y: number) {
  return worldToScreen({ x, y }, VIEWPORT);
}

describe('pointFromPaperClick', () => {
  it('creates a vertical-plane point when clicking above the ground line', () => {
    expect(pointFromPaperClick(paperClick(3, -2), VIEWPORT, [], { snapEnabled: false })).toEqual({
      x: 3,
      y: 0,
      z: 2,
    });
  });

  it('creates a horizontal-plane point when clicking below the ground line', () => {
    expect(pointFromPaperClick(paperClick(-4, 1.5), VIEWPORT, [], { snapEnabled: false })).toEqual({
      x: -4,
      y: 1.5,
      z: 0,
    });
  });

  it('creates a point on the ground line with snap on or off', () => {
    expect(pointFromPaperClick(paperClick(2, 0), VIEWPORT, [], { snapEnabled: false })).toEqual({
      x: 2,
      y: 0,
      z: 0,
    });

    expect(pointFromPaperClick(paperClick(2, 0.1), VIEWPORT, [], { snapEnabled: true })).toEqual({
      x: 2,
      y: 0,
      z: 0,
    });
  });

  it('applies the ground-line radius boundary only when snapping is enabled', () => {
    expect(pointFromPaperClick(paperClick(2, RADIUS), VIEWPORT, [], { snapEnabled: true })).toEqual(
      {
        x: 2,
        y: 0,
        z: 0,
      },
    );

    const result = pointFromPaperClick(paperClick(2, RADIUS + 0.01), VIEWPORT, [], {
      snapEnabled: true,
    });
    expect(result.x).toBe(2);
    expect(result.y).toBeCloseTo(RADIUS + 0.01);
    expect(result.z).toBe(0);
  });

  it('snaps to a projection of the chosen kind and to x-alignment plus grid', () => {
    const projections = [projection('a', 'horizontal', 2, 3), projection('b', 'vertical', -2, -3)];

    expect(
      pointFromPaperClick(paperClick(2.05, 3.05), VIEWPORT, projections, { snapEnabled: true }),
    ).toEqual({ x: 2, y: 3, z: 0 });

    expect(
      pointFromPaperClick(paperClick(4.1, -3.05), VIEWPORT, projections, { snapEnabled: true }),
    ).toEqual({ x: 4, y: 0, z: 3 });
  });

  it('snaps x to an existing projection while rounding y on the grid', () => {
    const projections = [projection('a', 'vertical', 2, -3)];

    expect(
      pointFromPaperClick(paperClick(2.1, 4.1), VIEWPORT, projections, { snapEnabled: true }),
    ).toEqual({ x: 2, y: 4, z: 0 });
  });

  it('does not snap when snapping is suppressed', () => {
    const projections = [projection('a', 'horizontal', 2, 3)];

    expect(
      pointFromPaperClick(paperClick(2.05, 3.05), VIEWPORT, projections, { snapEnabled: false }),
    ).toEqual({ x: 2.05, y: 3.05, z: 0 });
  });
});
