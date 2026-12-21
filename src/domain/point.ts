export const DEFAULT_EPSILON = 1e-9;

export type Point3 = { x: number; y: number; z: number };

export type PaperPoint = { x: number; y: number };

export type PointPosition =
  | 'first-quadrant'
  | 'second-quadrant'
  | 'third-quadrant'
  | 'fourth-quadrant'
  | 'on-horizontal-plane'
  | 'on-vertical-plane'
  | 'on-ground-line';

export type PointClassification = {
  position: PointPosition;
  onHorizontalPlane: boolean;
  onVerticalPlane: boolean;
  onGroundLine: boolean;
  onFirstBisector: boolean;
  onSecondBisector: boolean;
};

export type PointProjections = {
  horizontal: PaperPoint;
  vertical: PaperPoint;
};

export function projectHorizontal(point: Point3): PaperPoint {
  return { x: point.x, y: point.y };
}

export function projectVertical(point: Point3): PaperPoint {
  return { x: point.x, y: -point.z };
}

export function toPaper(point: Point3): PointProjections {
  return {
    horizontal: projectHorizontal(point),
    vertical: projectVertical(point),
  };
}

export function fromPaper(
  horizontal: PaperPoint,
  vertical: PaperPoint,
  epsilon = DEFAULT_EPSILON,
): Point3 | null {
  const coordinates = [horizontal.x, horizontal.y, vertical.x, vertical.y];
  if (!coordinates.every(Number.isFinite)) {
    return null;
  }
  if (Math.abs(horizontal.x - vertical.x) > epsilon) {
    return null;
  }
  return { x: horizontal.x, y: horizontal.y, z: -vertical.y };
}

export function withHorizontalProjection(point: Point3, horizontal: PaperPoint): Point3 {
  return { x: horizontal.x, y: horizontal.y, z: point.z };
}

export function withVerticalProjection(point: Point3, vertical: PaperPoint): Point3 {
  return { x: vertical.x, y: point.y, z: -vertical.y };
}

export function classifyPoint(point: Point3, epsilon = DEFAULT_EPSILON): PointClassification {
  const onHorizontalPlane = Math.abs(point.z) <= epsilon;
  const onVerticalPlane = Math.abs(point.y) <= epsilon;
  const onGroundLine = onHorizontalPlane && onVerticalPlane;

  let position: PointPosition;
  if (onGroundLine) {
    position = 'on-ground-line';
  } else if (onHorizontalPlane) {
    position = 'on-horizontal-plane';
  } else if (onVerticalPlane) {
    position = 'on-vertical-plane';
  } else if (point.y > epsilon && point.z > epsilon) {
    position = 'first-quadrant';
  } else if (point.y < -epsilon && point.z > epsilon) {
    position = 'second-quadrant';
  } else if (point.y < -epsilon && point.z < -epsilon) {
    position = 'third-quadrant';
  } else {
    position = 'fourth-quadrant';
  }

  return {
    position,
    onHorizontalPlane,
    onVerticalPlane,
    onGroundLine,
    onFirstBisector: Math.abs(point.y - point.z) <= epsilon,
    onSecondBisector: Math.abs(point.y + point.z) <= epsilon,
  };
}
