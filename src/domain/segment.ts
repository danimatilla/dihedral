import type { PaperPoint, Point3 } from './point';

export type Segment3 = {
  start: Point3;
  end: Point3;
};

export type SegmentProjection = {
  start: PaperPoint;
  end: PaperPoint;
};

export type SegmentProjections = {
  horizontal: SegmentProjection;
  vertical: SegmentProjection;
};

function isFinitePoint(point: Point3): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y) && Number.isFinite(point.z);
}

export function createSegment(start: Point3, end: Point3): Segment3 | null {
  if (!isFinitePoint(start) || !isFinitePoint(end)) {
    return null;
  }

  return {
    start: { x: start.x, y: start.y, z: start.z },
    end: { x: end.x, y: end.y, z: end.z },
  };
}

export function getSegmentProjections(segment: Segment3): SegmentProjections {
  return {
    horizontal: {
      start: { x: segment.start.x, y: segment.start.y },
      end: { x: segment.end.x, y: segment.end.y },
    },
    vertical: {
      start: { x: segment.start.x, y: -segment.start.z },
      end: { x: segment.end.x, y: -segment.end.z },
    },
  };
}

export function getSegmentLength(segment: Segment3): number {
  return Math.hypot(
    segment.end.x - segment.start.x,
    segment.end.y - segment.start.y,
    segment.end.z - segment.start.z,
  );
}
