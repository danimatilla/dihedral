export const DEFAULT_EPSILON = 1e-9;

export type Point3 = { x: number; y: number; z: number };

export type PaperPoint = { x: number; y: number };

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
