import { DEFAULT_EPSILON, type Point3 } from './point';

export const LINE_KINDS = {
  OBLIQUE: 'oblique',
  HORIZONTAL: 'horizontal',
  FRONTAL: 'frontal',
  PARALLEL_TO_GROUND_LINE: 'parallel-to-ground-line',
  PROFILE: 'profile',
  VERTICAL: 'vertical',
  PERPENDICULAR_TO_VERTICAL_PLANE: 'perpendicular-to-vertical-plane',
} as const;

export type LineKind = (typeof LINE_KINDS)[keyof typeof LINE_KINDS];

export type Line3 = {
  through: Point3;
  direction: Point3; // b - a, not normalized
};

function isFinitePoint(point: Point3): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z);
}

export function createLine(a: Point3, b: Point3, epsilon = DEFAULT_EPSILON): Line3 | null {
  if (!isFinitePoint(a) || !isFinitePoint(b)) {
    return null;
  }

  const direction = {
    x: b.x - a.x,
    y: b.y - a.y,
    z: b.z - a.z,
  };
  const length = Math.hypot(direction.x, direction.y, direction.z);

  if (length <= epsilon) {
    return null;
  }

  return {
    through: { x: a.x, y: a.y, z: a.z },
    direction,
  };
}
