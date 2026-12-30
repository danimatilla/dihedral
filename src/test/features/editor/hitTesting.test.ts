import { describe, expect, it } from 'vitest';
import { createEmptyDocument } from '../../../domain/document';
import type { LineProjection } from '../../../domain/line';
import type { PaperPoint } from '../../../domain/point';
import { buildPaperScene, PROJECTION_KINDS } from '../../../features/editor/paperScene';
import type {
  PaperScene,
  SceneLine,
  SceneProjection,
  SceneSegment,
} from '../../../features/editor/paperScene';
import {
  getMarqueeSelection,
  HIT_TEST_RADIUS_PX,
  hitTestProjections,
  hitTestStrokes,
  MARQUEE_MIN_SIZE_PX,
} from '../../../features/editor/hitTesting';
import type { ViewportTransform } from '../../../features/editor/viewport';
import { worldToScreen } from '../../../features/editor/viewport';

const VIEWPORT: ViewportTransform = { zoom: 1, panX: 0, panY: 0 };
const LARGE_PAPER_RECT = { minX: -100, maxX: 100, minY: -100, maxY: 100 };

function lineItem(
  lineId: string,
  kind: 'horizontal' | 'vertical',
  geometry: LineProjection,
): SceneLine {
  const baseLabel = 'r';
  return {
    key: `${lineId}:${kind}`,
    lineId,
    kind,
    label: kind === 'horizontal' ? baseLabel : `${baseLabel}′`,
    baseLabel,
    geometry,
    isProfile: false,
    pointIds: [`${lineId}-a`, `${lineId}-b`],
  };
}

function segmentItem(
  segmentId: string,
  kind: 'horizontal' | 'vertical',
  start: PaperPoint,
  end: PaperPoint,
): SceneSegment {
  return {
    key: `${segmentId}:${kind}`,
    segmentId,
    kind,
    start,
    end,
  };
}

function sceneWith(parts: Partial<PaperScene>): PaperScene {
  return {
    projections: [],
    lines: [],
    segments: [],
    traces: [],
    ...parts,
  };
}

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

  it('returns only point IDs even when lines and segments are inside the marquee', () => {
    const sceneWithStrokes = buildPaperScene({
      ...createEmptyDocument(),
      points: [
        { id: 'a', x: 1, y: 2, z: 3 },
        { id: 'b', x: 4, y: 5, z: -1 },
      ],
      lines: [{ id: 'line-1', pointIds: ['a', 'b'] }],
      segments: [{ id: 'seg-1', pointIds: ['a', 'b'] }],
      dependencies: [],
    });

    expect(sceneWithStrokes.lines).toHaveLength(2);
    expect(sceneWithStrokes.segments).toHaveLength(2);

    const start = worldToScreen({ x: -10, y: -10 }, VIEWPORT);
    const end = worldToScreen({ x: 10, y: 10 }, VIEWPORT);
    expect(getMarqueeSelection(start, end, VIEWPORT, sceneWithStrokes)).toEqual(['a', 'b']);
  });
});

describe('hitTestStrokes', () => {
  it('hits exactly at HIT_TEST_RADIUS_PX and misses at 10.01 px for lines and segments', () => {
    const scene = sceneWith({
      lines: [
        lineItem('l-1', 'horizontal', {
          kind: 'line',
          through: { x: 0, y: 0 },
          direction: { x: 1, y: 0 },
        }),
      ],
      segments: [segmentItem('s-1', 'horizontal', { x: -10, y: 5 }, { x: 10, y: 5 })],
    });

    expect(hitTestStrokes({ x: 100, y: 10 }, VIEWPORT, scene, LARGE_PAPER_RECT)).toEqual([
      { entityId: 'l-1', entityType: 'line', kind: 'horizontal', distancePx: 10 },
    ]);
    expect(hitTestStrokes({ x: 100, y: 10.01 }, VIEWPORT, scene, LARGE_PAPER_RECT)).toEqual([]);

    expect(hitTestStrokes({ x: 100, y: 210 }, VIEWPORT, scene, LARGE_PAPER_RECT)).toEqual([
      { entityId: 's-1', entityType: 'segment', kind: 'horizontal', distancePx: 10 },
    ]);
    expect(hitTestStrokes({ x: 100, y: 210.01 }, VIEWPORT, scene, LARGE_PAPER_RECT)).toEqual([]);
  });

  it('measures distance in screen pixels regardless of viewport zoom', () => {
    const zoomed: ViewportTransform = { zoom: 2, panX: 50, panY: 30 };
    const scene = sceneWith({
      segments: [segmentItem('s-1', 'horizontal', { x: 0, y: 5 }, { x: 1, y: 5 })],
    });
    const segmentScreenY = worldToScreen({ x: 0, y: 5 }, zoomed).y;

    expect(
      hitTestStrokes({ x: 100, y: segmentScreenY + 10 }, zoomed, scene, LARGE_PAPER_RECT),
    ).toEqual([{ entityId: 's-1', entityType: 'segment', kind: 'horizontal', distancePx: 10 }]);
    expect(
      hitTestStrokes({ x: 100, y: segmentScreenY + 10.01 }, zoomed, scene, LARGE_PAPER_RECT),
    ).toEqual([]);
  });

  it('clips infinite lines to visiblePaperRect so mathematical extension outside does not hit', () => {
    const scene = sceneWith({
      lines: [
        lineItem('l-1', 'horizontal', {
          kind: 'line',
          through: { x: 0, y: 0 },
          direction: { x: 1, y: 0 },
        }),
        lineItem('l-outside', 'horizontal', {
          kind: 'line',
          through: { x: 0, y: 3 },
          direction: { x: 1, y: 0 },
        }),
      ],
    });
    const visiblePaperRect = { minX: -1, maxX: 1, minY: -1, maxY: 1 };

    expect(hitTestStrokes({ x: 200, y: 0 }, VIEWPORT, scene, visiblePaperRect)).toEqual([]);
    expect(hitTestStrokes({ x: 48, y: 0 }, VIEWPORT, scene, visiblePaperRect)).toEqual([
      { entityId: 'l-1', entityType: 'line', kind: 'horizontal', distancePx: 8 },
    ]);
    expect(hitTestStrokes({ x: 20, y: 6 }, VIEWPORT, scene, visiblePaperRect)).toEqual([
      { entityId: 'l-1', entityType: 'line', kind: 'horizontal', distancePx: 6 },
    ]);
    expect(
      hitTestStrokes(worldToScreen({ x: 0, y: 3 }, VIEWPORT), VIEWPORT, scene, visiblePaperRect),
    ).toEqual([]);
  });

  it('measures distance to the closest segment endpoint instead of the extended line', () => {
    const scene = sceneWith({
      segments: [segmentItem('s-1', 'horizontal', { x: 0, y: 0 }, { x: 1, y: 0 })],
    });

    expect(hitTestStrokes({ x: 43, y: 4 }, VIEWPORT, scene, LARGE_PAPER_RECT)).toEqual([
      { entityId: 's-1', entityType: 'segment', kind: 'horizontal', distancePx: 5 },
    ]);
    expect(hitTestStrokes({ x: 46, y: 8 }, VIEWPORT, scene, LARGE_PAPER_RECT)).toEqual([
      { entityId: 's-1', entityType: 'segment', kind: 'horizontal', distancePx: 10 },
    ]);
    expect(hitTestStrokes({ x: 46, y: 8.5 }, VIEWPORT, scene, LARGE_PAPER_RECT)).toEqual([]);
    expect(hitTestStrokes({ x: -6, y: 8 }, VIEWPORT, scene, LARGE_PAPER_RECT)).toEqual([
      { entityId: 's-1', entityType: 'segment', kind: 'horizontal', distancePx: 10 },
    ]);
  });

  it('treats collapsed line projections and zero-length segments as points', () => {
    const lineScene = sceneWith({
      lines: [
        lineItem('l-point', 'vertical', {
          kind: 'point',
          position: { x: 3, y: -4 },
        }),
      ],
    });
    const center = worldToScreen({ x: 3, y: -4 }, VIEWPORT);

    expect(
      hitTestStrokes({ x: center.x + 6, y: center.y + 8 }, VIEWPORT, lineScene, LARGE_PAPER_RECT),
    ).toEqual([{ entityId: 'l-point', entityType: 'line', kind: 'vertical', distancePx: 10 }]);
    expect(
      hitTestStrokes({ x: center.x + 10.01, y: center.y }, VIEWPORT, lineScene, LARGE_PAPER_RECT),
    ).toEqual([]);

    const segmentScene = sceneWith({
      segments: [segmentItem('s-zero', 'horizontal', { x: -2, y: 1 }, { x: -2, y: 1 })],
    });
    expect(
      hitTestStrokes(
        { x: -80, y: 40 + HIT_TEST_RADIUS_PX },
        VIEWPORT,
        segmentScene,
        LARGE_PAPER_RECT,
      ),
    ).toEqual([{ entityId: 's-zero', entityType: 'segment', kind: 'horizontal', distancePx: 10 }]);
    expect(
      hitTestStrokes(
        { x: -80, y: 40 + HIT_TEST_RADIUS_PX + 0.01 },
        VIEWPORT,
        segmentScene,
        LARGE_PAPER_RECT,
      ),
    ).toEqual([]);
  });

  it('orders by distance ascending, then lines before segments and scene array order', () => {
    const scene = sceneWith({
      lines: [
        lineItem('l-first', 'horizontal', {
          kind: 'line',
          through: { x: 0, y: 0.25 },
          direction: { x: 1, y: 0 },
        }),
        lineItem('l-second', 'horizontal', {
          kind: 'line',
          through: { x: 0, y: 0.25 },
          direction: { x: 1, y: 0 },
        }),
        lineItem('l-close', 'horizontal', {
          kind: 'line',
          through: { x: 0, y: 0.1 },
          direction: { x: 1, y: 0 },
        }),
      ],
      segments: [
        segmentItem('seg-a', 'horizontal', { x: -10, y: 0.25 }, { x: 10, y: 0.25 }),
        segmentItem('seg-b', 'horizontal', { x: -10, y: 0.05 }, { x: 10, y: 0.05 }),
        segmentItem('seg-c', 'horizontal', { x: -10, y: 0.25 }, { x: 10, y: 0.25 }),
      ],
    });

    expect(hitTestStrokes({ x: 100, y: 0 }, VIEWPORT, scene, LARGE_PAPER_RECT)).toEqual([
      { entityId: 'seg-b', entityType: 'segment', kind: 'horizontal', distancePx: 2 },
      { entityId: 'l-close', entityType: 'line', kind: 'horizontal', distancePx: 4 },
      { entityId: 'l-first', entityType: 'line', kind: 'horizontal', distancePx: 10 },
      { entityId: 'l-second', entityType: 'line', kind: 'horizontal', distancePx: 10 },
      { entityId: 'seg-a', entityType: 'segment', kind: 'horizontal', distancePx: 10 },
      { entityId: 'seg-c', entityType: 'segment', kind: 'horizontal', distancePx: 10 },
    ]);
  });

  it('reports entityType and kind for vertical and horizontal candidates', () => {
    const scene = sceneWith({
      lines: [
        lineItem('l-v', 'vertical', {
          kind: 'line',
          through: { x: 0, y: 0 },
          direction: { x: 0, y: 1 },
        }),
      ],
      segments: [
        segmentItem('s-v', 'vertical', { x: 1, y: -2 }, { x: 1, y: 2 }),
        segmentItem('s-h', 'horizontal', { x: -2, y: 2 }, { x: 2, y: 2 }),
      ],
    });

    const verticalHits = hitTestStrokes({ x: 5, y: 50 }, VIEWPORT, scene, LARGE_PAPER_RECT);
    expect(verticalHits).toEqual([
      { entityId: 'l-v', entityType: 'line', kind: 'vertical', distancePx: 5 },
    ]);

    const segmentVerticalHits = hitTestStrokes({ x: 35, y: 50 }, VIEWPORT, scene, LARGE_PAPER_RECT);
    expect(segmentVerticalHits).toEqual([
      { entityId: 's-v', entityType: 'segment', kind: 'vertical', distancePx: 5 },
    ]);

    const horizontalHits = hitTestStrokes({ x: 20, y: 75 }, VIEWPORT, scene, LARGE_PAPER_RECT);
    expect(horizontalHits).toEqual([
      { entityId: 's-h', entityType: 'segment', kind: 'horizontal', distancePx: 5 },
    ]);
  });

  it('returns both candidates of a profile line with same entityId and distinct kind', () => {
    const scene = buildPaperScene({
      ...createEmptyDocument(),
      points: [
        { id: 'a', x: 2, y: 1, z: 3 },
        { id: 'b', x: 2, y: 4, z: -1 },
      ],
      lines: [{ id: 'l-profile', pointIds: ['a', 'b'] }],
      dependencies: [],
    });

    expect(hitTestStrokes({ x: 85, y: 0 }, VIEWPORT, scene, LARGE_PAPER_RECT)).toEqual([
      { entityId: 'l-profile', entityType: 'line', kind: 'vertical', distancePx: 5 },
      { entityId: 'l-profile', entityType: 'line', kind: 'horizontal', distancePx: 5 },
    ]);
  });
});
