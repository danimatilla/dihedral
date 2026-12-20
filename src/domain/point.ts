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
