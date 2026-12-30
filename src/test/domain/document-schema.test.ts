import { describe, expect, it } from 'vitest';
import {
  createEmptyDocument,
  DOMAIN_ERROR_CODES,
  SCHEMA_VERSION,
  type Document,
} from '../../domain/document';
import { migrateDocument, parseDocument, serializeDocument } from '../../domain/document-schema';

function expectOk<T>(result: { ok: true; value: T } | { ok: false; error: unknown }): T {
  expect(result.ok).toBe(true);
  if (!result.ok) {
    throw new Error('Expected ok result');
  }
  return result.value;
}

function expectError(result: { ok: boolean; error?: { code: string; message: string } }) {
  expect(result.ok).toBe(false);
  if (result.ok || !result.error) {
    throw new Error('Expected error result');
  }
  return result.error;
}

describe('parseDocument / serializeDocument', () => {
  it('round-trips a valid v3 document and preserves point and dependency order', () => {
    const document: Document = {
      schemaVersion: SCHEMA_VERSION,
      points: [
        { id: 'p1', x: 1, y: 2, z: 3 },
        { id: 'p2', x: -4, y: 0, z: 0 },
        { id: 'p3', x: 0, y: -1, z: 5 },
      ],
      lines: [{ id: 'line-1', pointIds: ['p1', 'p2'] }],
      segments: [{ id: 'seg-1', pointIds: ['p2', 'p3'] }],
      dependencies: [
        { entityId: 'p2', dependsOn: 'p1' },
        { entityId: 'p3', dependsOn: 'p1' },
        { entityId: 'line-1', dependsOn: 'p1' },
        { entityId: 'line-1', dependsOn: 'p2' },
        { entityId: 'seg-1', dependsOn: 'p2' },
        { entityId: 'seg-1', dependsOn: 'p3' },
      ],
    };

    const roundTrip = parseDocument(serializeDocument(document));
    const value = expectOk(roundTrip);

    expect(value).toEqual(document);
    expect(value.points.map((point) => point.id)).toEqual(['p1', 'p2', 'p3']);
    expect(value.dependencies).toEqual(document.dependencies);
  });

  it('accepts an empty valid document', () => {
    const document = createEmptyDocument();
    const result = parseDocument(document);
    expect(expectOk(result)).toEqual(document);
    expect(result.ok && result.value.dependencies).toEqual([]);
  });

  it('accepts points on PH, PV, LT and bisectors as valid coordinates', () => {
    const document: Document = {
      schemaVersion: SCHEMA_VERSION,
      lines: [],
      segments: [],
      points: [
        { id: 'ph', x: 1, y: 2, z: 0 },
        { id: 'pv', x: 2, y: 0, z: 3 },
        { id: 'lt', x: 3, y: 0, z: 0 },
        { id: 'b1', x: 4, y: 5, z: 5 },
        { id: 'b2', x: 5, y: -2, z: 2 },
      ],
      dependencies: [],
    };

    expect(expectOk(parseDocument(document))).toEqual(document);
  });

  it('preserves distinct points that share the same position', () => {
    const document: Document = {
      schemaVersion: SCHEMA_VERSION,
      lines: [],
      segments: [],
      points: [
        { id: 'a', x: 1, y: 2, z: 3 },
        { id: 'b', x: 1, y: 2, z: 3 },
      ],
      dependencies: [],
    };

    const result = expectOk(parseDocument(document));
    expect(result.points).toHaveLength(2);
    expect(result.points[0]?.id).toBe('a');
    expect(result.points[1]?.id).toBe('b');
  });

  it('rejects v1 documents', () => {
    const error = expectError(parseDocument({ schemaVersion: 1, points: [] }));
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });

  it('rejects v2 documents in parseDocument', () => {
    const error = expectError(
      parseDocument({
        schemaVersion: 2,
        points: [{ id: 'a', x: 0, y: 0, z: 0 }],
        dependencies: [],
      }),
    );
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });

  it('rejects unknown schema version', () => {
    const error = expectError(parseDocument({ schemaVersion: 99, points: [], dependencies: [] }));
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });

  it('rejects missing dependencies field', () => {
    const error = expectError(
      parseDocument({ schemaVersion: SCHEMA_VERSION, points: [], lines: [], segments: [] }),
    );
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });

  it('rejects missing lines and segments', () => {
    const error = expectError(
      parseDocument({ schemaVersion: SCHEMA_VERSION, points: [], dependencies: [] }),
    );
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });

  it('rejects extra fields', () => {
    const error = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        lines: [],
        segments: [],
        points: [],
        dependencies: [],
        extra: 1,
      }),
    );
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });

  it('rejects duplicate point ids', () => {
    const error = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        lines: [],
        segments: [],
        points: [
          { id: 'dup', x: 0, y: 0, z: 0 },
          { id: 'dup', x: 1, y: 0, z: 0 },
        ],
        dependencies: [],
      }),
    );
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
    expect(error.message).toContain('Duplicate point id');
  });

  it('rejects empty ids', () => {
    const error = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        lines: [],
        segments: [],
        points: [{ id: '', x: 0, y: 0, z: 0 }],
        dependencies: [],
      }),
    );
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });

  it('rejects missing fields', () => {
    const error = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        lines: [],
        segments: [],
        points: [{ id: 'p1', x: 0, y: 0 }],
        dependencies: [],
      }),
    );
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });

  it('rejects non-finite coordinates', () => {
    const nan = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        lines: [],
        segments: [],
        points: [{ id: 'p1', x: Number.NaN, y: 0, z: 0 }],
        dependencies: [],
      }),
    );
    expect(nan.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);

    const inf = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        lines: [],
        segments: [],
        points: [{ id: 'p1', x: 0, y: Number.POSITIVE_INFINITY, z: 0 }],
        dependencies: [],
      }),
    );
    expect(inf.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });

  it('rejects edges with nonexistent endpoints', () => {
    const missingEntity = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        lines: [],
        segments: [],
        points: [{ id: 'a', x: 0, y: 0, z: 0 }],
        dependencies: [{ entityId: 'ghost', dependsOn: 'a' }],
      }),
    );
    expect(missingEntity.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);

    const missingDependency = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        lines: [],
        segments: [],
        points: [{ id: 'a', x: 0, y: 0, z: 0 }],
        dependencies: [{ entityId: 'a', dependsOn: 'ghost' }],
      }),
    );
    expect(missingDependency.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });

  it('rejects self-dependencies', () => {
    const error = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        lines: [],
        segments: [],
        points: [{ id: 'a', x: 0, y: 0, z: 0 }],
        dependencies: [{ entityId: 'a', dependsOn: 'a' }],
      }),
    );
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
    expect(error.message).toContain('Self-dependency');
  });

  it('rejects duplicate dependency edges', () => {
    const error = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        lines: [],
        segments: [],
        points: [
          { id: 'a', x: 0, y: 0, z: 0 },
          { id: 'b', x: 1, y: 0, z: 0 },
        ],
        dependencies: [
          { entityId: 'a', dependsOn: 'b' },
          { entityId: 'a', dependsOn: 'b' },
        ],
      }),
    );
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
    expect(error.message).toContain('Duplicate dependency');
  });

  it('rejects dependency cycles', () => {
    const error = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        lines: [],
        segments: [],
        points: [
          { id: 'a', x: 0, y: 0, z: 0 },
          { id: 'b', x: 1, y: 0, z: 0 },
          { id: 'c', x: 2, y: 0, z: 0 },
        ],
        dependencies: [
          { entityId: 'a', dependsOn: 'b' },
          { entityId: 'b', dependsOn: 'c' },
          { entityId: 'c', dependsOn: 'a' },
        ],
      }),
    );
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
    expect(error.message).toContain('Dependency cycle');
  });

  it('rejects invalid JSON string input', () => {
    const error = expectError(parseDocument('{not-json'));
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });

  it('rejects extra fields on v3 entities', () => {
    const base = {
      schemaVersion: SCHEMA_VERSION,
      points: [
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 1, y: 0, z: 0 },
      ],
      lines: [{ id: 'l1', pointIds: ['a', 'b'] }],
      segments: [],
      dependencies: [],
    };

    expect(
      expectError(parseDocument({ ...base, lines: [{ id: 'l1', pointIds: ['a', 'b'], extra: 1 }] }))
        .code,
    ).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
    expect(
      expectError(
        parseDocument({
          ...base,
          lines: [],
          segments: [{ id: 's1', pointIds: ['a', 'b'], extra: 1 }],
        }),
      ).code,
    ).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
    expect(
      expectError(parseDocument({ ...base, lines: [{ id: 'l1', pointIds: ['a', 'b', 'a'] }] }))
        .code,
    ).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });

  it('rejects duplicate entity ids across points, lines and segments', () => {
    const points = [
      { id: 'a', x: 0, y: 0, z: 0 },
      { id: 'b', x: 1, y: 0, z: 0 },
    ];
    const lineVsPoint = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        points,
        lines: [{ id: 'a', pointIds: ['a', 'b'] }],
        segments: [],
        dependencies: [],
      }),
    );
    expect(lineVsPoint.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
    expect(lineVsPoint.message).toContain('Duplicate entity id: a');

    const segmentVsLine = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        points,
        lines: [{ id: 'shared', pointIds: ['a', 'b'] }],
        segments: [{ id: 'shared', pointIds: ['a', 'b'] }],
        dependencies: [],
      }),
    );
    expect(segmentVsLine.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
    expect(segmentVsLine.message).toContain('Duplicate entity id: shared');

    const twoSegments = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        points,
        lines: [],
        segments: [
          { id: 's', pointIds: ['a', 'b'] },
          { id: 's', pointIds: ['b', 'a'] },
        ],
        dependencies: [],
      }),
    );
    expect(twoSegments.message).toContain('Duplicate entity id: s');
  });

  it('rejects lines and segments referencing missing points', () => {
    const missingLineRef = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        points: [{ id: 'a', x: 0, y: 0, z: 0 }],
        lines: [{ id: 'l1', pointIds: ['a', 'ghost'] }],
        segments: [],
        dependencies: [],
      }),
    );
    expect(missingLineRef.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
    expect(missingLineRef.message).toContain('Unknown point reference id: ghost');

    const missingSegmentRef = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        points: [{ id: 'a', x: 0, y: 0, z: 0 }],
        lines: [],
        segments: [{ id: 's1', pointIds: ['ghost', 'a'] }],
        dependencies: [],
      }),
    );
    expect(missingSegmentRef.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
    expect(missingSegmentRef.message).toContain('Unknown point reference id: ghost');
  });

  it('rejects degenerate lines but accepts zero-length segments', () => {
    const points = [
      { id: 'a', x: 0, y: 0, z: 0 },
      { id: 'b', x: 0, y: 0, z: 0 },
    ];

    const repeatedIds = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        points,
        lines: [{ id: 'l1', pointIds: ['a', 'a'] }],
        segments: [],
        dependencies: [],
      }),
    );
    expect(repeatedIds.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
    expect(repeatedIds.message).toContain('Degenerate line: l1');

    const coincidentPoints = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        points,
        lines: [{ id: 'l1', pointIds: ['a', 'b'] }],
        segments: [],
        dependencies: [],
      }),
    );
    expect(coincidentPoints.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
    expect(coincidentPoints.message).toContain('Degenerate line: l1');

    const withinEpsilon = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        points: [
          { id: 'a', x: 0, y: 0, z: 0 },
          { id: 'b', x: 1e-10, y: 0, z: 0 },
        ],
        lines: [{ id: 'l1', pointIds: ['a', 'b'] }],
        segments: [],
        dependencies: [],
      }),
    );
    expect(withinEpsilon.message).toContain('Degenerate line: l1');

    const segment = expectOk(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        points,
        lines: [],
        segments: [
          { id: 's1', pointIds: ['a', 'a'] },
          { id: 's2', pointIds: ['a', 'b'] },
        ],
        dependencies: [],
      }),
    );
    expect(segment.segments).toHaveLength(2);
  });

  it('allows dependency entityId on lines/segments and restricts dependsOn to points', () => {
    const base = {
      schemaVersion: SCHEMA_VERSION,
      points: [
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 1, y: 0, z: 0 },
      ],
      lines: [{ id: 'l1', pointIds: ['a', 'b'] }],
      segments: [{ id: 's1', pointIds: ['b', 'a'] }],
    };

    expect(
      expectOk(
        parseDocument({
          ...base,
          dependencies: [
            { entityId: 'l1', dependsOn: 'a' },
            { entityId: 's1', dependsOn: 'b' },
            { entityId: 'l1', dependsOn: 'b' },
          ],
        }),
      ).dependencies,
    ).toHaveLength(3);

    const lineDependsOn = expectError(
      parseDocument({
        ...base,
        dependencies: [{ entityId: 'l1', dependsOn: 's1' }],
      }),
    );
    expect(lineDependsOn.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
    expect(lineDependsOn.message).toContain('Unknown dependency id: s1');

    const segmentDependsOn = expectError(
      parseDocument({
        ...base,
        dependencies: [{ entityId: 'a', dependsOn: 'l1' }],
      }),
    );
    expect(segmentDependsOn.message).toContain('Unknown dependency id: l1');

    const duplicateLineEdge = expectError(
      parseDocument({
        ...base,
        dependencies: [
          { entityId: 'l1', dependsOn: 'a' },
          { entityId: 'l1', dependsOn: 'a' },
        ],
      }),
    );
    expect(duplicateLineEdge.message).toContain('Duplicate dependency: l1 -> a');

    const selfLine = expectError(
      parseDocument({
        ...base,
        dependencies: [{ entityId: 'l1', dependsOn: 'l1' }],
      }),
    );
    expect(selfLine.message).toContain('Unknown dependency id: l1');
  });
});

describe('migrateDocument', () => {
  it('converts valid v1 documents to v3 with empty lines, segments and dependencies', () => {
    const v1 = {
      schemaVersion: 1,
      points: [
        { id: 'p1', x: 1, y: 2, z: 3 },
        { id: 'p2', x: -4, y: 0, z: 0 },
      ],
    };

    const result = expectOk(migrateDocument(v1));
    expect(result).toEqual({
      schemaVersion: SCHEMA_VERSION,
      points: v1.points,
      lines: [],
      segments: [],
      dependencies: [],
    });
    expect(expectOk(parseDocument(serializeDocument(result)))).toEqual(result);
  });

  it('converts valid v2 documents to v3 preserving points and dependencies', () => {
    const v2 = {
      schemaVersion: 2,
      points: [
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 1, y: 0, z: 0 },
      ],
      dependencies: [{ entityId: 'b', dependsOn: 'a' }],
    };

    const result = expectOk(migrateDocument(JSON.stringify(v2)));
    expect(result).toEqual({
      schemaVersion: SCHEMA_VERSION,
      points: v2.points,
      lines: [],
      segments: [],
      dependencies: v2.dependencies,
    });
    expect(expectOk(parseDocument(serializeDocument(result)))).toEqual(result);
  });

  it('rejects invalid v2 documents during migration', () => {
    const duplicateEdge = expectError(
      migrateDocument({
        schemaVersion: 2,
        points: [
          { id: 'a', x: 0, y: 0, z: 0 },
          { id: 'b', x: 1, y: 0, z: 0 },
        ],
        dependencies: [
          { entityId: 'b', dependsOn: 'a' },
          { entityId: 'b', dependsOn: 'a' },
        ],
      }),
    );
    expect(duplicateEdge.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);

    const extraField = expectError(
      migrateDocument({
        schemaVersion: 2,
        points: [],
        dependencies: [],
        extra: true,
      }),
    );
    expect(extraField.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });

  it('accepts valid v3 documents in migrateDocument', () => {
    const document: Document = {
      schemaVersion: SCHEMA_VERSION,
      points: [
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 1, y: 0, z: 0 },
      ],
      lines: [],
      segments: [],
      dependencies: [{ entityId: 'b', dependsOn: 'a' }],
    };

    expect(expectOk(migrateDocument(serializeDocument(document)))).toEqual(document);
  });

  it('rejects invalid v1 documents', () => {
    const duplicate = expectError(
      migrateDocument({
        schemaVersion: 1,
        points: [
          { id: 'dup', x: 0, y: 0, z: 0 },
          { id: 'dup', x: 1, y: 0, z: 0 },
        ],
      }),
    );
    expect(duplicate.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);

    const extra = expectError(migrateDocument({ schemaVersion: 1, points: [], extra: true }));
    expect(extra.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });

  it('rejects unknown versions', () => {
    const error = expectError(migrateDocument({ schemaVersion: 99, points: [] }));
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });
});
