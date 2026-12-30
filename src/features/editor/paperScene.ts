import type { Document, EntityId, PointEntity } from '../../domain/document';
import {
  classifyLine,
  createLine,
  getLineTraces,
  LINE_KINDS,
  toPaperLine,
} from '../../domain/line';
import type { LineProjection } from '../../domain/line';
import { DEFAULT_EPSILON, toPaper } from '../../domain/point';
import type { PaperPoint } from '../../domain/point';
import { createSegment, getSegmentProjections } from '../../domain/segment';

export const PROJECTION_KINDS = {
  HORIZONTAL: 'horizontal',
  VERTICAL: 'vertical',
} as const;

export type ProjectionKind = (typeof PROJECTION_KINDS)[keyof typeof PROJECTION_KINDS];

export type SceneProjection = {
  key: string; // `${pointId}:${kind}`
  pointId: EntityId;
  kind: ProjectionKind;
  position: PaperPoint;
  label: string; // 'a' o 'a′'
};

export type SceneLine = {
  key: string; // `${lineId}:${kind}`
  lineId: EntityId;
  kind: ProjectionKind;
  label: string; // 'r' en horizontal, 'r′' (U+2032) en vertical
  baseLabel: string; // 'r'
  geometry: LineProjection;
  isProfile: boolean;
  pointIds: [EntityId, EntityId];
};

export type SceneSegment = {
  key: string; // `${segmentId}:${kind}`
  segmentId: EntityId;
  kind: ProjectionKind;
  start: PaperPoint;
  end: PaperPoint;
};

export type SceneTrace = {
  key: string; // `${lineId}:trace:${kind}`
  lineId: EntityId;
  kind: ProjectionKind;
  position: PaperPoint;
  label: string; // 'Hr' o 'Vr'
};

export type PaperScene = {
  projections: SceneProjection[];
  lines: SceneLine[];
  segments: SceneSegment[];
  traces: SceneTrace[];
};

export type SceneBounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

export type ClippedLineProjection =
  { start: PaperPoint; end: PaperPoint } | { position: PaperPoint };

const HORIZONTAL_FIRST: readonly ProjectionKind[] = [
  PROJECTION_KINDS.HORIZONTAL,
  PROJECTION_KINDS.VERTICAL,
];

const VERTICAL_FIRST: readonly ProjectionKind[] = [
  PROJECTION_KINDS.VERTICAL,
  PROJECTION_KINDS.HORIZONTAL,
];

export function pointLetter(index: number): string {
  if (!Number.isInteger(index) || index < 0) {
    throw new RangeError(`pointLetter index must be a non-negative integer: ${String(index)}`);
  }

  let n = index;
  let letters = '';
  while (n >= 0) {
    letters = String.fromCharCode(65 + (n % 26)) + letters;
    n = Math.floor(n / 26) - 1;
  }
  return letters;
}

export function lineLabel(index: number): string {
  if (!Number.isInteger(index) || index < 0) {
    throw new RangeError(`lineLabel index must be a non-negative integer: ${String(index)}`);
  }

  return pointLetter(17 + index).toLowerCase();
}

function buildLineEntries(
  document: Document,
  pointById: ReadonlyMap<EntityId, PointEntity>,
  lines: SceneLine[],
  traces: SceneTrace[],
): void {
  document.lines.forEach((entity, lineIndex) => {
    const pa = pointById.get(entity.pointIds[0]);
    const pb = pointById.get(entity.pointIds[1]);
    if (!pa || !pb) {
      return;
    }

    const line = createLine(pa, pb, DEFAULT_EPSILON);
    if (!line) {
      return;
    }

    const projections = toPaperLine(line, DEFAULT_EPSILON);
    const lineTraces = getLineTraces(line, DEFAULT_EPSILON);
    const baseLabel = lineLabel(lineIndex);
    const isProfile = classifyLine(line, DEFAULT_EPSILON).kind === LINE_KINDS.PROFILE;
    const kinds = isProfile ? VERTICAL_FIRST : HORIZONTAL_FIRST;

    for (const kind of kinds) {
      lines.push({
        key: `${entity.id}:${kind}`,
        lineId: entity.id,
        kind,
        label: kind === PROJECTION_KINDS.HORIZONTAL ? baseLabel : `${baseLabel}′`,
        baseLabel,
        geometry: projections[kind],
        isProfile,
        pointIds: [entity.pointIds[0], entity.pointIds[1]],
      });
    }

    for (const kind of HORIZONTAL_FIRST) {
      const trace = lineTraces[kind];
      if (trace.kind !== 'point') {
        continue;
      }
      const paper = toPaper(trace.point);
      traces.push({
        key: `${entity.id}:trace:${kind}`,
        lineId: entity.id,
        kind,
        position: kind === PROJECTION_KINDS.HORIZONTAL ? paper.horizontal : paper.vertical,
        label: kind === PROJECTION_KINDS.HORIZONTAL ? `H${baseLabel}` : `V${baseLabel}`,
      });
    }
  });
}

function buildSegmentEntries(
  document: Document,
  pointById: ReadonlyMap<EntityId, PointEntity>,
): SceneSegment[] {
  const segments: SceneSegment[] = [];

  for (const entity of document.segments) {
    const pa = pointById.get(entity.pointIds[0]);
    const pb = pointById.get(entity.pointIds[1]);
    if (!pa || !pb) {
      continue;
    }

    const segment = createSegment(pa, pb);
    if (!segment) {
      continue;
    }

    const projections = getSegmentProjections(segment);
    for (const kind of HORIZONTAL_FIRST) {
      segments.push({
        key: `${entity.id}:${kind}`,
        segmentId: entity.id,
        kind,
        start: projections[kind].start,
        end: projections[kind].end,
      });
    }
  }

  return segments;
}

export function buildPaperScene(document: Document): PaperScene {
  const projections: SceneProjection[] = [];

  document.points.forEach((point, index) => {
    const letter = pointLetter(index).toLowerCase();
    const paper = toPaper(point);

    projections.push({
      key: `${point.id}:${PROJECTION_KINDS.HORIZONTAL}`,
      pointId: point.id,
      kind: PROJECTION_KINDS.HORIZONTAL,
      position: paper.horizontal,
      label: letter,
    });

    projections.push({
      key: `${point.id}:${PROJECTION_KINDS.VERTICAL}`,
      pointId: point.id,
      kind: PROJECTION_KINDS.VERTICAL,
      position: paper.vertical,
      label: `${letter}′`,
    });
  });

  const pointById = new Map(document.points.map((point) => [point.id, point]));
  const lines: SceneLine[] = [];
  const traces: SceneTrace[] = [];
  buildLineEntries(document, pointById, lines, traces);

  return {
    projections,
    lines,
    segments: buildSegmentEntries(document, pointById),
    traces,
  };
}

export function getSceneBounds(scene: PaperScene): SceneBounds | null {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let hasPoints = false;

  const include = (position: PaperPoint): void => {
    hasPoints = true;
    if (position.x < minX) minX = position.x;
    if (position.x > maxX) maxX = position.x;
    if (position.y < minY) minY = position.y;
    if (position.y > maxY) maxY = position.y;
  };

  for (const projection of scene.projections) {
    include(projection.position);
  }
  for (const segment of scene.segments) {
    include(segment.start);
    include(segment.end);
  }
  for (const trace of scene.traces) {
    include(trace.position);
  }
  for (const line of scene.lines) {
    if (line.geometry.kind === 'point') {
      include(line.geometry.position);
    }
  }

  return hasPoints ? { minX, maxX, minY, maxY } : null;
}

export function clipLineProjectionToRect(
  projection: LineProjection,
  rect: SceneBounds,
): ClippedLineProjection | null {
  if (projection.kind === 'point') {
    return { position: projection.position };
  }

  const { through, direction } = projection;
  if (direction.x === 0 && direction.y === 0) {
    return null;
  }

  let t0 = -Infinity;
  let t1 = Infinity;
  const boundaries: ReadonlyArray<readonly [number, number]> = [
    [-direction.x, through.x - rect.minX],
    [direction.x, rect.maxX - through.x],
    [-direction.y, through.y - rect.minY],
    [direction.y, rect.maxY - through.y],
  ];

  for (const [p, q] of boundaries) {
    if (p === 0) {
      if (q < 0) {
        return null;
      }
      continue;
    }

    const r = q / p;
    if (p < 0) {
      t0 = Math.max(t0, r);
    } else {
      t1 = Math.min(t1, r);
    }
  }

  if (t0 > t1 || !Number.isFinite(t0) || !Number.isFinite(t1)) {
    return null;
  }

  return {
    start: { x: through.x + t0 * direction.x, y: through.y + t0 * direction.y },
    end: { x: through.x + t1 * direction.x, y: through.y + t1 * direction.y },
  };
}
