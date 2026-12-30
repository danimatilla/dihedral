import { describe, expect, it } from 'vitest';
import { parseDocument } from '../../../domain/document-schema';
import { toPaper } from '../../../domain/point';
import { EXAMPLE_DOCUMENT } from '../../../features/editor/exampleDocument';
import { buildPaperScene, getSceneBounds, pointLetter } from '../../../features/editor/paperScene';

describe('exampleDocument', () => {
  it('is a valid v3 document', () => {
    expect(parseDocument(EXAMPLE_DOCUMENT)).toEqual({
      ok: true,
      value: EXAMPLE_DOCUMENT,
    });
  });

  it('contains the expected 7 points and no dependencies', () => {
    expect(EXAMPLE_DOCUMENT.schemaVersion).toBe(3);
    expect(EXAMPLE_DOCUMENT.points).toHaveLength(7);
    expect(EXAMPLE_DOCUMENT.lines).toEqual([]);
    expect(EXAMPLE_DOCUMENT.segments).toEqual([]);
    expect(EXAMPLE_DOCUMENT.dependencies).toEqual([]);
    expect(EXAMPLE_DOCUMENT.points.map((point) => point.id)).toEqual([
      'point-a',
      'point-b',
      'point-c',
      'point-d',
      'point-e',
      'point-f',
      'point-g',
    ]);
  });
});

describe('pointLetter', () => {
  it('maps indices to alphabetical labels', () => {
    expect(pointLetter(0)).toBe('A');
    expect(pointLetter(25)).toBe('Z');
    expect(pointLetter(26)).toBe('AA');
    expect(pointLetter(702)).toBe('AAA');
  });

  it('rejects negative and non-integer indices', () => {
    expect(() => pointLetter(-1)).toThrow(RangeError);
    expect(() => pointLetter(1.5)).toThrow(RangeError);
  });
});

describe('buildPaperScene', () => {
  it('builds 14 projections in point order with horizontal before vertical', () => {
    const scene = buildPaperScene(EXAMPLE_DOCUMENT);

    expect(scene.projections).toHaveLength(14);
    expect(scene.projections.map((projection) => projection.key)).toEqual([
      'point-a:horizontal',
      'point-a:vertical',
      'point-b:horizontal',
      'point-b:vertical',
      'point-c:horizontal',
      'point-c:vertical',
      'point-d:horizontal',
      'point-d:vertical',
      'point-e:horizontal',
      'point-e:vertical',
      'point-f:horizontal',
      'point-f:vertical',
      'point-g:horizontal',
      'point-g:vertical',
    ]);
  });

  it('derives labels from point order, not ids', () => {
    const scene = buildPaperScene(EXAMPLE_DOCUMENT);

    expect(scene.projections.map((projection) => projection.label)).toEqual([
      'a',
      'a′',
      'b',
      'b′',
      'c',
      'c′',
      'd',
      'd′',
      'e',
      'e′',
      'f',
      'f′',
      'g',
      'g′',
    ]);
    expect(scene.projections.every((projection) => !projection.label.includes('point-'))).toBe(
      true,
    );
  });

  it('uses toPaper positions for each projection', () => {
    const scene = buildPaperScene(EXAMPLE_DOCUMENT);

    for (const point of EXAMPLE_DOCUMENT.points) {
      const paper = toPaper(point);
      const horizontal = scene.projections.find(
        (projection) => projection.pointId === point.id && projection.kind === 'horizontal',
      );
      const vertical = scene.projections.find(
        (projection) => projection.pointId === point.id && projection.kind === 'vertical',
      );

      expect(horizontal?.position).toEqual(paper.horizontal);
      expect(vertical?.position).toEqual(paper.vertical);
    }
  });

  it('returns an empty scene for an empty document', () => {
    expect(
      buildPaperScene({
        schemaVersion: 3,
        points: [],
        lines: [],
        segments: [],
        dependencies: [],
      }),
    ).toEqual({ projections: [] });
  });
});

describe('getSceneBounds', () => {
  it('returns bounds for the example scene', () => {
    const bounds = getSceneBounds(buildPaperScene(EXAMPLE_DOCUMENT));

    expect(bounds).toEqual({
      minX: -4,
      maxX: 4,
      minY: -3,
      maxY: 3,
    });
  });

  it('returns null for an empty scene', () => {
    expect(getSceneBounds({ projections: [] })).toBeNull();
  });
});
