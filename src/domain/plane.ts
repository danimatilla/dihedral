import { DEFAULT_EPSILON, type Point3 } from './point';
import type { Line3 } from './line';

export type Plane3 = {
  point: Point3;
  normal: Point3; // n, not normalized
};

function isFiniteVector(vector: Point3): boolean {
  return Number.isFinite(vector.x) && Number.isFinite(vector.y) && Number.isFinite(vector.z);
}

function getLength(vector: Point3): number {
  return Math.hypot(vector.x, vector.y, vector.z);
}

function getUnit(vector: Point3): Point3 {
  const length = getLength(vector);
  return {
    x: vector.x / length,
    y: vector.y / length,
    z: vector.z / length,
  };
}

function subtract(a: Point3, b: Point3): Point3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function dot(a: Point3, b: Point3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Point3, b: Point3): Point3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function isValidLine(line: Line3, epsilon: number): boolean {
  return (
    isFiniteVector(line.through) &&
    isFiniteVector(line.direction) &&
    getLength(line.direction) > epsilon
  );
}

export function createPlane(
  point: Point3,
  normal: Point3,
  epsilon = DEFAULT_EPSILON,
): Plane3 | null {
  if (!isFiniteVector(point) || !isFiniteVector(normal)) {
    return null;
  }

  if (getLength(normal) <= epsilon) {
    return null;
  }

  return {
    point: { x: point.x, y: point.y, z: point.z },
    normal: { x: normal.x, y: normal.y, z: normal.z },
  };
}

export function createPlaneFromThreePoints(
  a: Point3,
  b: Point3,
  c: Point3,
  epsilon = DEFAULT_EPSILON,
): Plane3 | null {
  if (!isFiniteVector(a) || !isFiniteVector(b) || !isFiniteVector(c)) {
    return null;
  }

  const ab = subtract(b, a);
  const ac = subtract(c, a);
  if (getLength(ab) <= epsilon || getLength(ac) <= epsilon) {
    return null;
  }

  const normal = cross(getUnit(ab), getUnit(ac));
  if (getLength(normal) <= epsilon) {
    return null;
  }

  return createPlane(a, normal, epsilon);
}

export function createPlaneFromPointAndLine(
  point: Point3,
  line: Line3,
  epsilon = DEFAULT_EPSILON,
): Plane3 | null {
  if (!isFiniteVector(point) || !isValidLine(line, epsilon)) {
    return null;
  }

  const normal = cross(getUnit(line.direction), subtract(point, line.through));
  if (getLength(normal) <= epsilon) {
    return null;
  }

  return createPlane(line.through, normal, epsilon);
}

export function createPlaneFromTwoLines(
  first: Line3,
  second: Line3,
  epsilon = DEFAULT_EPSILON,
): Plane3 | null {
  if (!isValidLine(first, epsilon) || !isValidLine(second, epsilon)) {
    return null;
  }

  const directionFirst = getUnit(first.direction);
  const directionSecond = getUnit(second.direction);
  const crossDir = cross(directionFirst, directionSecond);
  const sin = getLength(crossDir);
  const offset = subtract(second.through, first.through);

  if (sin > epsilon) {
    const unitCross = { x: crossDir.x / sin, y: crossDir.y / sin, z: crossDir.z / sin };
    if (Math.abs(dot(offset, unitCross)) > epsilon) {
      return null;
    }
    return createPlane(first.through, crossDir, epsilon);
  }

  const normal = cross(directionFirst, offset);
  if (getLength(normal) <= epsilon) {
    return null;
  }

  return createPlane(first.through, normal, epsilon);
}
