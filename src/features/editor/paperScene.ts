import type { Document, EntityId } from '../../domain/document';
import { toPaper } from '../../domain/point';
import type { PaperPoint } from '../../domain/point';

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

export type SceneBounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

export type PaperScene = {
  projections: SceneProjection[];
};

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

  return { projections };
}

export function getSceneBounds(scene: PaperScene): SceneBounds | null {
  if (scene.projections.length === 0) {
    return null;
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const projection of scene.projections) {
    const { x, y } = projection.position;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  return { minX, maxX, minY, maxY };
}
