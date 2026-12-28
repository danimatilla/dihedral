import { describe, expect, it } from 'vitest';
import { DEFAULT_EPSILON } from '../../domain/point';
import {
  createSegment,
  getSegmentLength,
  getSegmentProjections,
  isPointOnSegment,
} from '../../domain/segment';

describe('createSegment', () => {
  it('creates a segment with new start/end copies', () => {
    const start = { x: 1, y: 2, z: 3 };
    const end = { x: 4, y: 6, z: 8 };

    const segment = createSegment(start, end);

    expect(segment).toEqual({
      start: { x: 1, y: 2, z: 3 },
      end: { x: 4, y: 6, z: 8 },
    });
    expect(segment).not.toBeNull();
    expect(segment?.start).not.toBe(start);
    expect(segment?.end).not.toBe(end);

    start.x = 10;
    end.y = 20;
    expect(segment).toEqual({
      start: { x: 1, y: 2, z: 3 },
      end: { x: 4, y: 6, z: 8 },
    });
  });

  it('allows coincident endpoints (zero-length segment)', () => {
    expect(createSegment({ x: 1, y: 2, z: 3 }, { x: 1, y: 2, z: 3 })).toEqual({
      start: { x: 1, y: 2, z: 3 },
      end: { x: 1, y: 2, z: 3 },
    });
  });

  it.each([
    { name: 'start.x', start: { x: Number.NaN, y: 0, z: 0 }, end: { x: 1, y: 0, z: 0 } },
    {
      name: 'start.y',
      start: { x: 0, y: Number.POSITIVE_INFINITY, z: 0 },
      end: { x: 1, y: 0, z: 0 },
    },
    {
      name: 'start.z',
      start: { x: 0, y: 0, z: Number.NEGATIVE_INFINITY },
      end: { x: 1, y: 0, z: 0 },
    },
    { name: 'end.x', start: { x: 0, y: 0, z: 0 }, end: { x: Number.NaN, y: 0, z: 0 } },
    {
      name: 'end.y',
      start: { x: 0, y: 0, z: 0 },
      end: { x: 1, y: Number.POSITIVE_INFINITY, z: 0 },
    },
    {
      name: 'end.z',
      start: { x: 0, y: 0, z: 0 },
      end: { x: 1, y: 0, z: Number.NEGATIVE_INFINITY },
    },
  ])('returns null when $name is not finite', ({ start, end }) => {
    expect(createSegment(start, end)).toBeNull();
  });
});

describe('getSegmentProjections', () => {
  it('projects a 3D segment to horizontal (x,y) and vertical (x,-z)', () => {
    const segment = createSegment({ x: 1, y: 2, z: 3 }, { x: 4, y: 6, z: 8 });
    expect(segment).not.toBeNull();
    if (!segment) return;

    expect(getSegmentProjections(segment)).toEqual({
      horizontal: {
        start: { x: 1, y: 2 },
        end: { x: 4, y: 6 },
      },
      vertical: {
        start: { x: 1, y: -3 },
        end: { x: 4, y: -8 },
      },
    });
  });

  it('preserves both endpoints when a projection collapses', () => {
    const verticalSegment = createSegment({ x: 4, y: 2, z: 1 }, { x: 4, y: 2, z: 9 });
    const pointSegment = createSegment({ x: 4, y: 1, z: 3 }, { x: 4, y: 8, z: 3 });
    expect(verticalSegment).not.toBeNull();
    expect(pointSegment).not.toBeNull();
    if (!verticalSegment || !pointSegment) return;

    expect(getSegmentProjections(verticalSegment).horizontal).toEqual({
      start: { x: 4, y: 2 },
      end: { x: 4, y: 2 },
    });
    expect(getSegmentProjections(pointSegment).vertical).toEqual({
      start: { x: 4, y: -3 },
      end: { x: 4, y: -3 },
    });
  });

  it('preserves both endpoints for a zero-length segment', () => {
    const segment = createSegment({ x: 2, y: -1, z: 5 }, { x: 2, y: -1, z: 5 });
    expect(segment).not.toBeNull();
    if (!segment) return;

    expect(getSegmentProjections(segment)).toEqual({
      horizontal: { start: { x: 2, y: -1 }, end: { x: 2, y: -1 } },
      vertical: { start: { x: 2, y: -5 }, end: { x: 2, y: -5 } },
    });
  });
});

describe('getSegmentLength', () => {
  it('returns 3D euclidean length', () => {
    const segment = createSegment({ x: 1, y: 2, z: 3 }, { x: 4, y: 6, z: 3 });
    expect(segment).not.toBeNull();
    if (!segment) return;

    expect(getSegmentLength(segment)).toBe(5);
  });

  it('returns 0 for a degenerate segment', () => {
    const segment = createSegment({ x: 1, y: 2, z: 3 }, { x: 1, y: 2, z: 3 });
    expect(segment).not.toBeNull();
    if (!segment) return;

    expect(getSegmentLength(segment)).toBe(0);
  });
});
describe('isPointOnSegment', () => {
  it('includes endpoints and interior points', () => {
    const segment = createSegment({ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 });
    expect(segment).not.toBeNull();
    if (!segment) return;

    expect(isPointOnSegment({ x: 0, y: 0, z: 0 }, segment)).toBe(true);
    expect(isPointOnSegment({ x: 10, y: 0, z: 0 }, segment)).toBe(true);
    expect(isPointOnSegment({ x: 4, y: 0, z: 0 }, segment)).toBe(true);
  });

  it('rejects collinear points beyond each endpoint', () => {
    const segment = createSegment({ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 });
    expect(segment).not.toBeNull();
    if (!segment) return;

    expect(isPointOnSegment({ x: -1, y: 0, z: 0 }, segment)).toBe(false);
    expect(isPointOnSegment({ x: 11, y: 0, z: 0 }, segment)).toBe(false);
  });

  it('rejects points off the line even if projection interval overlaps', () => {
    const segment = createSegment({ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 });
    expect(segment).not.toBeNull();
    if (!segment) return;

    expect(isPointOnSegment({ x: 5, y: 1, z: 0 }, segment)).toBe(false);
  });

  it('accepts endpoint tolerance and rejects just outside epsilon', () => {
    const segment = createSegment({ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 });
    expect(segment).not.toBeNull();
    if (!segment) return;

    expect(isPointOnSegment({ x: -DEFAULT_EPSILON, y: 0, z: 0 }, segment)).toBe(true);
    expect(isPointOnSegment({ x: -DEFAULT_EPSILON * 2, y: 0, z: 0 }, segment)).toBe(false);
    expect(isPointOnSegment({ x: 10 + DEFAULT_EPSILON, y: 0, z: 0 }, segment)).toBe(true);
  });

  it('treats a zero-length segment as a point with epsilon radius', () => {
    const segment = createSegment({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
    expect(segment).not.toBeNull();
    if (!segment) return;

    expect(isPointOnSegment({ x: 0, y: 0, z: 0 }, segment)).toBe(true);
    expect(isPointOnSegment({ x: DEFAULT_EPSILON, y: 0, z: 0 }, segment)).toBe(true);
    expect(isPointOnSegment({ x: DEFAULT_EPSILON * 2, y: 0, z: 0 }, segment)).toBe(false);
  });

  it('uses a custom epsilon', () => {
    const segment = createSegment({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
    const degenerate = createSegment({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 });
    expect(segment).not.toBeNull();
    expect(degenerate).not.toBeNull();
    if (!segment || !degenerate) return;

    expect(isPointOnSegment({ x: 1.05, y: 0, z: 0 }, segment, 0.01)).toBe(false);
    expect(isPointOnSegment({ x: 1.05, y: 0, z: 0 }, segment, 0.1)).toBe(true);
    expect(isPointOnSegment({ x: 0.05, y: 0, z: 0 }, degenerate, 0.01)).toBe(false);
    expect(isPointOnSegment({ x: 0.05, y: 0, z: 0 }, degenerate, 0.1)).toBe(true);
  });
});
