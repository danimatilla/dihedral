import { describe, expect, it } from 'vitest';
import { DEFAULT_EPSILON } from '../../domain/point';
import { LINE_KINDS, createLine } from '../../domain/line';

describe('LINE_KINDS', () => {
  it('keeps stable literal values', () => {
    expect(LINE_KINDS).toEqual({
      OBLIQUE: 'oblique',
      HORIZONTAL: 'horizontal',
      FRONTAL: 'frontal',
      PARALLEL_TO_GROUND_LINE: 'parallel-to-ground-line',
      PROFILE: 'profile',
      VERTICAL: 'vertical',
      PERPENDICULAR_TO_VERTICAL_PLANE: 'perpendicular-to-vertical-plane',
    });
  });
});

describe('createLine', () => {
  it('creates a line with through=a and direction=b-a without normalizing', () => {
    const a = { x: 1, y: 2, z: 3 };
    const b = { x: 4, y: -2, z: 8 };

    const line = createLine(a, b);

    expect(line).toEqual({
      through: { x: 1, y: 2, z: 3 },
      direction: { x: 3, y: -4, z: 5 },
    });
  });

  it('returns new point objects and does not share references with inputs', () => {
    const a = { x: 1, y: 2, z: 3 };
    const b = { x: 4, y: 6, z: 3 };

    const line = createLine(a, b);

    expect(line).not.toBeNull();
    expect(line?.through).not.toBe(a);
    expect(line?.direction).not.toBe(a);
    expect(line?.direction).not.toBe(b);

    a.x = 100;
    b.y = 200;

    expect(line).toEqual({
      through: { x: 1, y: 2, z: 3 },
      direction: { x: 3, y: 4, z: 0 },
    });
  });

  it('accepts finite points with a distance just above epsilon', () => {
    const a = { x: 0, y: 0, z: 0 };
    const b = { x: DEFAULT_EPSILON * 2, y: 0, z: 0 };

    expect(createLine(a, b)).toEqual({
      through: { x: 0, y: 0, z: 0 },
      direction: { x: DEFAULT_EPSILON * 2, y: 0, z: 0 },
    });
  });

  it('returns null for exactly coincident points', () => {
    expect(createLine({ x: 1, y: 2, z: 3 }, { x: 1, y: 2, z: 3 })).toBeNull();
  });

  it('returns null when distance is exactly epsilon', () => {
    expect(createLine({ x: 0, y: 0, z: 0 }, { x: DEFAULT_EPSILON, y: 0, z: 0 })).toBeNull();
  });

  it('returns null when distance is within epsilon', () => {
    expect(createLine({ x: 0, y: 0, z: 0 }, { x: 1e-12, y: 0, z: 0 })).toBeNull();
  });

  it('uses a custom epsilon', () => {
    const a = { x: 0, y: 0, z: 0 };
    const b = { x: 0.01, y: 0, z: 0 };

    expect(createLine(a, b, 0.02)).toBeNull();
    expect(createLine(a, b, 0.001)).toEqual({
      through: { x: 0, y: 0, z: 0 },
      direction: { x: 0.01, y: 0, z: 0 },
    });
  });

  it.each([
    { name: 'a.x', a: { x: Number.NaN, y: 0, z: 0 }, b: { x: 1, y: 0, z: 0 } },
    { name: 'a.y', a: { x: 0, y: Number.POSITIVE_INFINITY, z: 0 }, b: { x: 1, y: 0, z: 0 } },
    { name: 'a.z', a: { x: 0, y: 0, z: Number.NEGATIVE_INFINITY }, b: { x: 1, y: 0, z: 0 } },
    { name: 'b.x', a: { x: 0, y: 0, z: 0 }, b: { x: Number.NaN, y: 0, z: 0 } },
    { name: 'b.y', a: { x: 0, y: 0, z: 0 }, b: { x: 1, y: Number.POSITIVE_INFINITY, z: 0 } },
    { name: 'b.z', a: { x: 0, y: 0, z: 0 }, b: { x: 1, y: 0, z: Number.NEGATIVE_INFINITY } },
  ])('returns null when $name is not finite', ({ a, b }) => {
    expect(createLine(a, b)).toBeNull();
  });
});
