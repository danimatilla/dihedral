import { describe, expect, it } from 'vitest';
import { DEFAULT_EPSILON } from '../../domain/point';
import { createPlane } from '../../domain/plane';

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
