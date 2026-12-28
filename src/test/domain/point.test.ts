import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EPSILON,
  POINT_POSITIONS,
  classifyPoint,
  fromPaper,
  projectHorizontal,
  projectVertical,
  toPaper,
  withHorizontalProjection,
  withVerticalProjection,
  type PaperPoint,
  type Point3,
} from '../../domain/point';

const projectionCases: Array<{ name: string; point: Point3 }> = [
  { name: 'first quadrant', point: { x: 3, y: 2, z: 4 } },
  { name: 'second quadrant', point: { x: -3, y: -2, z: 4 } },
  { name: 'third quadrant', point: { x: 3, y: -2, z: -4 } },
  { name: 'fourth quadrant', point: { x: -3, y: 2, z: -4 } },
  { name: 'horizontal plane', point: { x: 3, y: 2, z: 0 } },
  { name: 'vertical plane', point: { x: -3, y: 0, z: 4 } },
  { name: 'ground line', point: { x: 3, y: 0, z: 0 } },
];

describe('paper projections', () => {
  it.each(projectionCases)('projects a point in $name', ({ point }) => {
    const expectedHorizontal = { x: point.x, y: point.y };
    const expectedVertical = { x: point.x, y: -point.z };

    expect(projectHorizontal(point)).toEqual(expectedHorizontal);
    expect(projectVertical(point)).toEqual(expectedVertical);
    expect(toPaper(point)).toEqual({
      horizontal: expectedHorizontal,
      vertical: expectedVertical,
    });
  });
});

describe('DEFAULT_EPSILON', () => {
  it('is 1e-9', () => {
    expect(DEFAULT_EPSILON).toBe(1e-9);
  });
});

describe('POINT_POSITIONS', () => {
  it('keeps stable literal values for document and UI compatibility', () => {
    expect(POINT_POSITIONS).toEqual({
      FIRST_QUADRANT: 'first-quadrant',
      SECOND_QUADRANT: 'second-quadrant',
      THIRD_QUADRANT: 'third-quadrant',
      FOURTH_QUADRANT: 'fourth-quadrant',
      ON_HORIZONTAL_PLANE: 'on-horizontal-plane',
      ON_VERTICAL_PLANE: 'on-vertical-plane',
      ON_GROUND_LINE: 'on-ground-line',
    });
  });
});

describe('fromPaper', () => {
  const roundTripCases = [
    ...projectionCases,
    { name: 'first bisector', point: { x: 0, y: 2, z: 2 } },
    { name: 'second bisector', point: { x: 0, y: 2, z: -2 } },
  ];

  it.each(roundTripCases)('reconstructs a point in $name', ({ point }) => {
    const projections = toPaper(point);

    expect(fromPaper(projections.horizontal, projections.vertical)).toEqual(point);
  });

  it('accepts an x difference within epsilon and keeps horizontal x', () => {
    const result = fromPaper({ x: 1, y: 2 }, { x: 1 + 1e-10, y: -3 });

    expect(result).toEqual({ x: 1, y: 2, z: 3 });
  });

  it('accepts an x difference exactly at epsilon', () => {
    const result = fromPaper({ x: 0, y: 2 }, { x: DEFAULT_EPSILON, y: -3 });

    expect(result).toEqual({ x: 0, y: 2, z: 3 });
  });

  it('rejects an x difference above epsilon', () => {
    expect(fromPaper({ x: 1, y: 2 }, { x: 1 + 1e-8, y: -3 })).toBeNull();
  });

  it('uses a custom epsilon when provided', () => {
    const horizontal: PaperPoint = { x: 1, y: 2 };
    const vertical: PaperPoint = { x: 1.01, y: -3 };

    expect(fromPaper(horizontal, vertical, 0.02)).toEqual({ x: 1, y: 2, z: 3 });
    expect(fromPaper(horizontal, vertical)).toBeNull();
  });

  const nonFiniteCases: Array<{
    name: string;
    horizontal: PaperPoint;
    vertical: PaperPoint;
  }> = [
    {
      name: 'horizontal x',
      horizontal: { x: Number.NaN, y: 2 },
      vertical: { x: 1, y: -3 },
    },
    {
      name: 'horizontal y',
      horizontal: { x: 1, y: Number.POSITIVE_INFINITY },
      vertical: { x: 1, y: -3 },
    },
    {
      name: 'vertical x',
      horizontal: { x: 1, y: 2 },
      vertical: { x: Number.NEGATIVE_INFINITY, y: -3 },
    },
    {
      name: 'vertical y',
      horizontal: { x: 1, y: 2 },
      vertical: { x: 1, y: Number.NaN },
    },
  ];

  it.each(nonFiniteCases)('rejects non-finite $name', ({ horizontal, vertical }) => {
    expect(fromPaper(horizontal, vertical)).toBeNull();
  });
});

describe('withHorizontalProjection', () => {
  it('updates x and y and keeps z', () => {
    const point: Point3 = { x: 1, y: 2, z: 3 };

    const result = withHorizontalProjection(point, { x: 7, y: -4 });

    expect(result).toEqual({ x: 7, y: -4, z: 3 });
    expect(toPaper(result)).toEqual({
      horizontal: { x: 7, y: -4 },
      vertical: { x: 7, y: -3 },
    });
  });
});

describe('withVerticalProjection', () => {
  it('updates x and z and keeps y', () => {
    const point: Point3 = { x: 1, y: 2, z: 3 };

    const result = withVerticalProjection(point, { x: -7, y: -4 });

    expect(result).toEqual({ x: -7, y: 2, z: 4 });
    expect(toPaper(result)).toEqual({
      horizontal: { x: -7, y: 2 },
      vertical: { x: -7, y: -4 },
    });
  });
});

describe('classifyPoint', () => {
  const positionCases = [
    {
      name: 'first quadrant',
      point: { x: 3, y: 2, z: 4 },
      position: POINT_POSITIONS.FIRST_QUADRANT,
    },
    {
      name: 'second quadrant',
      point: { x: -3, y: -2, z: 4 },
      position: POINT_POSITIONS.SECOND_QUADRANT,
    },
    {
      name: 'third quadrant',
      point: { x: 3, y: -2, z: -4 },
      position: POINT_POSITIONS.THIRD_QUADRANT,
    },
    {
      name: 'fourth quadrant',
      point: { x: -3, y: 2, z: -4 },
      position: POINT_POSITIONS.FOURTH_QUADRANT,
    },
    {
      name: 'horizontal plane',
      point: { x: 3, y: 2, z: 0 },
      position: POINT_POSITIONS.ON_HORIZONTAL_PLANE,
    },
    {
      name: 'vertical plane',
      point: { x: -3, y: 0, z: 4 },
      position: POINT_POSITIONS.ON_VERTICAL_PLANE,
    },
    {
      name: 'ground line',
      point: { x: 3, y: 0, z: 0 },
      position: POINT_POSITIONS.ON_GROUND_LINE,
    },
  ] as const;

  it.each(positionCases)('classifies the position in $name', ({ point, position }) => {
    expect(classifyPoint(point).position).toBe(position);
  });

  const membershipCases: Array<{
    name: string;
    point: Point3;
    expected: ReturnType<typeof classifyPoint>;
  }> = [
    {
      name: 'horizontal plane',
      point: { x: 0, y: 2, z: 0 },
      expected: {
        position: POINT_POSITIONS.ON_HORIZONTAL_PLANE,
        onHorizontalPlane: true,
        onVerticalPlane: false,
        onGroundLine: false,
        onFirstBisector: false,
        onSecondBisector: false,
      },
    },
    {
      name: 'vertical plane',
      point: { x: 0, y: 0, z: 2 },
      expected: {
        position: POINT_POSITIONS.ON_VERTICAL_PLANE,
        onHorizontalPlane: false,
        onVerticalPlane: true,
        onGroundLine: false,
        onFirstBisector: false,
        onSecondBisector: false,
      },
    },
    {
      name: 'ground line',
      point: { x: 5, y: 0, z: 0 },
      expected: {
        position: POINT_POSITIONS.ON_GROUND_LINE,
        onHorizontalPlane: true,
        onVerticalPlane: true,
        onGroundLine: true,
        onFirstBisector: true,
        onSecondBisector: true,
      },
    },
  ];

  it.each(membershipCases)('sets memberships for $name', ({ point, expected }) => {
    expect(classifyPoint(point)).toEqual(expected);
  });

  const bisectorCases = [
    {
      name: 'first bisector, positive side',
      point: { x: 0, y: 2, z: 2 },
      position: POINT_POSITIONS.FIRST_QUADRANT,
      onFirstBisector: true,
      onSecondBisector: false,
    },
    {
      name: 'first bisector, negative side',
      point: { x: 0, y: -2, z: -2 },
      position: POINT_POSITIONS.THIRD_QUADRANT,
      onFirstBisector: true,
      onSecondBisector: false,
    },
    {
      name: 'second bisector, positive y',
      point: { x: 0, y: 2, z: -2 },
      position: POINT_POSITIONS.FOURTH_QUADRANT,
      onFirstBisector: false,
      onSecondBisector: true,
    },
    {
      name: 'second bisector, negative y',
      point: { x: 0, y: -2, z: 2 },
      position: POINT_POSITIONS.SECOND_QUADRANT,
      onFirstBisector: false,
      onSecondBisector: true,
    },
  ] as const;

  it.each(bisectorCases)('detects $name', (expected) => {
    expect(classifyPoint(expected.point)).toMatchObject({
      position: expected.position,
      onFirstBisector: expected.onFirstBisector,
      onSecondBisector: expected.onSecondBisector,
    });
  });

  it('includes values exactly at epsilon', () => {
    expect(classifyPoint({ x: 0, y: DEFAULT_EPSILON, z: DEFAULT_EPSILON })).toMatchObject({
      position: POINT_POSITIONS.ON_GROUND_LINE,
      onHorizontalPlane: true,
      onVerticalPlane: true,
      onGroundLine: true,
      onFirstBisector: true,
      onSecondBisector: false,
    });
    expect(classifyPoint({ x: 0, y: DEFAULT_EPSILON, z: -DEFAULT_EPSILON })).toMatchObject({
      position: POINT_POSITIONS.ON_GROUND_LINE,
      onFirstBisector: false,
      onSecondBisector: true,
    });
  });

  it('excludes values just outside epsilon', () => {
    expect(classifyPoint({ x: 0, y: 2 * DEFAULT_EPSILON, z: 2 * DEFAULT_EPSILON })).toMatchObject({
      position: POINT_POSITIONS.FIRST_QUADRANT,
      onHorizontalPlane: false,
      onVerticalPlane: false,
      onGroundLine: false,
    });
  });

  it('uses a custom epsilon for planes', () => {
    const point: Point3 = { x: 0, y: 0.001, z: 0.002 };

    expect(classifyPoint(point, 0.01).position).toBe(POINT_POSITIONS.ON_GROUND_LINE);
    expect(classifyPoint(point).position).toBe(POINT_POSITIONS.FIRST_QUADRANT);
  });

  it('uses a custom epsilon for bisectors', () => {
    const point: Point3 = { x: 0, y: 1, z: 1.0001 };

    expect(classifyPoint(point, 0.001).onFirstBisector).toBe(true);
    expect(classifyPoint(point).onFirstBisector).toBe(false);
  });
});
