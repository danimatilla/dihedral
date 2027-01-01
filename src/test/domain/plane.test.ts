import { describe, expect, it } from 'vitest';
import { DEFAULT_EPSILON, type Point3 } from '../../domain/point';
import type { Line3 } from '../../domain/line';
import {
  PLANE_KINDS,
  PLANE_TRACE_KINDS,
  classifyPlane,
  createPlane,
  createPlaneFromPointAndLine,
  createPlaneFromThreePoints,
  createPlaneFromTraces,
  createPlaneFromTwoLines,
  getPlaneTraces,
  isLineOnPlane,
  isLineParallelToPlane,
  isPlaneParallelToPlane,
  isPointOnPlane,
  type Plane3,
  type PlaneTrace,
} from '../../domain/plane';

function crossMagnitude(a: Point3, b: Point3): number {
  return Math.hypot(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}

function dot(a: Point3, b: Point3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function unit(vector: Point3): Point3 {
  const length = Math.hypot(vector.x, vector.y, vector.z);
  return { x: vector.x / length, y: vector.y / length, z: vector.z / length };
}

function samePlaneEquation(first: Plane3, second: Plane3): boolean {
  const firstUnit = unit(first.normal);
  const secondUnit = unit(second.normal);
  if (crossMagnitude(firstUnit, secondUnit) > DEFAULT_EPSILON) {
    return false;
  }
  const sign = dot(firstUnit, secondUnit) >= 0 ? 1 : -1;
  return (
    Math.abs(dot(firstUnit, first.point) - sign * dot(secondUnit, second.point)) <= DEFAULT_EPSILON
  );
}

function makePlane(point: Point3, normal: Point3): Plane3 {
  const plane = createPlane(point, normal);
  if (!plane) throw new Error('Invalid test plane');
  return plane;
}

function expectPlaneMatches(actual: Plane3 | null, point: Point3, normal: Point3): void {
  expect(actual).not.toBeNull();
  const expected = createPlane(point, normal);
  expect(expected).not.toBeNull();
  if (!actual || !expected) return;

  expect(samePlaneEquation(actual, expected)).toBe(true);
}

function lineTrace(x: number, y: number, dx: number, dy: number): PlaneTrace {
  return { kind: 'line', through: { x, y }, direction: { x: dx, y: dy } };
}

function expectSameTrace(actual: PlaneTrace, expected: PlaneTrace): void {
  expect(actual.kind).toBe(expected.kind);
  if (actual.kind !== 'line' || expected.kind !== 'line') return;

  expect(actual.through.x).toBeCloseTo(expected.through.x, 10);
  expect(actual.through.y).toBeCloseTo(expected.through.y, 10);
  expect(
    actual.direction.x * expected.direction.y - actual.direction.y * expected.direction.x,
  ).toBeCloseTo(0, 10);
}

describe('createPlane', () => {
  it('creates a plane with the given point and non-normalized normal', () => {
    const point = { x: 1, y: 2, z: 3 };
    const normal = { x: 4, y: -5, z: 6 };

    expect(createPlane(point, normal)).toEqual({
      point: { x: 1, y: 2, z: 3 },
      normal: { x: 4, y: -5, z: 6 },
    });
  });

  it('returns new point and normal objects without sharing references with inputs', () => {
    const point = { x: 1, y: 2, z: 3 };
    const normal = { x: 4, y: 5, z: 6 };

    const plane = createPlane(point, normal);

    expect(plane).not.toBeNull();
    expect(plane?.point).not.toBe(point);
    expect(plane?.normal).not.toBe(normal);

    point.x = 100;
    normal.y = 200;

    expect(plane).toEqual({
      point: { x: 1, y: 2, z: 3 },
      normal: { x: 4, y: 5, z: 6 },
    });
  });

  it.each([
    { name: 'point.x', point: { x: Number.NaN, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 1 } },
    {
      name: 'point.y',
      point: { x: 0, y: Number.POSITIVE_INFINITY, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
    },
    {
      name: 'point.z',
      point: { x: 0, y: 0, z: Number.NEGATIVE_INFINITY },
      normal: { x: 0, y: 0, z: 1 },
    },
    { name: 'normal.x', point: { x: 0, y: 0, z: 0 }, normal: { x: Number.NaN, y: 0, z: 1 } },
    {
      name: 'normal.y',
      point: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: Number.POSITIVE_INFINITY, z: 1 },
    },
    {
      name: 'normal.z',
      point: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: Number.NEGATIVE_INFINITY },
    },
  ])('returns null when $name is not finite', ({ point, normal }) => {
    expect(createPlane(point, normal)).toBeNull();
  });

  it('returns null for a zero normal', () => {
    expect(createPlane({ x: 1, y: 2, z: 3 }, { x: 0, y: 0, z: 0 })).toBeNull();
  });

  it('returns null when normal magnitude is exactly epsilon', () => {
    expect(createPlane({ x: 0, y: 0, z: 0 }, { x: DEFAULT_EPSILON, y: 0, z: 0 })).toBeNull();
  });

  it('returns null when normal magnitude is below epsilon', () => {
    expect(createPlane({ x: 0, y: 0, z: 0 }, { x: 1e-12, y: 0, z: 0 })).toBeNull();
  });

  it('accepts a normal magnitude just above epsilon', () => {
    expect(createPlane({ x: 0, y: 0, z: 0 }, { x: DEFAULT_EPSILON * 2, y: 0, z: 0 })).toEqual({
      point: { x: 0, y: 0, z: 0 },
      normal: { x: DEFAULT_EPSILON * 2, y: 0, z: 0 },
    });
  });

  it('accepts negative and scaled normals without normalizing', () => {
    expect(createPlane({ x: 1, y: 2, z: 3 }, { x: -2, y: 0, z: 0 })).toEqual({
      point: { x: 1, y: 2, z: 3 },
      normal: { x: -2, y: 0, z: 0 },
    });
  });

  it('uses a custom epsilon', () => {
    const point = { x: 0, y: 0, z: 0 };
    const normal = { x: 0.01, y: 0, z: 0 };

    expect(createPlane(point, normal, 0.02)).toBeNull();
    expect(createPlane(point, normal, 0.001)).toEqual({ point, normal });
  });
});

describe('createPlaneFromThreePoints', () => {
  it('creates a plane from three non-aligned points with a unit-scale normal', () => {
    const plane = createPlaneFromThreePoints(
      { x: 0, y: 0, z: 0 },
      { x: 3, y: 0, z: 0 },
      { x: 0, y: 4, z: 0 },
    );

    expect(plane).toEqual({ point: { x: 0, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 1 } });
  });

  it('keeps the normal independent of triangle scale', () => {
    const small = createPlaneFromThreePoints(
      { x: 1, y: 2, z: 3 },
      { x: 1.001, y: 2, z: 3 },
      { x: 1, y: 2, z: 3.001 },
    );
    const large = createPlaneFromThreePoints(
      { x: 1, y: 2, z: 3 },
      { x: 1001, y: 2, z: 3 },
      { x: 1, y: 2, z: 1003 },
    );

    expect(small).not.toBeNull();
    expect(large).not.toBeNull();
    if (!small || !large) return;

    expect(Math.hypot(small.normal.x, small.normal.y, small.normal.z)).toBeCloseTo(1, 10);
    expect(Math.hypot(large.normal.x, large.normal.y, large.normal.z)).toBeCloseTo(1, 10);
    expect(crossMagnitude(small.normal, large.normal)).toBeLessThanOrEqual(DEFAULT_EPSILON);
    expect(dot(small.normal, large.normal)).toBeGreaterThan(0);
  });

  it('returns null for collinear points regardless of triangle scale', () => {
    expect(
      createPlaneFromThreePoints({ x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 1 }, { x: 2, y: 2, z: 2 }),
    ).toBeNull();
    expect(
      createPlaneFromThreePoints(
        { x: 0, y: 0, z: 0 },
        { x: 1e6, y: 1e6, z: 1e6 },
        { x: 2e6, y: 2e6, z: 2e6 },
      ),
    ).toBeNull();
  });

  it('returns null when points coincide', () => {
    expect(
      createPlaneFromThreePoints({ x: 1, y: 2, z: 3 }, { x: 1, y: 2, z: 3 }, { x: 4, y: 5, z: 6 }),
    ).toBeNull();
    expect(
      createPlaneFromThreePoints({ x: 1, y: 2, z: 3 }, { x: 4, y: 5, z: 6 }, { x: 1, y: 2, z: 3 }),
    ).toBeNull();
  });

  it('returns null for non-finite inputs', () => {
    expect(
      createPlaneFromThreePoints(
        { x: Number.NaN, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 },
        { x: 0, y: 1, z: 0 },
      ),
    ).toBeNull();
    expect(
      createPlaneFromThreePoints(
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 },
        { x: 0, y: Number.POSITIVE_INFINITY, z: 0 },
      ),
    ).toBeNull();
  });

  it('respects epsilon on near-collinear points', () => {
    expect(
      createPlaneFromThreePoints(
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 },
        { x: 2, y: 1e-10, z: 0 },
      ),
    ).toBeNull();
    expect(
      createPlaneFromThreePoints(
        { x: 0, y: 0, z: 0 },
        { x: 1, y: 0, z: 0 },
        { x: 2, y: 1e-8, z: 0 },
      ),
    ).not.toBeNull();
  });

  it('uses a custom epsilon', () => {
    const a = { x: 0, y: 0, z: 0 };
    const b = { x: 0.01, y: 0, z: 0 };
    const c = { x: 0, y: 0.01, z: 0 };

    expect(createPlaneFromThreePoints(a, b, c, 0.02)).toBeNull();
    expect(createPlaneFromThreePoints(a, b, c, 0.001)).toEqual({
      point: a,
      normal: { x: 0, y: 0, z: 1 },
    });
  });
});

describe('createPlaneFromPointAndLine', () => {
  const line: Line3 = { through: { x: 1, y: 0, z: 0 }, direction: { x: 2, y: 0, z: 0 } };

  it('creates a plane containing both the point and the line', () => {
    const plane = createPlaneFromPointAndLine({ x: 1, y: 3, z: 0 }, line);

    expect(plane).toEqual({ point: { x: 1, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 3 } });
  });

  it('is independent of direction scale', () => {
    const scaled: Line3 = { through: line.through, direction: { x: 2000, y: 0, z: 0 } };

    expect(createPlaneFromPointAndLine({ x: 1, y: 3, z: 0 }, scaled)).toEqual(
      createPlaneFromPointAndLine({ x: 1, y: 3, z: 0 }, line),
    );
  });

  it('returns null when the point lies on the line', () => {
    expect(createPlaneFromPointAndLine({ x: 5, y: 0, z: 0 }, line)).toBeNull();
    expect(createPlaneFromPointAndLine({ x: 5, y: 1e-10, z: 0 }, line)).toBeNull();
  });

  it('accepts a point just outside epsilon from the line', () => {
    expect(createPlaneFromPointAndLine({ x: 5, y: 2e-9, z: 0 }, line)).not.toBeNull();
  });

  it('rejects non-finite points and invalid lines', () => {
    expect(createPlaneFromPointAndLine({ x: Number.NaN, y: 1, z: 0 }, line)).toBeNull();
    expect(
      createPlaneFromPointAndLine(
        { x: 1, y: 3, z: 0 },
        {
          through: { x: 1, y: 0, z: 0 },
          direction: { x: 0, y: 0, z: 0 },
        },
      ),
    ).toBeNull();
    expect(
      createPlaneFromPointAndLine(
        { x: 1, y: 3, z: 0 },
        {
          through: { x: Number.POSITIVE_INFINITY, y: 0, z: 0 },
          direction: { x: 1, y: 0, z: 0 },
        },
      ),
    ).toBeNull();
    expect(
      createPlaneFromPointAndLine(
        { x: 1, y: 3, z: 0 },
        {
          through: { x: 0, y: 0, z: 0 },
          direction: { x: Number.NaN, y: 0, z: 0 },
        },
      ),
    ).toBeNull();
  });

  it('uses a custom epsilon', () => {
    expect(createPlaneFromPointAndLine({ x: 5, y: 0.01, z: 0 }, line, 0.02)).toBeNull();
    expect(createPlaneFromPointAndLine({ x: 5, y: 0.01, z: 0 }, line, 0.001)).not.toBeNull();
  });
});

describe('createPlaneFromTwoLines', () => {
  it('creates a plane from two intersecting coplanar lines', () => {
    const first: Line3 = { through: { x: 0, y: 0, z: 0 }, direction: { x: 1, y: 0, z: 0 } };
    const second: Line3 = { through: { x: 2, y: 0, z: 0 }, direction: { x: 0, y: 3, z: 0 } };

    expect(createPlaneFromTwoLines(first, second)).toEqual({
      point: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
    });
    expect(createPlaneFromTwoLines(second, first)).not.toBeNull();
  });

  it('creates a plane from two distinct parallel lines', () => {
    const first: Line3 = { through: { x: 0, y: 0, z: 0 }, direction: { x: 2, y: 0, z: 0 } };
    const second: Line3 = { through: { x: 5, y: 3, z: 0 }, direction: { x: 10, y: 0, z: 0 } };

    expect(createPlaneFromTwoLines(first, second)).toEqual({
      point: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 3 },
    });
  });

  it('returns null for coincident lines', () => {
    const first: Line3 = { through: { x: 0, y: 0, z: 0 }, direction: { x: 1, y: 0, z: 0 } };
    const second: Line3 = { through: { x: 5, y: 0, z: 0 }, direction: { x: 3, y: 0, z: 0 } };

    expect(createPlaneFromTwoLines(first, second)).toBeNull();
  });

  it('returns null for skew lines', () => {
    const first: Line3 = { through: { x: 0, y: 0, z: 0 }, direction: { x: 1, y: 0, z: 0 } };
    const second: Line3 = { through: { x: 0, y: 0, z: 1 }, direction: { x: 0, y: 1, z: 0 } };

    expect(createPlaneFromTwoLines(first, second)).toBeNull();
  });

  it('respects epsilon on near-coplanar non-parallel lines', () => {
    const first: Line3 = { through: { x: 0, y: 0, z: 0 }, direction: { x: 1, y: 0, z: 0 } };
    const within: Line3 = {
      through: { x: 0, y: 0, z: 1e-10 },
      direction: { x: 0, y: 1, z: 0 },
    };
    const outside: Line3 = {
      through: { x: 0, y: 0, z: 2e-9 },
      direction: { x: 0, y: 1, z: 0 },
    };

    expect(createPlaneFromTwoLines(first, within)).not.toBeNull();
    expect(createPlaneFromTwoLines(first, outside)).toBeNull();
  });

  it('is independent of direction scale', () => {
    const first: Line3 = { through: { x: 0, y: 0, z: 0 }, direction: { x: 1, y: 0, z: 0 } };
    const second: Line3 = { through: { x: 2, y: 0, z: 0 }, direction: { x: 0, y: 1, z: 0 } };
    const scaledSecond: Line3 = {
      through: second.through,
      direction: { x: 0, y: 1000, z: 0 },
    };

    const base = createPlaneFromTwoLines(first, second);
    const scaled = createPlaneFromTwoLines(first, scaledSecond);
    expect(base).not.toBeNull();
    expect(scaled).not.toBeNull();
    if (!base || !scaled) return;

    expect(crossMagnitude(base.normal, scaled.normal)).toBeLessThanOrEqual(DEFAULT_EPSILON);
  });

  it('rejects invalid lines and uses a custom epsilon', () => {
    const first: Line3 = { through: { x: 0, y: 0, z: 0 }, direction: { x: 1, y: 0, z: 0 } };
    const invalid: Line3 = { through: { x: 0, y: 0, z: 0 }, direction: { x: 0, y: 0, z: 0 } };
    const skew: Line3 = {
      through: { x: 0, y: 0, z: 0.2 },
      direction: { x: 0, y: 1, z: 0 },
    };

    expect(createPlaneFromTwoLines(first, invalid)).toBeNull();
    expect(createPlaneFromTwoLines(invalid, first)).toBeNull();
    expect(createPlaneFromTwoLines(first, skew, 0.1)).toBeNull();
    expect(createPlaneFromTwoLines(first, skew, 0.5)).not.toBeNull();
  });
});

describe('PLANE_TRACE_KINDS', () => {
  it('keeps stable literal values', () => {
    expect(PLANE_TRACE_KINDS).toEqual({
      LINE: 'line',
      NONE: 'none',
      CONTAINED: 'contained',
    });
  });
});

describe('getPlaneTraces', () => {
  it('returns horizontal P in (x, y) and vertical P′ in (x, -z) for an oblique plane', () => {
    const plane = createPlane({ x: 0, y: 6, z: 0 }, { x: 2 / 3, y: 1 / 3, z: 2 / 3 });
    expect(plane).not.toBeNull();
    if (!plane) return;

    const traces = getPlaneTraces(plane);

    expect(traces.horizontal.kind).toBe('line');
    expect(traces.vertical.kind).toBe('line');
    if (traces.horizontal.kind !== 'line' || traces.vertical.kind !== 'line') return;

    expect(traces.horizontal.through.x).toBeCloseTo(0, 10);
    expect(traces.horizontal.through.y).toBeCloseTo(6, 10);
    expect(traces.horizontal.direction.x).toBeCloseTo(-1 / 3, 10);
    expect(traces.horizontal.direction.y).toBeCloseTo(2 / 3, 10);

    expect(traces.vertical.through.x).toBeCloseTo(3, 10);
    expect(traces.vertical.through.y).toBeCloseTo(0, 10);
    expect(traces.vertical.direction.x).toBeCloseTo(2 / 3, 10);
    expect(traces.vertical.direction.y).toBeCloseTo(2 / 3, 10);

    const normal = plane.normal;
    expect(
      normal.x * traces.horizontal.through.x + normal.y * traces.horizontal.through.y,
    ).toBeCloseTo(
      normal.x * plane.point.x + normal.y * plane.point.y + normal.z * plane.point.z,
      10,
    );
    expect(
      normal.x * traces.horizontal.direction.x + normal.y * traces.horizontal.direction.y,
    ).toBeCloseTo(0, 10);
    expect(normal.x * traces.vertical.through.x).toBeCloseTo(
      normal.x * plane.point.x + normal.y * plane.point.y + normal.z * plane.point.z,
      10,
    );
    expect(
      normal.x * traces.vertical.direction.x - normal.z * traces.vertical.direction.y,
    ).toBeCloseTo(0, 10);

    const xHorizontal =
      traces.horizontal.through.x -
      (traces.horizontal.through.y * traces.horizontal.direction.x) / traces.horizontal.direction.y;
    const xVertical =
      traces.vertical.through.x -
      (traces.vertical.through.y * traces.vertical.direction.x) / traces.vertical.direction.y;
    expect(xHorizontal).toBeCloseTo(xVertical, 10);
  });

  it('returns two lines meeting on LT for a profile plane', () => {
    const plane = createPlane({ x: 3, y: 2, z: -4 }, { x: 1, y: 0, z: 0 });
    expect(plane).not.toBeNull();
    if (!plane) return;

    const traces = getPlaneTraces(plane);
    expectSameTrace(traces.horizontal, lineTrace(3, 0, 0, 1));
    expectSameTrace(traces.vertical, lineTrace(3, 0, 0, 1));
  });

  it('distinguishes parallel and contained traces for planes parallel to PH', () => {
    const parallel = createPlane({ x: 0, y: 0, z: 2 }, { x: 0, y: 0, z: 1 });
    const horizontalPlane = createPlane({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    expect(parallel).not.toBeNull();
    expect(horizontalPlane).not.toBeNull();
    if (!parallel || !horizontalPlane) return;

    expect(getPlaneTraces(parallel)).toEqual({
      horizontal: { kind: 'none' },
      vertical: lineTrace(0, -2, 1, 0),
    });
    expect(getPlaneTraces(horizontalPlane)).toEqual({
      horizontal: { kind: 'contained' },
      vertical: lineTrace(0, 0, 1, 0),
    });
  });

  it('distinguishes parallel and contained traces for planes parallel to PV', () => {
    const parallel = createPlane({ x: 0, y: 3, z: 0 }, { x: 0, y: 1, z: 0 });
    const verticalPlane = createPlane({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
    expect(parallel).not.toBeNull();
    expect(verticalPlane).not.toBeNull();
    if (!parallel || !verticalPlane) return;

    const parallelTraces = getPlaneTraces(parallel);
    expectSameTrace(parallelTraces.horizontal, lineTrace(0, 3, -1, 0));
    expect(parallelTraces.vertical).toEqual({ kind: 'none' });

    const verticalTraces = getPlaneTraces(verticalPlane);
    expectSameTrace(verticalTraces.horizontal, lineTrace(0, 0, -1, 0));
    expect(verticalTraces.vertical).toEqual({ kind: 'contained' });
  });

  it('returns traces collapsed on LT for planes containing LT and parallel traces otherwise', () => {
    const containing = createPlane({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 1 });
    const parallelToGroundLine = createPlane({ x: 0, y: 2, z: 0 }, { x: 0, y: 1, z: 1 });
    expect(containing).not.toBeNull();
    expect(parallelToGroundLine).not.toBeNull();
    if (!containing || !parallelToGroundLine) return;

    const containingTraces = getPlaneTraces(containing);
    expectSameTrace(containingTraces.horizontal, lineTrace(0, 0, -1, 0));
    expectSameTrace(containingTraces.vertical, lineTrace(0, 0, 1, 0));

    const parallelTraces = getPlaneTraces(parallelToGroundLine);
    expectSameTrace(parallelTraces.horizontal, lineTrace(0, 2, -1, 0));
    expectSameTrace(parallelTraces.vertical, lineTrace(0, -2, 1, 0));
  });

  it('is invariant to normal sign and scale', () => {
    const base = createPlane({ x: 1, y: 2, z: 3 }, { x: 1, y: 2, z: 3 });
    const scaled = createPlane({ x: 1, y: 2, z: 3 }, { x: 100, y: 200, z: 300 });
    const negated = createPlane({ x: 1, y: 2, z: 3 }, { x: -1, y: -2, z: -3 });
    expect(base).not.toBeNull();
    expect(scaled).not.toBeNull();
    expect(negated).not.toBeNull();
    if (!base || !scaled || !negated) return;

    const baseTraces = getPlaneTraces(base);
    const scaledTraces = getPlaneTraces(scaled);
    const negatedTraces = getPlaneTraces(negated);

    expectSameTrace(scaledTraces.horizontal, baseTraces.horizontal);
    expectSameTrace(scaledTraces.vertical, baseTraces.vertical);
    expectSameTrace(negatedTraces.horizontal, baseTraces.horizontal);
    expectSameTrace(negatedTraces.vertical, baseTraces.vertical);
  });
});

describe('createPlaneFromTraces', () => {
  it('reconstructs a plane from two line traces meeting on LT', () => {
    const plane = createPlaneFromTraces(lineTrace(0, 4, -3, 2), lineTrace(6, 0, 4, 2));
    expect(plane).not.toBeNull();
    if (!plane) return;

    expectPlaneMatches(plane, { x: 6, y: 0, z: 0 }, { x: 2, y: 3, z: 4 });
  });

  it('reconstructs a plane from two line traces parallel to LT', () => {
    const plane = createPlaneFromTraces(lineTrace(0, 2, -1, 0), lineTrace(0, -2, 1, 0));
    expect(plane).not.toBeNull();
    if (!plane) return;

    expectPlaneMatches(plane, { x: 0, y: 2, z: 0 }, { x: 0, y: 1, z: 1 });
  });

  it('rejects line traces that do not meet on LT', () => {
    expect(createPlaneFromTraces(lineTrace(0, 4, -3, 2), lineTrace(7, 0, 4, 2))).toBeNull();
  });

  it('rejects incompatible line traces when only one is parallel to LT', () => {
    expect(createPlaneFromTraces(lineTrace(0, 4, -3, 2), lineTrace(0, -2, 1, 0))).toBeNull();
    expect(createPlaneFromTraces(lineTrace(0, 2, -1, 0), lineTrace(6, 0, 4, 2))).toBeNull();
  });

  it('rejects ambiguous LT traces where both are parallel to LT on LT itself', () => {
    expect(createPlaneFromTraces(lineTrace(0, 0, -1, 0), lineTrace(0, 0, 1, 0))).toBeNull();
  });

  it('reconstructs a plane parallel to PH from none + line', () => {
    const plane = createPlaneFromTraces({ kind: 'none' }, lineTrace(0, -2, 1, 0));
    expect(plane).not.toBeNull();
    if (!plane) return;

    expectPlaneMatches(plane, { x: 0, y: 0, z: 2 }, { x: 0, y: 0, z: 1 });
  });

  it('reconstructs a plane parallel to PV from line + none', () => {
    const plane = createPlaneFromTraces(lineTrace(0, 3, -1, 0), { kind: 'none' });
    expect(plane).not.toBeNull();
    if (!plane) return;

    expectPlaneMatches(plane, { x: 0, y: 3, z: 0 }, { x: 0, y: 1, z: 0 });
  });

  it('rejects none + line and line + none with non-parallel traces', () => {
    expect(createPlaneFromTraces({ kind: 'none' }, lineTrace(0, -2, 1, 1))).toBeNull();
    expect(createPlaneFromTraces(lineTrace(0, 3, -1, 1), { kind: 'none' })).toBeNull();
  });

  it('rejects contained traces and none + none', () => {
    expect(createPlaneFromTraces({ kind: 'contained' }, lineTrace(0, 0, 1, 0))).toBeNull();
    expect(createPlaneFromTraces(lineTrace(0, 0, -1, 0), { kind: 'contained' })).toBeNull();
    expect(createPlaneFromTraces({ kind: 'contained' }, { kind: 'contained' })).toBeNull();
    expect(createPlaneFromTraces({ kind: 'none' }, { kind: 'none' })).toBeNull();
  });

  it('rejects non-finite and degenerate line traces', () => {
    expect(
      createPlaneFromTraces(lineTrace(0, 4, -3, 2), lineTrace(Number.NaN, 0, 4, 2)),
    ).toBeNull();
    expect(createPlaneFromTraces(lineTrace(0, 4, 0, 0), lineTrace(6, 0, 4, 2))).toBeNull();
    expect(createPlaneFromTraces({ kind: 'none' }, lineTrace(0, -2, 0, 0))).toBeNull();
  });

  it('treats near-parallel directions as parallel to LT and respects epsilon', () => {
    expect(
      createPlaneFromTraces(lineTrace(0, 4, -3, 2), lineTrace(6 + 1e-10, 0, 4, 2)),
    ).not.toBeNull();
    expect(createPlaneFromTraces(lineTrace(0, 4, -3, 2), lineTrace(6 + 2e-9, 0, 4, 2))).toBeNull();
    expect(
      createPlaneFromTraces(lineTrace(0, 4, -3, 1e-10), lineTrace(0, -4, 1, 1e-10)),
    ).not.toBeNull();
    expect(createPlaneFromTraces(lineTrace(0, 4, -3, 2), lineTrace(7, 0, 4, 2), 2)).not.toBeNull();
    expect(createPlaneFromTraces(lineTrace(0, 4, -3, 2), lineTrace(7, 0, 4, 2), 0.5)).toBeNull();
  });

  it.each([
    { name: 'oblique', point: { x: 0, y: 6, z: 0 }, normal: { x: 2 / 3, y: 1 / 3, z: 2 / 3 } },
    { name: 'profile', point: { x: 3, y: 2, z: -4 }, normal: { x: 1, y: 0, z: 0 } },
    { name: 'parallel to PH', point: { x: 0, y: 0, z: 2 }, normal: { x: 0, y: 0, z: 1 } },
    { name: 'parallel to PV', point: { x: 0, y: 3, z: 0 }, normal: { x: 0, y: 1, z: 0 } },
    {
      name: 'parallel to LT',
      point: { x: 0, y: 2, z: 0 },
      normal: { x: 0, y: 1, z: 1 },
    },
  ])('round-trips $name via getPlaneTraces -> createPlaneFromTraces', ({ point, normal }) => {
    const plane = createPlane(point, normal);
    expect(plane).not.toBeNull();
    if (!plane) return;

    const traces = getPlaneTraces(plane);
    const reconstructed = createPlaneFromTraces(traces.horizontal, traces.vertical);
    expect(reconstructed).not.toBeNull();
    if (!reconstructed) return;

    expect(samePlaneEquation(plane, reconstructed)).toBe(true);
  });
});

describe('PLANE_KINDS', () => {
  it('keeps stable literal values', () => {
    expect(PLANE_KINDS).toEqual({
      OBLIQUE: 'oblique',
      PARALLEL_TO_HORIZONTAL_PLANE: 'parallel-to-horizontal-plane',
      PARALLEL_TO_VERTICAL_PLANE: 'parallel-to-vertical-plane',
      PERPENDICULAR_TO_HORIZONTAL_PLANE: 'perpendicular-to-horizontal-plane',
      PERPENDICULAR_TO_VERTICAL_PLANE: 'perpendicular-to-vertical-plane',
      PROFILE: 'profile',
      PARALLEL_TO_GROUND_LINE: 'parallel-to-ground-line',
      CONTAINS_GROUND_LINE: 'contains-ground-line',
    });
  });
});

describe('classifyPlane', () => {
  function classify(point: Point3, normal: Point3) {
    const plane = createPlane(point, normal);
    expect(plane).not.toBeNull();
    if (!plane) throw new Error('Invalid test plane');
    return classifyPlane(plane);
  }

  it.each([
    {
      name: 'parallel to PH',
      point: { x: 0, y: 0, z: 2 },
      normal: { x: 0, y: 0, z: 1 },
      expected: {
        kind: PLANE_KINDS.PARALLEL_TO_HORIZONTAL_PLANE,
        onHorizontalPlane: false,
        onVerticalPlane: false,
        containsGroundLine: false,
      },
    },
    {
      name: 'PH',
      point: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 0, z: 1 },
      expected: {
        kind: PLANE_KINDS.PARALLEL_TO_HORIZONTAL_PLANE,
        onHorizontalPlane: true,
        onVerticalPlane: false,
        containsGroundLine: true,
      },
    },
    {
      name: 'parallel to PV',
      point: { x: 0, y: 3, z: 0 },
      normal: { x: 0, y: 1, z: 0 },
      expected: {
        kind: PLANE_KINDS.PARALLEL_TO_VERTICAL_PLANE,
        onHorizontalPlane: false,
        onVerticalPlane: false,
        containsGroundLine: false,
      },
    },
    {
      name: 'PV',
      point: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 1, z: 0 },
      expected: {
        kind: PLANE_KINDS.PARALLEL_TO_VERTICAL_PLANE,
        onHorizontalPlane: false,
        onVerticalPlane: true,
        containsGroundLine: true,
      },
    },
    {
      name: 'profile',
      point: { x: 3, y: 2, z: -4 },
      normal: { x: 1, y: 0, z: 0 },
      expected: {
        kind: PLANE_KINDS.PROFILE,
        onHorizontalPlane: false,
        onVerticalPlane: false,
        containsGroundLine: false,
      },
    },
    {
      name: 'contains ground line',
      point: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: 1, z: 1 },
      expected: {
        kind: PLANE_KINDS.CONTAINS_GROUND_LINE,
        onHorizontalPlane: false,
        onVerticalPlane: false,
        containsGroundLine: true,
      },
    },
    {
      name: 'parallel to ground line',
      point: { x: 0, y: 2, z: 0 },
      normal: { x: 0, y: 1, z: 1 },
      expected: {
        kind: PLANE_KINDS.PARALLEL_TO_GROUND_LINE,
        onHorizontalPlane: false,
        onVerticalPlane: false,
        containsGroundLine: false,
      },
    },
    {
      name: 'perpendicular to PH',
      point: { x: 1, y: 2, z: 0 },
      normal: { x: 1, y: 1, z: 0 },
      expected: {
        kind: PLANE_KINDS.PERPENDICULAR_TO_HORIZONTAL_PLANE,
        onHorizontalPlane: false,
        onVerticalPlane: false,
        containsGroundLine: false,
      },
    },
    {
      name: 'perpendicular to PV',
      point: { x: 1, y: 0, z: 2 },
      normal: { x: 1, y: 0, z: 1 },
      expected: {
        kind: PLANE_KINDS.PERPENDICULAR_TO_VERTICAL_PLANE,
        onHorizontalPlane: false,
        onVerticalPlane: false,
        containsGroundLine: false,
      },
    },
    {
      name: 'oblique',
      point: { x: 1, y: 2, z: 3 },
      normal: { x: 1, y: 2, z: 3 },
      expected: {
        kind: PLANE_KINDS.OBLIQUE,
        onHorizontalPlane: false,
        onVerticalPlane: false,
        containsGroundLine: false,
      },
    },
  ])('classifies $name', ({ point, normal, expected }) => {
    expect(classify(point, normal)).toEqual(expected);
  });

  it('is invariant to normal sign and scale and to translation along the plane', () => {
    const base = createPlane({ x: 1, y: 2, z: 3 }, { x: 1, y: 2, z: 3 });
    const scaled = createPlane({ x: 1, y: 2, z: 3 }, { x: -100, y: -200, z: -300 });
    const translated = createPlane({ x: 3, y: 1, z: 3 }, { x: 1, y: 2, z: 3 });
    expect(base).not.toBeNull();
    expect(scaled).not.toBeNull();
    expect(translated).not.toBeNull();
    if (!base || !scaled || !translated) return;

    expect(classifyPlane(scaled)).toEqual(classifyPlane(base));
    expect(classifyPlane(translated)).toEqual(classifyPlane(base));
  });

  it('respects epsilon on the signed offset for flags and ground-line priority', () => {
    const near = createPlane({ x: 0, y: DEFAULT_EPSILON / 2, z: 0 }, { x: 0, y: 1, z: 1 });
    const far = createPlane({ x: 0, y: DEFAULT_EPSILON * 2, z: 0 }, { x: 0, y: 1, z: 1 });
    expect(near).not.toBeNull();
    expect(far).not.toBeNull();
    if (!near || !far) return;

    expect(classifyPlane(near).containsGroundLine).toBe(true);
    expect(classifyPlane(near).kind).toBe(PLANE_KINDS.CONTAINS_GROUND_LINE);
    expect(classifyPlane(far).containsGroundLine).toBe(false);
    expect(classifyPlane(far).kind).toBe(PLANE_KINDS.PARALLEL_TO_GROUND_LINE);
  });

  it('uses a custom epsilon for near-zero normal components and signed offset', () => {
    const plane = createPlane({ x: 0, y: 0, z: 0.05 }, { x: 0, y: 0, z: 1 });
    expect(plane).not.toBeNull();
    if (!plane) return;

    expect(classifyPlane(plane, 0.1)).toEqual({
      kind: PLANE_KINDS.PARALLEL_TO_HORIZONTAL_PLANE,
      onHorizontalPlane: true,
      onVerticalPlane: false,
      containsGroundLine: true,
    });
    expect(classifyPlane(plane)).toEqual({
      kind: PLANE_KINDS.PARALLEL_TO_HORIZONTAL_PLANE,
      onHorizontalPlane: false,
      onVerticalPlane: false,
      containsGroundLine: false,
    });
  });
});

describe('isPointOnPlane', () => {
  it('accepts points on an oblique plane', () => {
    const plane = makePlane({ x: 1, y: 2, z: 3 }, { x: 1, y: 2, z: 3 });

    expect(isPointOnPlane({ x: 1, y: 2, z: 3 }, plane)).toBe(true);
    expect(isPointOnPlane({ x: 3, y: 1, z: 3 }, plane)).toBe(true);
    expect(isPointOnPlane({ x: 2, y: 3, z: 3 }, plane)).toBe(false);
  });

  it('respects the epsilon boundary', () => {
    const plane = makePlane({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });

    expect(isPointOnPlane({ x: 1, y: 2, z: DEFAULT_EPSILON / 2 }, plane)).toBe(true);
    expect(isPointOnPlane({ x: 1, y: 2, z: DEFAULT_EPSILON }, plane)).toBe(true);
    expect(isPointOnPlane({ x: 1, y: 2, z: DEFAULT_EPSILON * 2 }, plane)).toBe(false);
  });

  it('is independent of normal scale and sign and accepts a custom epsilon', () => {
    const plane = makePlane({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1000 });
    const point = { x: 1, y: 2, z: 0.01 };

    expect(isPointOnPlane(point, plane, 0.02)).toBe(true);
    expect(isPointOnPlane(point, plane, 0.001)).toBe(false);
    expect(isPointOnPlane(point, makePlane({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }))).toBe(
      false,
    );
  });
});

describe('isLineParallelToPlane', () => {
  const plane = makePlane({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });

  it('accepts a line whose direction lies in the plane even when through is outside', () => {
    const line: Line3 = { through: { x: 1, y: 2, z: 5 }, direction: { x: 2, y: -4, z: 0 } };

    expect(isLineParallelToPlane(line, plane)).toBe(true);
  });

  it('rejects a secant direction', () => {
    const line: Line3 = { through: { x: 0, y: 0, z: 0 }, direction: { x: 1, y: 1, z: 1 } };

    expect(isLineParallelToPlane(line, plane)).toBe(false);
  });

  it('respects the epsilon boundary on the unit direction dot product', () => {
    const within: Line3 = {
      through: { x: 0, y: 0, z: 0 },
      direction: { x: Math.sqrt(1 - DEFAULT_EPSILON ** 2), y: 0, z: DEFAULT_EPSILON },
    };
    const outside: Line3 = {
      through: { x: 0, y: 0, z: 0 },
      direction: { x: Math.sqrt(1 - (DEFAULT_EPSILON * 2) ** 2), y: 0, z: DEFAULT_EPSILON * 2 },
    };

    expect(isLineParallelToPlane(within, plane)).toBe(true);
    expect(isLineParallelToPlane(outside, plane)).toBe(false);
  });

  it('is independent of normal and direction scale and accepts a custom epsilon', () => {
    const scaledPlane = makePlane({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -500 });
    const line: Line3 = {
      through: { x: 0, y: 0, z: 5 },
      direction: { x: 100 * Math.sqrt(1 - 0.01 ** 2), y: 0, z: 1 },
    };

    expect(isLineParallelToPlane(line, scaledPlane, 0.02)).toBe(true);
    expect(isLineParallelToPlane(line, scaledPlane, 0.001)).toBe(false);
  });
});

describe('isLineOnPlane', () => {
  const plane = makePlane({ x: 0, y: 0, z: 0 }, { x: 1, y: 2, z: 3 });

  it('accepts a line with through on the plane and direction parallel to it', () => {
    const line: Line3 = { through: { x: 3, y: 0, z: -1 }, direction: { x: 2, y: -1, z: 0 } };

    expect(isPointOnPlane(line.through, plane)).toBe(true);
    expect(isLineParallelToPlane(line, plane)).toBe(true);
    expect(isLineOnPlane(line, plane)).toBe(true);
  });

  it('rejects a parallel line outside the plane', () => {
    const line: Line3 = { through: { x: 0, y: 0, z: 1 }, direction: { x: 2, y: -1, z: 0 } };

    expect(isLineParallelToPlane(line, plane)).toBe(true);
    expect(isLineOnPlane(line, plane)).toBe(false);
  });

  it('rejects a secant line through a point on the plane', () => {
    const line: Line3 = { through: { x: 3, y: 0, z: -1 }, direction: { x: 1, y: 2, z: 3 } };

    expect(isPointOnPlane(line.through, plane)).toBe(true);
    expect(isLineOnPlane(line, plane)).toBe(false);
  });

  it('respects epsilon and normal scale', () => {
    const horizontalPlane = makePlane({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    const scaledPlane = makePlane({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1000 });
    const onBoundary: Line3 = {
      through: { x: 0, y: 0, z: DEFAULT_EPSILON },
      direction: { x: 1, y: 0, z: 0 },
    };
    const outside: Line3 = {
      through: { x: 0, y: 0, z: DEFAULT_EPSILON * 2 },
      direction: { x: 1, y: 0, z: 0 },
    };

    expect(isLineOnPlane(onBoundary, horizontalPlane)).toBe(true);
    expect(isLineOnPlane(onBoundary, scaledPlane)).toBe(true);
    expect(isLineOnPlane(outside, horizontalPlane)).toBe(false);
    expect(isLineOnPlane(outside, scaledPlane)).toBe(false);
  });
});

describe('isPlaneParallelToPlane', () => {
  it('accepts parallel distinct planes', () => {
    const first = makePlane({ x: 0, y: 0, z: 0 }, { x: 1, y: 2, z: 3 });
    const second = makePlane({ x: 5, y: -1, z: 2 }, { x: 2, y: 4, z: 6 });

    expect(isPlaneParallelToPlane(first, second)).toBe(true);
  });

  it('accepts coincident planes with identical, negated or scaled normals', () => {
    const first = makePlane({ x: 1, y: 2, z: 3 }, { x: 1, y: 2, z: 3 });
    const negated = makePlane({ x: 3, y: 1, z: 3 }, { x: -100, y: -200, z: -300 });

    expect(isPlaneParallelToPlane(first, first)).toBe(true);
    expect(isPlaneParallelToPlane(first, negated)).toBe(true);
  });

  it('rejects planes that intersect', () => {
    const first = makePlane({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    const second = makePlane({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });

    expect(isPlaneParallelToPlane(first, second)).toBe(false);
  });

  it('respects epsilon and accepts a custom epsilon', () => {
    const first = makePlane({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    const near = makePlane({ x: 0, y: 0, z: 0 }, { x: DEFAULT_EPSILON, y: 0, z: 1 });
    const far = makePlane({ x: 0, y: 0, z: 0 }, { x: DEFAULT_EPSILON * 2, y: 0, z: 1 });

    expect(isPlaneParallelToPlane(first, near)).toBe(true);
    expect(isPlaneParallelToPlane(first, far)).toBe(false);

    const tilted = makePlane({ x: 0, y: 0, z: 0 }, { x: 0.05, y: 0, z: 1 });
    expect(isPlaneParallelToPlane(first, tilted, 0.1)).toBe(true);
    expect(isPlaneParallelToPlane(first, tilted, 0.01)).toBe(false);
  });
});
