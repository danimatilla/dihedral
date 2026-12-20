import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EPSILON,
  projectHorizontal,
  projectVertical,
  toPaper,
  type Point3,
} from './point';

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
