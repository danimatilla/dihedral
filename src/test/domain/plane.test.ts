import { describe, expect, it } from 'vitest';
import { DEFAULT_EPSILON, type Point3 } from '../../domain/point';
import type { Line3 } from '../../domain/line';
import {
  createPlane,
  createPlaneFromPointAndLine,
  createPlaneFromThreePoints,
  createPlaneFromTwoLines,
} from '../../domain/plane';

function crossMagnitude(a: Point3, b: Point3): number {
  return Math.hypot(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}

function dot(a: Point3, b: Point3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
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
