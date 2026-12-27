import { describe, expect, it } from 'vitest';
import { DEFAULT_EPSILON } from '../../domain/point';
import { LINE_KINDS, LINE_PROJECTION_KINDS, createLine, toPaperLine } from '../../domain/line';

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

describe('LINE_PROJECTION_KINDS', () => {
  it('keeps stable literal values', () => {
    expect(LINE_PROJECTION_KINDS).toEqual({
      LINE: 'line',
      POINT: 'point',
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
describe('toPaperLine', () => {
  it('projects an oblique line to two paper lines with (x,y) and (x,-z)', () => {
    const line = createLine({ x: 1, y: 2, z: 3 }, { x: 4, y: 6, z: 8 });
    expect(line).not.toBeNull();
    if (!line) return;

    expect(toPaperLine(line)).toEqual({
      horizontal: {
        kind: 'line',
        through: { x: 1, y: 2 },
        direction: { x: 3, y: 4 },
      },
      vertical: {
        kind: 'line',
        through: { x: 1, y: -3 },
        direction: { x: 3, y: -5 },
      },
    });
  });

  it('keeps projected directions not normalized', () => {
    const line = createLine({ x: 0, y: 0, z: 0 }, { x: 2, y: 0, z: 4 });
    expect(line).not.toBeNull();
    if (!line) return;

    expect(toPaperLine(line)).toMatchObject({
      horizontal: { kind: 'line', direction: { x: 2, y: 0 } },
      vertical: { kind: 'line', direction: { x: 2, y: -4 } },
    });
  });

  it('projects a horizontal line (z constant) as two lines', () => {
    const line = createLine({ x: 1, y: 2, z: 3 }, { x: 5, y: 7, z: 3 });
    expect(line).not.toBeNull();
    if (!line) return;

    expect(toPaperLine(line)).toEqual({
      horizontal: { kind: 'line', through: { x: 1, y: 2 }, direction: { x: 4, y: 5 } },
      vertical: { kind: 'line', through: { x: 1, y: -3 }, direction: { x: 4, y: 0 } },
    });
  });

  it('projects a frontal line (y constant) as two lines', () => {
    const line = createLine({ x: 1, y: 2, z: 3 }, { x: 6, y: 2, z: 8 });
    expect(line).not.toBeNull();
    if (!line) return;

    expect(toPaperLine(line)).toEqual({
      horizontal: { kind: 'line', through: { x: 1, y: 2 }, direction: { x: 5, y: 0 } },
      vertical: { kind: 'line', through: { x: 1, y: -3 }, direction: { x: 5, y: -5 } },
    });
  });

  it('projects a line parallel to ground line as two lines parallel to LT', () => {
    const line = createLine({ x: 1, y: 2, z: 3 }, { x: 8, y: 2, z: 3 });
    expect(line).not.toBeNull();
    if (!line) return;

    expect(toPaperLine(line)).toEqual({
      horizontal: { kind: 'line', through: { x: 1, y: 2 }, direction: { x: 7, y: 0 } },
      vertical: { kind: 'line', through: { x: 1, y: -3 }, direction: { x: 7, y: 0 } },
    });
  });

  it('projects a line contained in ground line as two lines coincident with LT', () => {
    const line = createLine({ x: 1, y: 0, z: 0 }, { x: 9, y: 0, z: 0 });
    expect(line).not.toBeNull();
    if (!line) return;

    expect(toPaperLine(line)).toEqual({
      horizontal: { kind: 'line', through: { x: 1, y: 0 }, direction: { x: 8, y: 0 } },
      vertical: { kind: 'line', through: { x: 1, y: 0 }, direction: { x: 8, y: 0 } },
    });
  });

  it('projects a profile line as two vertical paper lines with same x', () => {
    const line = createLine({ x: 4, y: 1, z: 2 }, { x: 4, y: 5, z: 9 });
    expect(line).not.toBeNull();
    if (!line) return;

    expect(toPaperLine(line)).toEqual({
      horizontal: { kind: 'line', through: { x: 4, y: 1 }, direction: { x: 0, y: 4 } },
      vertical: { kind: 'line', through: { x: 4, y: -2 }, direction: { x: 0, y: -7 } },
    });
  });

  it('collapses a vertical line horizontal projection to a point', () => {
    const line = createLine({ x: 4, y: 2, z: 1 }, { x: 4, y: 2, z: 9 });
    expect(line).not.toBeNull();
    if (!line) return;

    expect(toPaperLine(line)).toEqual({
      horizontal: { kind: 'point', position: { x: 4, y: 2 } },
      vertical: { kind: 'line', through: { x: 4, y: -1 }, direction: { x: 0, y: -8 } },
    });
  });

  it('collapses a perpendicular-to-vertical-plane line vertical projection to a point', () => {
    const line = createLine({ x: 4, y: 1, z: 3 }, { x: 4, y: 8, z: 3 });
    expect(line).not.toBeNull();
    if (!line) return;

    expect(toPaperLine(line)).toEqual({
      horizontal: { kind: 'line', through: { x: 4, y: 1 }, direction: { x: 0, y: 7 } },
      vertical: { kind: 'point', position: { x: 4, y: -3 } },
    });
  });

  it('uses epsilon for collapse decisions', () => {
    const line = createLine({ x: 0, y: 0, z: 0 }, { x: 0.05, y: 0, z: 1 });
    expect(line).not.toBeNull();
    if (!line) return;

    expect(toPaperLine(line, 0.1)).toMatchObject({
      horizontal: { kind: 'point' },
      vertical: { kind: 'line' },
    });
    expect(toPaperLine(line)).toMatchObject({
      horizontal: { kind: 'line' },
      vertical: { kind: 'line' },
    });
  });
});
