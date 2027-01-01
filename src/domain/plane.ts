import { DEFAULT_EPSILON, type Point3 } from './point';

export type Plane3 = {
  point: Point3;
  normal: Point3; // n, not normalized
};

function isFiniteVector(vector: Point3): boolean {
  return Number.isFinite(vector.x) && Number.isFinite(vector.y) && Number.isFinite(vector.z);
}

export function createPlane(
  point: Point3,
  normal: Point3,
  epsilon = DEFAULT_EPSILON,
): Plane3 | null {
  if (!isFiniteVector(point) || !isFiniteVector(normal)) {
    return null;
  }

  if (Math.hypot(normal.x, normal.y, normal.z) <= epsilon) {
    return null;
  }

  return {
    point: { x: point.x, y: point.y, z: point.z },
    normal: { x: normal.x, y: normal.y, z: normal.z },
  };
}
