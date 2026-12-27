import { describe, expect, it } from 'vitest';
import { DEFAULT_EPSILON } from '../../domain/point';
import {
  LINE_KINDS,
  LINE_PROJECTION_KINDS,
  LINE_TRACE_KINDS,
  classifyLine,
  createLine,
  getLineTraces,
  isPointOnLine,
  toPaperLine,
} from '../../domain/line';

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

describe('LINE_TRACE_KINDS', () => {
  it('keeps stable literal values', () => {
    expect(LINE_TRACE_KINDS).toEqual({
      POINT: 'point',
      NONE: 'none',
      CONTAINED: 'contained',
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
describe('getLineTraces', () => {
  it('returns finite traces with plane coordinate exactly 0 and point on the line', () => {
    const line = createLine({ x: 1, y: 2, z: 3 }, { x: 3, y: 6, z: 0 });
    expect(line).not.toBeNull();
    if (!line) return;

    const traces = getLineTraces(line);

    expect(traces).toEqual({
      horizontal: { kind: 'point', point: { x: 3, y: 6, z: 0 } },
      vertical: { kind: 'point', point: { x: 0, y: 0, z: 4.5 } },
    });
    if (traces.horizontal.kind === 'point') {
      expect(traces.horizontal.point.z).toBe(0);
      expect(
        traces.horizontal.point.x === line.through.x + 1 * line.direction.x &&
          traces.horizontal.point.y === line.through.y + 1 * line.direction.y,
      ).toBe(true);
    }
    if (traces.vertical.kind === 'point') {
      expect(traces.vertical.point.y).toBe(0);
      expect(
        traces.vertical.point.x === line.through.x + -0.5 * line.direction.x &&
          traces.vertical.point.z === line.through.z + -0.5 * line.direction.z,
      ).toBe(true);
    }
  });

  it('returns none for a line parallel to PH but not contained in it', () => {
    const line = createLine({ x: 1, y: 2, z: 3 }, { x: 5, y: 7, z: 3 });
    expect(line).not.toBeNull();
    if (!line) return;

    const traces = getLineTraces(line);
    expect(traces.horizontal).toEqual({ kind: 'none' });
    expect(traces.vertical.kind).toBe('point');
    if (traces.vertical.kind === 'point') {
      expect(traces.vertical.point.y).toBe(0);
      expect(traces.vertical.point.x).toBeCloseTo(-0.6, 12);
      expect(traces.vertical.point.z).toBe(3);
    }
  });

  it('returns none for a line parallel to PV but not contained in it', () => {
    const line = createLine({ x: 1, y: 2, z: 3 }, { x: 6, y: 2, z: 8 });
    expect(line).not.toBeNull();
    if (!line) return;

    expect(getLineTraces(line)).toEqual({
      horizontal: { kind: 'point', point: { x: -2, y: 2, z: 0 } },
      vertical: { kind: 'none' },
    });
  });

  it('returns contained for a line contained in PH', () => {
    const line = createLine({ x: 1, y: 2, z: 0 }, { x: 4, y: 6, z: 0 });
    expect(line).not.toBeNull();
    if (!line) return;

    expect(getLineTraces(line)).toEqual({
      horizontal: { kind: 'contained' },
      vertical: { kind: 'point', point: { x: -0.5, y: 0, z: 0 } },
    });
  });

  it('returns contained for a line contained in PV', () => {
    const line = createLine({ x: 1, y: 0, z: 2 }, { x: 4, y: 0, z: 7 });
    expect(line).not.toBeNull();
    if (!line) return;

    const traces = getLineTraces(line);
    expect(traces.vertical).toEqual({ kind: 'contained' });
    expect(traces.horizontal.kind).toBe('point');
    if (traces.horizontal.kind === 'point') {
      expect(traces.horizontal.point.z).toBe(0);
      expect(traces.horizontal.point.x).toBeCloseTo(-0.2, 12);
      expect(traces.horizontal.point.y).toBe(0);
    }
  });

  it('returns contained for both traces when line is contained in ground line', () => {
    const line = createLine({ x: 1, y: 0, z: 0 }, { x: 9, y: 0, z: 0 });
    expect(line).not.toBeNull();
    if (!line) return;

    expect(getLineTraces(line)).toEqual({
      horizontal: { kind: 'contained' },
      vertical: { kind: 'contained' },
    });
  });

  it('returns profile line traces at the same x', () => {
    const line = createLine({ x: 4, y: 1, z: 2 }, { x: 4, y: 5, z: -2 });
    expect(line).not.toBeNull();
    if (!line) return;

    expect(getLineTraces(line)).toEqual({
      horizontal: { kind: 'point', point: { x: 4, y: 3, z: 0 } },
      vertical: { kind: 'point', point: { x: 4, y: 0, z: 3 } },
    });
  });

  it('uses custom epsilon for parallelism and containment boundaries', () => {
    const almostParallelToPH = createLine({ x: 0, y: 0, z: 2 }, { x: 1, y: 0, z: 2.0005 });
    const nearPH = createLine({ x: 0, y: 0, z: 0.05 }, { x: 1, y: 1, z: 0.05 });
    const almostParallelToPV = createLine({ x: 0, y: 2, z: 0 }, { x: 1, y: 2.0005, z: 1 });
    const nearPV = createLine({ x: 0, y: 0.05, z: 0 }, { x: 1, y: 0.05, z: 2 });
    expect(almostParallelToPH).not.toBeNull();
    expect(nearPH).not.toBeNull();
    expect(almostParallelToPV).not.toBeNull();
    expect(nearPV).not.toBeNull();
    if (!almostParallelToPH || !nearPH || !almostParallelToPV || !nearPV) return;

    expect(getLineTraces(almostParallelToPH, 0.001).horizontal).toEqual({ kind: 'none' });
    expect(getLineTraces(almostParallelToPH, 0.0001).horizontal.kind).toBe('point');

    expect(getLineTraces(nearPH, 0.001).horizontal).toEqual({ kind: 'none' });
    expect(getLineTraces(nearPH, 0.1).horizontal).toEqual({ kind: 'contained' });

    expect(getLineTraces(almostParallelToPV, 0.001).vertical).toEqual({ kind: 'none' });
    expect(getLineTraces(almostParallelToPV, 0.0001).vertical.kind).toBe('point');

    expect(getLineTraces(nearPV, 0.001).vertical).toEqual({ kind: 'none' });
    expect(getLineTraces(nearPV, 0.1).vertical).toEqual({ kind: 'contained' });
  });
});
describe('classifyLine', () => {
  it('classifies an oblique line', () => {
    const line = createLine({ x: 1, y: 2, z: 3 }, { x: 4, y: 6, z: 8 });
    expect(line).not.toBeNull();
    if (!line) return;

    expect(classifyLine(line)).toEqual({
      kind: 'oblique',
      onHorizontalPlane: false,
      onVerticalPlane: false,
      onFirstBisector: false,
      onSecondBisector: false,
    });
  });

  it('classifies all seven directional kinds', () => {
    const cases = [
      {
        kind: 'oblique',
        line: createLine({ x: 0, y: 1, z: 2 }, { x: 1, y: 3, z: 5 }),
      },
      {
        kind: 'horizontal',
        line: createLine({ x: 0, y: 1, z: 2 }, { x: 3, y: 4, z: 2 }),
      },
      {
        kind: 'frontal',
        line: createLine({ x: 0, y: 1, z: 2 }, { x: 3, y: 1, z: 6 }),
      },
      {
        kind: 'parallel-to-ground-line',
        line: createLine({ x: 0, y: 1, z: 2 }, { x: 5, y: 1, z: 2 }),
      },
      {
        kind: 'profile',
        line: createLine({ x: 2, y: 1, z: 2 }, { x: 2, y: 4, z: 7 }),
      },
      {
        kind: 'vertical',
        line: createLine({ x: 2, y: 1, z: 2 }, { x: 2, y: 1, z: 9 }),
      },
      {
        kind: 'perpendicular-to-vertical-plane',
        line: createLine({ x: 2, y: 1, z: 2 }, { x: 2, y: 8, z: 2 }),
      },
    ] as const;

    for (const testCase of cases) {
      expect(testCase.line).not.toBeNull();
      if (!testCase.line) continue;
      expect(classifyLine(testCase.line).kind).toBe(testCase.kind);
    }
  });

  it('is invariant to direction sign, translation, and direction scale', () => {
    const base = createLine({ x: 1, y: 2, z: 3 }, { x: 4, y: 2, z: 8 });
    const reversed = createLine({ x: 4, y: 2, z: 8 }, { x: 1, y: 2, z: 3 });
    const translated = createLine({ x: 11, y: 12, z: 13 }, { x: 14, y: 12, z: 18 });
    const scaledDirection = {
      through: { x: 1, y: 2, z: 3 },
      direction: { x: 30, y: 0, z: 50 },
    };

    expect(base).not.toBeNull();
    expect(reversed).not.toBeNull();
    expect(translated).not.toBeNull();
    if (!base || !reversed || !translated) return;

    expect(classifyLine(base)).toEqual(classifyLine(reversed));
    expect(classifyLine(base).kind).toBe(classifyLine(translated).kind);
    expect(classifyLine(base).kind).toBe(classifyLine(scaledDirection).kind);
    expect(classifyLine(scaledDirection)).toMatchObject({
      kind: 'frontal',
      onVerticalPlane: false,
    });
  });

  it('computes plane and bisector flags', () => {
    const horizontalOnPH = createLine({ x: 0, y: 1, z: 0 }, { x: 2, y: 5, z: 0 });
    const frontalOnPV = createLine({ x: 0, y: 0, z: 1 }, { x: 2, y: 0, z: 5 });
    const onFirstBisector = createLine({ x: 0, y: 1, z: 1 }, { x: 3, y: 2, z: 2 });
    const onSecondBisector = createLine({ x: 0, y: 1, z: -1 }, { x: 3, y: 2, z: -2 });

    expect(horizontalOnPH).not.toBeNull();
    expect(frontalOnPV).not.toBeNull();
    expect(onFirstBisector).not.toBeNull();
    expect(onSecondBisector).not.toBeNull();
    if (!horizontalOnPH || !frontalOnPV || !onFirstBisector || !onSecondBisector) return;

    expect(classifyLine(horizontalOnPH)).toMatchObject({
      kind: 'horizontal',
      onHorizontalPlane: true,
      onVerticalPlane: false,
    });
    expect(classifyLine(frontalOnPV)).toMatchObject({
      kind: 'frontal',
      onHorizontalPlane: false,
      onVerticalPlane: true,
    });
    expect(classifyLine(onFirstBisector)).toMatchObject({
      onFirstBisector: true,
      onSecondBisector: false,
    });
    expect(classifyLine(onSecondBisector)).toMatchObject({
      onFirstBisector: false,
      onSecondBisector: true,
    });
  });

  it('returns all plane and bisector flags true for a line contained in ground line', () => {
    const line = createLine({ x: 1, y: 0, z: 0 }, { x: 9, y: 0, z: 0 });
    expect(line).not.toBeNull();
    if (!line) return;

    expect(classifyLine(line)).toEqual({
      kind: 'parallel-to-ground-line',
      onHorizontalPlane: true,
      onVerticalPlane: true,
      onFirstBisector: true,
      onSecondBisector: true,
    });
  });

  it('returns false when parallel to a plane or bisector but not contained', () => {
    const parallelToPH = createLine({ x: 0, y: 1, z: 2 }, { x: 3, y: 4, z: 2 });
    const parallelToPV = createLine({ x: 0, y: 2, z: 1 }, { x: 3, y: 2, z: 5 });
    const parallelToFirstBisector = createLine({ x: 0, y: 1, z: 0 }, { x: 2, y: 3, z: 2 });
    const parallelToSecondBisector = createLine({ x: 0, y: 1, z: 0 }, { x: 2, y: 3, z: -2 });

    expect(parallelToPH).not.toBeNull();
    expect(parallelToPV).not.toBeNull();
    expect(parallelToFirstBisector).not.toBeNull();
    expect(parallelToSecondBisector).not.toBeNull();
    if (!parallelToPH || !parallelToPV || !parallelToFirstBisector || !parallelToSecondBisector) {
      return;
    }

    expect(classifyLine(parallelToPH).onHorizontalPlane).toBe(false);
    expect(classifyLine(parallelToPV).onVerticalPlane).toBe(false);
    expect(classifyLine(parallelToFirstBisector).onFirstBisector).toBe(false);
    expect(classifyLine(parallelToSecondBisector).onSecondBisector).toBe(false);
  });

  it('uses epsilon boundaries and custom epsilon', () => {
    const almostHorizontal = createLine({ x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 0.05 });
    const nearPH = createLine({ x: 0, y: 1, z: 0.05 }, { x: 1, y: 2, z: 0.05 });
    const nearBisector = createLine({ x: 0, y: 1, z: 1.0005 }, { x: 1, y: 2, z: 2.0005 });
    expect(almostHorizontal).not.toBeNull();
    expect(nearPH).not.toBeNull();
    expect(nearBisector).not.toBeNull();
    if (!almostHorizontal || !nearPH || !nearBisector) return;

    expect(classifyLine(almostHorizontal, 0.001).kind).toBe('oblique');
    expect(classifyLine(almostHorizontal, 0.1).kind).toBe('horizontal');

    expect(classifyLine(nearPH, 0.001).onHorizontalPlane).toBe(false);
    expect(classifyLine(nearPH, 0.1).onHorizontalPlane).toBe(true);

    expect(classifyLine(nearBisector, 0.0001).onFirstBisector).toBe(false);
    expect(classifyLine(nearBisector, 0.001).onFirstBisector).toBe(true);
  });
});
describe('isPointOnLine', () => {
  it('returns true for points on the line with positive and negative parameters', () => {
    const line = createLine({ x: 1, y: 2, z: 3 }, { x: 4, y: 6, z: 3 });
    expect(line).not.toBeNull();
    if (!line) return;

    expect(isPointOnLine({ x: 1, y: 2, z: 3 }, line)).toBe(true);
    expect(isPointOnLine({ x: 4, y: 6, z: 3 }, line)).toBe(true);
    expect(isPointOnLine({ x: 7, y: 10, z: 3 }, line)).toBe(true);
    expect(isPointOnLine({ x: -2, y: -2, z: 3 }, line)).toBe(true);
  });

  it('returns false for a point outside the line', () => {
    const line = createLine({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
    expect(line).not.toBeNull();
    if (!line) return;

    expect(isPointOnLine({ x: 0.5, y: 0.2, z: 0 }, line)).toBe(false);
  });

  it('accepts distance exactly equal to epsilon and rejects just above', () => {
    const line = createLine({ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 });
    expect(line).not.toBeNull();
    if (!line) return;

    expect(isPointOnLine({ x: 5, y: DEFAULT_EPSILON, z: 0 }, line)).toBe(true);
    expect(isPointOnLine({ x: 5, y: DEFAULT_EPSILON * 2, z: 0 }, line)).toBe(false);
  });

  it('is independent of direction scale', () => {
    const scaledLine = {
      through: { x: 1, y: 2, z: 3 },
      direction: { x: 300, y: 400, z: 0 },
    };

    expect(isPointOnLine({ x: 4, y: 6, z: 3 }, scaledLine)).toBe(true);
    expect(isPointOnLine({ x: -2, y: -2, z: 3 }, scaledLine)).toBe(true);
    expect(isPointOnLine({ x: 1, y: 2, z: 3.1 }, scaledLine)).toBe(false);
  });

  it('uses a custom epsilon', () => {
    const line = createLine({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
    expect(line).not.toBeNull();
    if (!line) return;

    const point = { x: 0, y: 0.05, z: 0 };
    expect(isPointOnLine(point, line, 0.01)).toBe(false);
    expect(isPointOnLine(point, line, 0.1)).toBe(true);
  });
});
