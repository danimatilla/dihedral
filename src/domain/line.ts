import { DEFAULT_EPSILON, type PaperPoint, type Point3 } from './point';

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

export const LINE_PROJECTION_KINDS = {
  LINE: 'line',
  POINT: 'point',
} as const;

export type LineProjectionKind =
  (typeof LINE_PROJECTION_KINDS)[keyof typeof LINE_PROJECTION_KINDS];

export type Line3 = {
  through: Point3;
  direction: Point3; // b - a, not normalized
};

export type LineProjection =
  | { kind: 'line'; through: PaperPoint; direction: PaperPoint }
  | { kind: 'point'; position: PaperPoint };

export type LineProjections = {
  horizontal: LineProjection;
  vertical: LineProjection;
};

function isFinitePoint(point: Point3): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z);
}

function getUnitDirection(line: Line3): Point3 {
  const length = Math.hypot(line.direction.x, line.direction.y, line.direction.z);
  return {
    x: line.direction.x / length,
    y: line.direction.y / length,
    z: line.direction.z / length,
  };
}

function isNearZero(value: number, epsilon: number): boolean {
  return Math.abs(value) <= epsilon;
}

function normalizeZero(value: number): number {
  return Object.is(value, -0) ? 0 : value;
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

export function toPaperLine(line: Line3, epsilon = DEFAULT_EPSILON): LineProjections {
  const unit = getUnitDirection(line);

  const horizontal: LineProjection =
    isNearZero(unit.x, epsilon) && isNearZero(unit.y, epsilon)
      ? { kind: 'point', position: { x: line.through.x, y: line.through.y } }
      : {
          kind: 'line',
          through: { x: line.through.x, y: line.through.y },
          direction: { x: line.direction.x, y: line.direction.y },
        };

  const vertical: LineProjection =
    isNearZero(unit.x, epsilon) && isNearZero(unit.z, epsilon)
      ? { kind: 'point', position: { x: line.through.x, y: normalizeZero(-line.through.z) } }
      : {
          kind: 'line',
          through: { x: line.through.x, y: normalizeZero(-line.through.z) },
          direction: { x: line.direction.x, y: normalizeZero(-line.direction.z) },
        };

  return { horizontal, vertical };
}
