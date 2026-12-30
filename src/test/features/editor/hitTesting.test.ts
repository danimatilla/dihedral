import { describe, expect, it } from 'vitest';
import { createEmptyDocument } from '../../../domain/document';
import { buildPaperScene, PROJECTION_KINDS } from '../../../features/editor/paperScene';
import type { SceneProjection } from '../../../features/editor/paperScene';
import {
  getMarqueeSelection,
  HIT_TEST_RADIUS_PX,
  hitTestProjections,
  MARQUEE_MIN_SIZE_PX,
} from '../../../features/editor/hitTesting';
import type { ViewportTransform } from '../../../features/editor/viewport';
import { worldToScreen } from '../../../features/editor/viewport';

const VIEWPORT: ViewportTransform = { zoom: 1, panX: 0, panY: 0 };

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

describe('hitTestProjections', () => {
  it('uses a 10 px screen radius converted through the viewport zoom', () => {
    const projections = [projection('a', 'horizontal', 2, 3)];
    const screen = worldToScreen({ x: 2, y: 3 }, VIEWPORT);

    expect(
      hitTestProjections({ x: screen.x + HIT_TEST_RADIUS_PX, y: screen.y }, VIEWPORT, projections),
    ).toEqual([{ pointId: 'a', kind: 'horizontal', distancePx: HIT_TEST_RADIUS_PX }]);

    expect(
      hitTestProjections(
        { x: screen.x + HIT_TEST_RADIUS_PX + 0.01, y: screen.y },
        VIEWPORT,
        projections,
      ),
    ).toEqual([]);

    const zoomed: ViewportTransform = { zoom: 2, panX: 0, panY: 0 };
    const zoomedScreen = worldToScreen({ x: 2, y: 3 }, zoomed);
    const worldOffsetScreen = worldToScreen({ x: 2.2, y: 3 }, VIEWPORT);

    expect(hitTestProjections(worldOffsetScreen, VIEWPORT, projections)).toEqual([
      { pointId: 'a', kind: 'horizontal', distancePx: 8 },
    ]);

    expect(
      hitTestProjections({ x: zoomedScreen.x + 8, y: zoomedScreen.y }, zoomed, projections),
    ).toEqual([{ pointId: 'a', kind: 'horizontal', distancePx: 8 }]);

    expect(
      hitTestProjections({ x: zoomedScreen.x + 16, y: zoomedScreen.y }, zoomed, projections),
    ).toEqual([]);
  });

  it('orders candidates by distance and then by projection order', () => {
    const projections = [
      projection('a', 'horizontal', 0, 0),
      projection('b', 'horizontal', 0.1, 0),
      projection('c', 'horizontal', -0.1, 0),
    ];

    expect(hitTestProjections({ x: 0, y: 0 }, VIEWPORT, projections)).toEqual([
      { pointId: 'a', kind: 'horizontal', distancePx: 0 },
      { pointId: 'b', kind: 'horizontal', distancePx: 4 },
      { pointId: 'c', kind: 'horizontal', distancePx: 4 },
    ]);
  });

  it('returns all stacked candidates at the same screen position', () => {
    const projections = [
      projection('a', 'horizontal', 1, 2),
      projection('b', 'horizontal', 1, 2),
      projection('c', 'vertical', 1, -2),
    ];

    expect(hitTestProjections({ x: 40, y: 80 }, VIEWPORT, projections)).toEqual([
      { pointId: 'a', kind: 'horizontal', distancePx: 0 },
      { pointId: 'b', kind: 'horizontal', distancePx: 0 },
    ]);
  });
});

describe('getMarqueeSelection', () => {
  const scene = buildPaperScene({
    ...createEmptyDocument(),
    points: [
      { id: 'a', x: 1, y: 2, z: 3 },
      { id: 'b', x: 4, y: 5, z: -1 },
      { id: 'c', x: -3, y: -1, z: 0 },
    ],
    dependencies: [],
  });

  it('returns no selection for a rectangle smaller than the minimum size', () => {
    expect(
      getMarqueeSelection({ x: 0, y: 0 }, { x: MARQUEE_MIN_SIZE_PX - 1, y: 50 }, VIEWPORT, scene),
    ).toEqual([]);
    expect(
      getMarqueeSelection({ x: 0, y: 0 }, { x: 50, y: MARQUEE_MIN_SIZE_PX - 1 }, VIEWPORT, scene),
    ).toEqual([]);
  });

  it('selects points with any projection inside the normalized rectangle in document order', () => {
    const first = worldToScreen({ x: 0.5, y: -3 }, VIEWPORT);
    const last = worldToScreen({ x: 1.5, y: 4 }, VIEWPORT);

    expect(getMarqueeSelection(last, first, VIEWPORT, scene)).toEqual(['a']);
  });

  it('includes projections on the rectangle borders and handles reverse drags', () => {
    const first = worldToScreen({ x: 1, y: -3 }, VIEWPORT);
    const last = worldToScreen({ x: 4, y: 5 }, VIEWPORT);

    expect(getMarqueeSelection(first, last, VIEWPORT, scene)).toEqual(['a', 'b']);
    expect(getMarqueeSelection(last, first, VIEWPORT, scene)).toEqual(['a', 'b']);
  });

  it('selects a point when only its vertical projection is inside the marquee', () => {
    const first = worldToScreen({ x: 3, y: 0.5 }, VIEWPORT);
    const last = worldToScreen({ x: 5, y: 2 }, VIEWPORT);

    expect(getMarqueeSelection(first, last, VIEWPORT, scene)).toEqual(['b']);
  });

  it('returns an empty selection when no projection is inside', () => {
    expect(getMarqueeSelection({ x: 500, y: 500 }, { x: 600, y: 600 }, VIEWPORT, scene)).toEqual(
      [],
    );
  });
});
