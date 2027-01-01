import { describe, expect, it } from 'vitest';
import { parseDocument } from '../../../domain/document-schema';
import { toPaper } from '../../../domain/point';
import type { PaperPoint } from '../../../domain/point';
import { classifyLine, createLine, getLineTraces, toPaperLine } from '../../../domain/line';
import type { LineTrace } from '../../../domain/line';
import { DEFAULT_EPSILON } from '../../../domain/point';
import { createEmptyDocument } from '../../../domain/document';
import type { Document, LineEntity } from '../../../domain/document';
import { EXAMPLE_DOCUMENT } from '../../../features/editor/exampleDocument';
import { applyDragPreview } from '../../../features/editor/documentStore';
import {
  buildPaperScene,
  clipLineProjectionToRect,
  getSceneBounds,
  lineLabel,
  pointLetter,
  PROJECTION_KINDS,
} from '../../../features/editor/paperScene';
import type { PaperScene, ProjectionKind, SceneLine } from '../../../features/editor/paperScene';

function docWith(input: {
  points: Document['points'];
  lines?: LineEntity[];
  segments?: Document['segments'];
}): Document {
  return {
    ...createEmptyDocument(),
    points: input.points,
    lines: input.lines ?? [],
    segments: input.segments ?? [],
  };
}

function makeLineEntity(id: string, first: string, second: string): LineEntity {
  return { id, pointIds: [first, second] };
}

function findSceneLine(scene: PaperScene, lineId: string, kind: ProjectionKind): SceneLine {
  const found = scene.lines.find((item) => item.lineId === lineId && item.kind === kind);
  if (!found) {
    throw new Error(`SceneLine not found: ${lineId} (${kind})`);
  }
  return found;
}

function tracePositionOf(trace: LineTrace, kind: ProjectionKind): PaperPoint {
  if (trace.kind !== 'point') {
    throw new Error('Expected point trace');
  }
  const paper = toPaper(trace.point);
  return kind === PROJECTION_KINDS.HORIZONTAL ? paper.horizontal : paper.vertical;
}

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

describe('lineLabel', () => {
  it('maps line indices starting at r in lowercase', () => {
    expect(lineLabel(0)).toBe('r');
    expect(lineLabel(1)).toBe('s');
    expect(lineLabel(8)).toBe('z');
    expect(lineLabel(9)).toBe('aa');
    expect(lineLabel(10)).toBe('ab');
  });

  it('throws RangeError for negative or non-integer indices', () => {
    expect(() => lineLabel(-1)).toThrow(RangeError);
    expect(() => lineLabel(1.5)).toThrow(RangeError);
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
    expect(scene.lines).toEqual([]);
    expect(scene.segments).toEqual([]);
    expect(scene.traces).toEqual([]);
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
    expect(buildPaperScene(createEmptyDocument())).toEqual({
      projections: [],
      lines: [],
      segments: [],
      traces: [],
    });
  });

  it('emits oblique line horizontal then vertical with r and r′ (U+2032) labels', () => {
    const pa = { id: 'a', x: 1, y: 2, z: 3 };
    const pb = { id: 'b', x: 5, y: -1, z: -2 };
    const entity = makeLineEntity('l-oblique', 'a', 'b');
    const scene = buildPaperScene(
      docWith({
        points: [pa, pb],
        lines: [entity],
      }),
    );

    expect(scene.lines.map((item) => item.kind)).toEqual(['horizontal', 'vertical']);
    expect(scene.lines.map((item) => item.key)).toEqual([
      'l-oblique:horizontal',
      'l-oblique:vertical',
    ]);
    expect(scene.lines.map((item) => item.label)).toEqual(['r', 'r′']);
    expect(scene.lines[1]?.label.charCodeAt(1)).toBe(0x2032);

    const geometry = toPaperLine(createLine(pa, pb, DEFAULT_EPSILON)!, DEFAULT_EPSILON);
    for (const item of scene.lines) {
      expect(item.lineId).toBe('l-oblique');
      expect(item.baseLabel).toBe('r');
      expect(item.isProfile).toBe(false);
      expect(item.pointIds).toEqual(['a', 'b']);
      expect(item.pointIds).not.toBe(entity.pointIds);
      expect(item.geometry).toEqual(geometry[item.kind]);
      expect(item.geometry.kind).toBe('line');
    }
  });

  it('emits profile line vertical first and horizontal second, both isProfile and sharing paper x', () => {
    const pa = { id: 'a', x: 3, y: 1, z: 4 };
    const pb = { id: 'b', x: 3, y: 5, z: -2 };
    const line = createLine(pa, pb, DEFAULT_EPSILON)!;
    expect(classifyLine(line, DEFAULT_EPSILON).kind).toBe('profile');

    const scene = buildPaperScene(
      docWith({
        points: [pa, pb],
        lines: [makeLineEntity('l-profile', 'a', 'b')],
      }),
    );

    expect(scene.lines.map((item) => item.kind)).toEqual(['vertical', 'horizontal']);
    expect(scene.lines.map((item) => item.label)).toEqual(['r′', 'r']);
    expect(scene.lines.map((item) => item.baseLabel)).toEqual(['r', 'r']);
    expect(scene.lines.every((item) => item.isProfile)).toBe(true);

    const geometry = toPaperLine(line, DEFAULT_EPSILON);
    expect(scene.lines[0]?.geometry).toEqual(geometry.vertical);
    expect(scene.lines[1]?.geometry).toEqual(geometry.horizontal);
    expect(geometry.vertical.kind === 'line' && geometry.horizontal.kind === 'line').toBe(true);
  });

  it('emits SceneLine with point geometry when a projection collapses to a point', () => {
    const scene = buildPaperScene(
      docWith({
        points: [
          { id: 'a', x: 3, y: 1, z: 4 },
          { id: 'b', x: 3, y: -2, z: 4 },
          { id: 'c', x: -1, y: 5, z: 0 },
          { id: 'd', x: -1, y: 5, z: 6 },
        ],
        lines: [makeLineEntity('l-perp-pv', 'a', 'b'), makeLineEntity('l-perp-ph', 'c', 'd')],
      }),
    );

    const perpPvVertical = findSceneLine(scene, 'l-perp-pv', 'vertical');
    expect(perpPvVertical.geometry).toEqual({ kind: 'point', position: { x: 3, y: -4 } });
    expect(perpPvVertical.isProfile).toBe(false);
    expect(findSceneLine(scene, 'l-perp-pv', 'horizontal').geometry.kind).toBe('line');

    const perpPhHorizontal = findSceneLine(scene, 'l-perp-ph', 'horizontal');
    expect(perpPhHorizontal.geometry).toEqual({ kind: 'point', position: { x: -1, y: 5 } });
    expect(findSceneLine(scene, 'l-perp-ph', 'vertical').geometry.kind).toBe('line');
  });

  it('numbers lines r, s, … from their index in document.lines regardless of ids', () => {
    const scene = buildPaperScene(
      docWith({
        points: [
          { id: 'p1', x: 0, y: 1, z: 1 },
          { id: 'p2', x: 1, y: 2, z: 2 },
          { id: 'p3', x: 10, y: 1, z: 1 },
          { id: 'p4', x: 11, y: 3, z: 2 },
          { id: 'p5', x: 20, y: 1, z: 1 },
          { id: 'p6', x: 21, y: 4, z: 3 },
        ],
        lines: [
          makeLineEntity('z-id', 'p1', 'p2'),
          makeLineEntity('a-id', 'p3', 'p4'),
          makeLineEntity('m-id', 'p5', 'p6'),
        ],
      }),
    );

    expect(scene.lines.map((item) => item.baseLabel)).toEqual(['r', 'r', 's', 's', 't', 't']);
  });

  it('emits segment projections horizontal then vertical with toPaper endpoints', () => {
    const p1 = { id: 'p1', x: 1, y: 2, z: 3 };
    const p2 = { id: 'p2', x: -4, y: 5, z: -6 };
    const paper1 = toPaper(p1);
    const paper2 = toPaper(p2);
    const scene = buildPaperScene(
      docWith({
        points: [p1, p2],
        segments: [{ id: 's-main', pointIds: ['p1', 'p2'] }],
      }),
    );

    expect(scene.segments).toEqual([
      {
        key: 's-main:horizontal',
        segmentId: 's-main',
        kind: 'horizontal',
        start: paper1.horizontal,
        end: paper2.horizontal,
      },
      {
        key: 's-main:vertical',
        segmentId: 's-main',
        kind: 'vertical',
        start: paper1.vertical,
        end: paper2.vertical,
      },
    ]);
  });

  it('omits unresolved segments without throwing and keeps zero-length segments', () => {
    const scene = buildPaperScene(
      docWith({
        points: [{ id: 'p1', x: 1, y: 2, z: 3 }],
        lines: [makeLineEntity('l-missing', 'p1', 'ghost')],
        segments: [
          { id: 's-missing', pointIds: ['p1', 'ghost'] },
          { id: 's-zero', pointIds: ['p1', 'p1'] },
        ],
      }),
    );

    expect(scene.lines).toEqual([]);
    expect(scene.traces).toEqual([]);
    expect(scene.segments.map((item) => item.key)).toEqual([
      's-zero:horizontal',
      's-zero:vertical',
    ]);
    expect(scene.segments[0]?.start).toEqual(scene.segments[0]?.end);
  });

  it('emits only point traces with Hr/Vr labels and positions, omitting none and contained', () => {
    const points = [
      { id: 'o1', x: 1, y: -3, z: 2 },
      { id: 'o2', x: 5, y: 5, z: -2 },
      { id: 'ph1', x: 0, y: -2, z: 2 },
      { id: 'ph2', x: 4, y: 2, z: 2 },
      { id: 'lt1', x: 0, y: 1, z: 2 },
      { id: 'lt2', x: 4, y: 1, z: 2 },
      { id: 'pv1', x: 0, y: 3, z: -2 },
      { id: 'pv2', x: 4, y: 3, z: 2 },
      { id: 'ch1', x: 0, y: -2, z: 0 },
      { id: 'ch2', x: 4, y: 2, z: 0 },
      { id: 'cv1', x: 0, y: 0, z: -2 },
      { id: 'cv2', x: 4, y: 0, z: 2 },
      { id: 'ltg1', x: 0, y: 0, z: 0 },
      { id: 'ltg2', x: 4, y: 0, z: 0 },
    ];
    const lineSpecs: Array<[string, string, string]> = [
      ['l-oblique', 'o1', 'o2'],
      ['l-parallel-ph', 'ph1', 'ph2'],
      ['l-parallel-lt', 'lt1', 'lt2'],
      ['l-parallel-pv', 'pv1', 'pv2'],
      ['l-contained-ph', 'ch1', 'ch2'],
      ['l-contained-pv', 'cv1', 'cv2'],
      ['l-on-lt', 'ltg1', 'ltg2'],
    ];
    const document = docWith({
      points,
      lines: lineSpecs.map(([id, first, second]) => makeLineEntity(id, first, second)),
    });
    const scene = buildPaperScene(document);

    for (const [lineId, firstId, secondId] of lineSpecs) {
      const pa = points.find((point) => point.id === firstId)!;
      const pb = points.find((point) => point.id === secondId)!;
      const line = createLine(pa, pb, DEFAULT_EPSILON)!;
      const lineTraces = getLineTraces(line, DEFAULT_EPSILON);
      const expectedTraces = (['horizontal', 'vertical'] as const)
        .filter((kind) => lineTraces[kind].kind === 'point')
        .map((kind) => ({
          kind,
          position: tracePositionOf(lineTraces[kind], kind),
          label:
            kind === PROJECTION_KINDS.HORIZONTAL
              ? `H${scene.lines.find((item) => item.lineId === lineId)?.baseLabel}`
              : `V${scene.lines.find((item) => item.lineId === lineId)?.baseLabel}`,
        }));

      expect(
        scene.traces
          .filter((trace) => trace.lineId === lineId)
          .map((trace) => ({
            key: trace.key,
            kind: trace.kind,
            position: trace.position,
            label: trace.label,
          })),
      ).toEqual(
        expectedTraces.map((trace) => ({
          key: `${lineId}:trace:${trace.kind}`,
          kind: trace.kind,
          position: trace.position,
          label: trace.label,
        })),
      );
    }

    expect(scene.traces.map((trace) => trace.label)).toEqual(['Hr', 'Vr', 'Vs', 'Hu', 'Vv', 'Hw']);
    expect(scene.traces[0]?.position).toEqual({ x: 3, y: 1 });
    expect(scene.traces[1]?.position).toEqual({ x: 2.5, y: -0.5 });
    expect(scene.traces[2]?.position).toEqual({ x: 2, y: -2 });
    expect(scene.traces[3]?.position).toEqual({ x: 2, y: 3 });
  });

  it('orders traces horizontal then vertical inside each line even for profile lines', () => {
    const scene = buildPaperScene(
      docWith({
        points: [
          { id: 'a', x: 2, y: -1, z: 3 },
          { id: 'b', x: 2, y: 3, z: -1 },
        ],
        lines: [makeLineEntity('l-profile', 'a', 'b')],
      }),
    );

    expect(scene.lines.map((item) => item.kind)).toEqual(['vertical', 'horizontal']);
    expect(scene.traces.map((trace) => trace.kind)).toEqual(['horizontal', 'vertical']);
    expect(scene.traces.map((trace) => trace.label)).toEqual(['Hr', 'Vr']);
    expect(scene.traces.map((trace) => trace.position)).toEqual([
      { x: 2, y: 2 },
      { x: 2, y: -2 },
    ]);
  });

  it('omits transiently coincident lines via applyDragPreview without throwing and keeps labels stable', () => {
    const document = docWith({
      points: [
        { id: 'a', x: 0, y: 1, z: 1 },
        { id: 'b', x: 2, y: 3, z: 4 },
        { id: 'c', x: 10, y: 1, z: 1 },
        { id: 'd', x: 12, y: 3, z: 4 },
        { id: 'e', x: -5, y: 1, z: 2 },
        { id: 'f', x: -2, y: 4, z: 6 },
      ],
      lines: [
        makeLineEntity('l0', 'a', 'b'),
        makeLineEntity('l1', 'c', 'd'),
        makeLineEntity('l2', 'e', 'f'),
      ],
      segments: [{ id: 's-cd', pointIds: ['c', 'd'] }],
    });

    const previewDocument = applyDragPreview(document, {
      pointIds: ['c'],
      kind: 'horizontal',
      origin: { x: 10, y: 1, z: 1 },
      to: { x: 12, y: 3, z: 4 },
    });

    expect(() => buildPaperScene(previewDocument)).not.toThrow();
    const scene = buildPaperScene(previewDocument);

    expect(scene.lines.map((item) => item.key)).toEqual([
      'l0:horizontal',
      'l0:vertical',
      'l2:horizontal',
      'l2:vertical',
    ]);
    expect(scene.lines.map((item) => item.baseLabel)).toEqual(['r', 'r', 't', 't']);
    expect(scene.traces.some((trace) => trace.lineId === 'l1')).toBe(false);
    expect(scene.traces.every((trace) => !trace.label.endsWith('s'))).toBe(true);
    expect(scene.segments.map((item) => item.key)).toEqual(['s-cd:horizontal', 's-cd:vertical']);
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

  it('returns null for an empty scene or one with only infinite line geometry', () => {
    const emptyScene: PaperScene = { projections: [], lines: [], segments: [], traces: [] };
    expect(getSceneBounds(buildPaperScene(createEmptyDocument()))).toBeNull();
    expect(getSceneBounds(emptyScene)).toBeNull();
    expect(
      getSceneBounds({
        ...emptyScene,
        lines: [
          {
            key: 'l:horizontal',
            lineId: 'l',
            kind: 'horizontal',
            label: 'r',
            baseLabel: 'r',
            geometry: { kind: 'line', through: { x: 100, y: 100 }, direction: { x: 1, y: 1 } },
            isProfile: false,
            pointIds: ['a', 'b'],
          },
        ],
      }),
    ).toBeNull();
  });

  it('ignores through/direction of infinite lines and includes points, segments, traces and collapsed lines', () => {
    const scene: PaperScene = {
      projections: [
        {
          key: 'p:horizontal',
          pointId: 'p',
          kind: 'horizontal',
          position: { x: -1, y: -1 },
          label: 'a',
        },
      ],
      lines: [
        {
          key: 'l1:horizontal',
          lineId: 'l1',
          kind: 'horizontal',
          label: 'r',
          baseLabel: 'r',
          geometry: { kind: 'line', through: { x: 500, y: -500 }, direction: { x: -1, y: 2 } },
          isProfile: false,
          pointIds: ['a', 'b'],
        },
        {
          key: 'l2:horizontal',
          lineId: 'l2',
          kind: 'horizontal',
          label: 's',
          baseLabel: 's',
          geometry: { kind: 'point', position: { x: 8, y: -6 } },
          isProfile: false,
          pointIds: ['c', 'd'],
        },
      ],
      segments: [
        {
          key: 's:horizontal',
          segmentId: 's',
          kind: 'horizontal',
          start: { x: 0, y: 0 },
          end: { x: 5, y: 7 },
        },
      ],
      traces: [
        {
          key: 'l1:trace:horizontal',
          lineId: 'l1',
          kind: 'horizontal',
          position: { x: -9, y: 2 },
          label: 'Hr',
        },
      ],
    };

    expect(getSceneBounds(scene)).toEqual({ minX: -9, maxX: 8, minY: -6, maxY: 7 });
  });

  it('keeps bounds from buildPaperScene invariant when line through and direction change', () => {
    const document = docWith({
      points: [
        { id: 'a', x: 0, y: 1, z: 2 },
        { id: 'b', x: 2, y: -1, z: 2 },
      ],
      lines: [makeLineEntity('l', 'a', 'b')],
      segments: [{ id: 's', pointIds: ['a', 'b'] }],
    });
    const scene = buildPaperScene(document);
    const altered: PaperScene = {
      ...scene,
      lines: scene.lines.map((item) => ({
        ...item,
        geometry: {
          kind: 'line',
          through: { x: 1e6, y: -1e6 },
          direction: { x: -1e6, y: 1e6 },
        },
      })),
    };

    expect(scene.lines.every((item) => item.geometry.kind === 'line')).toBe(true);
    expect(getSceneBounds(altered)).toEqual(getSceneBounds(scene));
    expect(getSceneBounds(altered)).toEqual({
      minX: 0,
      maxX: 2,
      minY: -2,
      maxY: 1,
    });
  });
});

describe('clipLineProjectionToRect', () => {
  const rect = { minX: -2, maxX: 2, minY: -1, maxY: 1 };

  it('clips a secant line to a finite segment on the rectangle edges even with small direction', () => {
    const clipped = clipLineProjectionToRect(
      { kind: 'line', through: { x: 0, y: 0 }, direction: { x: 0.25, y: 0.25 } },
      rect,
    );

    expect(clipped).not.toBeNull();
    if (!clipped || !('start' in clipped)) {
      throw new Error('Expected finite segment');
    }

    expect(clipped.start.x).toBeCloseTo(-1, 12);
    expect(clipped.start.y).toBeCloseTo(-1, 12);
    expect(clipped.end.x).toBeCloseTo(1, 12);
    expect(clipped.end.y).toBeCloseTo(1, 12);

    for (const point of [clipped.start, clipped.end]) {
      expect(point.x).toBeGreaterThanOrEqual(rect.minX - DEFAULT_EPSILON);
      expect(point.x).toBeLessThanOrEqual(rect.maxX + DEFAULT_EPSILON);
      expect(point.y).toBeGreaterThanOrEqual(rect.minY - DEFAULT_EPSILON);
      expect(point.y).toBeLessThanOrEqual(rect.maxY + DEFAULT_EPSILON);
    }
    expect(
      Math.abs(clipped.start.x - rect.minX) < DEFAULT_EPSILON ||
        Math.abs(clipped.start.y - rect.minY) < DEFAULT_EPSILON,
    ).toBe(true);
    expect(clipped.start.x).toBeLessThan(clipped.end.x);
  });

  it('clips an infinite line whose endpoints lie far outside t in [0, 1]', () => {
    const clipped = clipLineProjectionToRect(
      { kind: 'line', through: { x: 0, y: 0.5 }, direction: { x: 0.5, y: 0 } },
      rect,
    );

    expect(clipped).toEqual({
      start: { x: -2, y: 0.5 },
      end: { x: 2, y: 0.5 },
    });
  });

  it('clips a parallel line inside the rectangle to its finite intersection', () => {
    const clipped = clipLineProjectionToRect(
      { kind: 'line', through: { x: 1, y: 0 }, direction: { x: 0, y: 2 } },
      rect,
    );

    expect(clipped).toEqual({
      start: { x: 1, y: -1 },
      end: { x: 1, y: 1 },
    });
  });

  it('returns null for parallel lines outside the rectangle and disjoint lines', () => {
    expect(
      clipLineProjectionToRect(
        { kind: 'line', through: { x: 5, y: 0 }, direction: { x: 0, y: 1 } },
        rect,
      ),
    ).toBeNull();
    expect(
      clipLineProjectionToRect(
        { kind: 'line', through: { x: 0, y: -3 }, direction: { x: 1, y: 0 } },
        rect,
      ),
    ).toBeNull();
    expect(
      clipLineProjectionToRect(
        { kind: 'line', through: { x: 10, y: 20 }, direction: { x: 1, y: 1 } },
        rect,
      ),
    ).toBeNull();
    expect(
      clipLineProjectionToRect(
        { kind: 'line', through: { x: 10, y: -20 }, direction: { x: 1, y: -1 } },
        rect,
      ),
    ).toBeNull();
  });

  it('returns null for zero direction', () => {
    expect(
      clipLineProjectionToRect(
        { kind: 'line', through: { x: 0, y: 0 }, direction: { x: 0, y: 0 } },
        rect,
      ),
    ).toBeNull();
  });

  it('returns position unchanged for point projections', () => {
    expect(
      clipLineProjectionToRect({ kind: 'point', position: { x: 0.5, y: -0.25 } }, rect),
    ).toEqual({ position: { x: 0.5, y: -0.25 } });
  });
});
