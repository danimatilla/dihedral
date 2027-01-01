import { DEFAULT_EPSILON, type PaperPoint, type Point3 } from './point';
import type { Line3 } from './line';

export const PLANE_KINDS = {
  OBLIQUE: 'oblique',
  PARALLEL_TO_HORIZONTAL_PLANE: 'parallel-to-horizontal-plane',
  PARALLEL_TO_VERTICAL_PLANE: 'parallel-to-vertical-plane',
  PERPENDICULAR_TO_HORIZONTAL_PLANE: 'perpendicular-to-horizontal-plane',
  PERPENDICULAR_TO_VERTICAL_PLANE: 'perpendicular-to-vertical-plane',
  PROFILE: 'profile',
  PARALLEL_TO_GROUND_LINE: 'parallel-to-ground-line',
  CONTAINS_GROUND_LINE: 'contains-ground-line',
} as const;

export type PlaneKind = (typeof PLANE_KINDS)[keyof typeof PLANE_KINDS];

export const PLANE_TRACE_KINDS = {
  LINE: 'line',
  NONE: 'none',
  CONTAINED: 'contained',
} as const;

export type PlaneTraceKind = (typeof PLANE_TRACE_KINDS)[keyof typeof PLANE_TRACE_KINDS];

export type Plane3 = {
  point: Point3;
  normal: Point3; // n, not normalized
};

export type PlaneTrace =
  | { kind: 'line'; through: PaperPoint; direction: PaperPoint }
  | { kind: 'none' }
  | { kind: 'contained' };

export type PlaneTraces = {
  horizontal: PlaneTrace; // P, intersection with PH abatido a (x, y)
  vertical: PlaneTrace; // P′, intersection with PV en (x, -z)
};

export type PlaneClassification = {
  kind: PlaneKind;
  onHorizontalPlane: boolean;
  onVerticalPlane: boolean;
  containsGroundLine: boolean;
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

function isFinitePaperPoint(point: PaperPoint): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}

function isValidTrace(trace: PlaneTrace, epsilon: number): boolean {
  if (trace.kind !== 'line') {
    return true;
  }
  return (
    isFinitePaperPoint(trace.through) &&
    isFinitePaperPoint(trace.direction) &&
    Math.hypot(trace.direction.x, trace.direction.y) > epsilon
  );
}

function getUnitNormal(plane: Plane3): Point3 {
  return getUnit(plane.normal);
}

function getSignedOffset(plane: Plane3): number {
  return dot(getUnitNormal(plane), plane.point);
}

function normalizeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
}

function getIntersectionWithGroundLine(
  trace: Extract<PlaneTrace, { kind: 'line' }>,
  epsilon: number,
): number | null {
  if (Math.abs(trace.direction.y) <= epsilon) {
    return null;
  }
  return trace.through.x - (trace.through.y * trace.direction.x) / trace.direction.y;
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

export function getPlaneTraces(plane: Plane3, epsilon = DEFAULT_EPSILON): PlaneTraces {
  const { x: ux, y: uy, z: uz } = getUnitNormal(plane);
  const delta = getSignedOffset(plane);

  let horizontal: PlaneTrace;
  if (Math.abs(ux) <= epsilon && Math.abs(uy) <= epsilon) {
    horizontal = Math.abs(delta) <= epsilon ? { kind: 'contained' } : { kind: 'none' };
  } else {
    horizontal = {
      kind: 'line',
      direction: { x: normalizeZero(-uy), y: normalizeZero(ux) },
      through:
        Math.abs(uy) > epsilon
          ? { x: 0, y: normalizeZero(delta / uy) }
          : { x: normalizeZero(delta / ux), y: 0 },
    };
  }

  let vertical: PlaneTrace;
  if (Math.abs(ux) <= epsilon && Math.abs(uz) <= epsilon) {
    vertical = Math.abs(delta) <= epsilon ? { kind: 'contained' } : { kind: 'none' };
  } else {
    vertical = {
      kind: 'line',
      direction: { x: normalizeZero(uz), y: normalizeZero(ux) },
      through:
        Math.abs(ux) > epsilon
          ? { x: normalizeZero(delta / ux), y: 0 }
          : { x: 0, y: normalizeZero(-delta / uz) },
    };
  }

  return { horizontal, vertical };
}

export function createPlaneFromTraces(
  horizontal: PlaneTrace,
  vertical: PlaneTrace,
  epsilon = DEFAULT_EPSILON,
): Plane3 | null {
  if (!isValidTrace(horizontal, epsilon) || !isValidTrace(vertical, epsilon)) {
    return null;
  }

  if (horizontal.kind === 'contained' || vertical.kind === 'contained') {
    return null;
  }

  if (horizontal.kind === 'none' && vertical.kind === 'none') {
    return null;
  }

  if (horizontal.kind === 'none') {
    if (vertical.kind !== 'line' || Math.abs(vertical.direction.y) > epsilon) {
      return null;
    }
    return createPlane({ x: 0, y: 0, z: -vertical.through.y }, { x: 0, y: 0, z: 1 }, epsilon);
  }

  if (vertical.kind === 'none') {
    if (Math.abs(horizontal.direction.y) > epsilon) {
      return null;
    }
    return createPlane({ x: 0, y: horizontal.through.y, z: 0 }, { x: 0, y: 1, z: 0 }, epsilon);
  }

  const xHorizontal = getIntersectionWithGroundLine(horizontal, epsilon);
  const xVertical = getIntersectionWithGroundLine(vertical, epsilon);

  if (xHorizontal === null && xVertical === null) {
    const yH = horizontal.through.y;
    const zV = -vertical.through.y;
    if (Math.abs(yH) <= epsilon && Math.abs(zV) <= epsilon) {
      return null;
    }
    return createPlane({ x: 0, y: yH, z: 0 }, { x: 0, y: zV, z: yH }, epsilon);
  }

  if (xHorizontal === null || xVertical === null) {
    return null;
  }

  if (Math.abs(xHorizontal - xVertical) > epsilon) {
    return null;
  }

  const dh = { x: horizontal.direction.x, y: horizontal.direction.y, z: 0 };
  const dv = { x: vertical.direction.x, y: 0, z: -vertical.direction.y };
  const normal = cross(getUnit(dh), getUnit(dv));
  if (getLength(normal) <= epsilon) {
    return null;
  }

  return createPlane({ x: (xHorizontal + xVertical) / 2, y: 0, z: 0 }, normal, epsilon);
}

export function classifyPlane(plane: Plane3, epsilon = DEFAULT_EPSILON): PlaneClassification {
  const u = getUnitNormal(plane);
  const delta = getSignedOffset(plane);
  const xZero = Math.abs(u.x) <= epsilon;
  const yZero = Math.abs(u.y) <= epsilon;
  const zZero = Math.abs(u.z) <= epsilon;
  const nearOrigin = Math.abs(delta) <= epsilon;

  let kind: PlaneKind;
  if (xZero && yZero) {
    kind = PLANE_KINDS.PARALLEL_TO_HORIZONTAL_PLANE;
  } else if (xZero && zZero) {
    kind = PLANE_KINDS.PARALLEL_TO_VERTICAL_PLANE;
  } else if (!xZero && yZero && zZero) {
    kind = PLANE_KINDS.PROFILE;
  } else if (xZero && nearOrigin) {
    kind = PLANE_KINDS.CONTAINS_GROUND_LINE;
  } else if (xZero) {
    kind = PLANE_KINDS.PARALLEL_TO_GROUND_LINE;
  } else if (zZero) {
    kind = PLANE_KINDS.PERPENDICULAR_TO_HORIZONTAL_PLANE;
  } else if (yZero) {
    kind = PLANE_KINDS.PERPENDICULAR_TO_VERTICAL_PLANE;
  } else {
    kind = PLANE_KINDS.OBLIQUE;
  }

  return {
    kind,
    onHorizontalPlane: xZero && yZero && nearOrigin,
    onVerticalPlane: xZero && zZero && nearOrigin,
    containsGroundLine: xZero && nearOrigin,
  };
}

export function isPointOnPlane(point: Point3, plane: Plane3, epsilon = DEFAULT_EPSILON): boolean {
  return Math.abs(dot(getUnitNormal(plane), subtract(point, plane.point))) <= epsilon;
}

export function isLineParallelToPlane(
  line: Line3,
  plane: Plane3,
  epsilon = DEFAULT_EPSILON,
): boolean {
  return Math.abs(dot(getUnitNormal(plane), getUnit(line.direction))) <= epsilon;
}

export function isLineOnPlane(line: Line3, plane: Plane3, epsilon = DEFAULT_EPSILON): boolean {
  return (
    isPointOnPlane(line.through, plane, epsilon) && isLineParallelToPlane(line, plane, epsilon)
  );
}

export function isPlaneParallelToPlane(
  first: Plane3,
  second: Plane3,
  epsilon = DEFAULT_EPSILON,
): boolean {
  return getLength(cross(getUnitNormal(first), getUnitNormal(second))) <= epsilon;
}
