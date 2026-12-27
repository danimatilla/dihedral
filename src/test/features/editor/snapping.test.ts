import { describe, expect, it } from 'vitest';
import { PROJECTION_KINDS } from '../../../features/editor/paperScene';
import type { ProjectionKind, SceneProjection } from '../../../features/editor/paperScene';
import { SNAP_RADIUS_PX, snapPaperPoint } from '../../../features/editor/snapping';
import type { ViewportTransform } from '../../../features/editor/viewport';

const VIEWPORT: ViewportTransform = { zoom: 1, panX: 0, panY: 0 };
const RADIUS = SNAP_RADIUS_PX / 40;

function projection(pointId: string, kind: ProjectionKind, x: number, y: number): SceneProjection {
  return {
    key: `${pointId}:${kind}`,
    pointId,
    kind,
    position: { x, y },
    label: kind === PROJECTION_KINDS.HORIZONTAL ? 'a' : "a'",
  };
}

describe('snapPaperPoint', () => {
  it('returns the cursor untouched without guides when disabled', () => {
    const cursor = { x: 2, y: 3 };
    const projections = [projection('a', PROJECTION_KINDS.HORIZONTAL, 2, 3)];

    expect(
      snapPaperPoint(cursor, VIEWPORT, projections, PROJECTION_KINDS.HORIZONTAL, {
        enabled: false,
      }),
    ).toEqual({ position: cursor, guides: [] });
  });

  it('prioritizes the closest projection of the same kind and emits a projection guide', () => {
    const projections = [
      projection('a', PROJECTION_KINDS.VERTICAL, 2, -3),
      projection('b', PROJECTION_KINDS.HORIZONTAL, 2, 3),
      projection('c', PROJECTION_KINDS.HORIZONTAL, 2.2, 3.1),
    ];

    expect(
      snapPaperPoint({ x: 2.18, y: 3.08 }, VIEWPORT, projections, PROJECTION_KINDS.HORIZONTAL, {
        enabled: true,
      }),
    ).toEqual({
      position: { x: 2.2, y: 3.1 },
      guides: [{ kind: 'projection', position: { x: 2.2, y: 3.1 } }],
    });
  });

  it('lets the same-kind projection prevail over the ground line and grid', () => {
    const projections = [projection('a', PROJECTION_KINDS.HORIZONTAL, 2, 0.05)];

    expect(
      snapPaperPoint({ x: 2.05, y: 0.05 }, VIEWPORT, projections, PROJECTION_KINDS.HORIZONTAL, {
        enabled: true,
      }),
    ).toEqual({
      position: { x: 2, y: 0.05 },
      guides: [{ kind: 'projection', position: { x: 2, y: 0.05 } }],
    });
  });

  it('applies the exact radius boundary inclusive on euclidean distance', () => {
    const projections = [projection('a', PROJECTION_KINDS.HORIZONTAL, 2, 3)];

    expect(
      snapPaperPoint({ x: 2 + RADIUS, y: 3 }, VIEWPORT, projections, PROJECTION_KINDS.HORIZONTAL, {
        enabled: true,
      }),
    ).toEqual({
      position: { x: 2, y: 3 },
      guides: [{ kind: 'projection', position: { x: 2, y: 3 } }],
    });

    expect(
      snapPaperPoint(
        { x: 2 + RADIUS + 0.01, y: 3.4 },
        VIEWPORT,
        projections,
        PROJECTION_KINDS.HORIZONTAL,
        { enabled: true },
      ),
    ).toEqual({
      position: { x: 2.26, y: 3.4 },
      guides: [],
    });
  });

  it('resolves projection ties by the order of projections', () => {
    const projections = [
      projection('a', PROJECTION_KINDS.HORIZONTAL, 2, 3),
      projection('b', PROJECTION_KINDS.HORIZONTAL, 2.5, 3),
    ];

    expect(
      snapPaperPoint({ x: 2.25, y: 3 }, VIEWPORT, projections, PROJECTION_KINDS.HORIZONTAL, {
        enabled: true,
      }),
    ).toEqual({
      position: { x: 2, y: 3 },
      guides: [{ kind: 'projection', position: { x: 2, y: 3 } }],
    });
  });

  it('resolves x-alignment ties by the order of projections', () => {
    const projections = [
      projection('a', PROJECTION_KINDS.HORIZONTAL, 2, 3),
      projection('b', PROJECTION_KINDS.HORIZONTAL, 2.5, 5),
    ];

    expect(
      snapPaperPoint({ x: 2.25, y: 0.1 }, VIEWPORT, projections, PROJECTION_KINDS.VERTICAL, {
        enabled: true,
      }),
    ).toEqual({
      position: { x: 2, y: 0 },
      guides: [
        { kind: 'x-alignment', x: 2 },
        { kind: 'ground-line', y: 0 },
      ],
    });
  });

  it('excludes dragged points from all snap candidates', () => {
    const projections = [
      projection('a', PROJECTION_KINDS.HORIZONTAL, 2, 3),
      projection('b', PROJECTION_KINDS.VERTICAL, 5, -4),
    ];

    expect(
      snapPaperPoint({ x: 2.05, y: 3.05 }, VIEWPORT, projections, PROJECTION_KINDS.HORIZONTAL, {
        enabled: true,
        excludePointIds: ['a'],
      }),
    ).toEqual({
      position: { x: 2, y: 3 },
      guides: [],
    });
  });

  it('combines x-alignment with the ground line and integer grid on the free axis', () => {
    const projections = [projection('a', PROJECTION_KINDS.HORIZONTAL, 2, 5)];

    expect(
      snapPaperPoint({ x: 2.1, y: 0.1 }, VIEWPORT, projections, PROJECTION_KINDS.HORIZONTAL, {
        enabled: true,
      }),
    ).toEqual({
      position: { x: 2, y: 0 },
      guides: [
        { kind: 'x-alignment', x: 2 },
        { kind: 'ground-line', y: 0 },
      ],
    });

    expect(
      snapPaperPoint({ x: 2.1, y: 3.1 }, VIEWPORT, projections, PROJECTION_KINDS.HORIZONTAL, {
        enabled: true,
      }),
    ).toEqual({
      position: { x: 2, y: 3 },
      guides: [{ kind: 'x-alignment', x: 2 }],
    });
  });

  it('snaps to the ground line and rounds the free coordinate to the integer grid', () => {
    expect(
      snapPaperPoint({ x: 4.1, y: -0.2 }, VIEWPORT, [], PROJECTION_KINDS.VERTICAL, {
        enabled: true,
      }),
    ).toEqual({
      position: { x: 4, y: 0 },
      guides: [{ kind: 'ground-line', y: 0 }],
    });
  });

  it('rounds both free coordinates to the grid only within the radius and emits no guide', () => {
    expect(
      snapPaperPoint({ x: 3.1, y: -4.2 }, VIEWPORT, [], PROJECTION_KINDS.HORIZONTAL, {
        enabled: true,
      }),
    ).toEqual({ position: { x: 3, y: -4 }, guides: [] });

    expect(
      snapPaperPoint({ x: 3.3, y: -4.2 }, VIEWPORT, [], PROJECTION_KINDS.HORIZONTAL, {
        enabled: true,
      }),
    ).toEqual({ position: { x: 3.3, y: -4 }, guides: [] });
  });

  it('scales the snap radius with zoom', () => {
    const projections = [projection('a', PROJECTION_KINDS.HORIZONTAL, 2, 5)];
    const cursor = { x: 2.1, y: 3.1 };
    const zoomed: ViewportTransform = { zoom: 10, panX: 0, panY: 0 };

    expect(
      snapPaperPoint(cursor, zoomed, projections, PROJECTION_KINDS.HORIZONTAL, {
        enabled: true,
      }),
    ).toEqual({ position: { x: 2.1, y: 3.1 }, guides: [] });

    expect(
      snapPaperPoint(cursor, VIEWPORT, projections, PROJECTION_KINDS.HORIZONTAL, {
        enabled: true,
      }),
    ).toEqual({
      position: { x: 2, y: 3 },
      guides: [{ kind: 'x-alignment', x: 2 }],
    });
  });
});
