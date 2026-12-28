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
  it('round-trips a valid v2 document and preserves point and dependency order', () => {
    const document: Document = {
      schemaVersion: SCHEMA_VERSION,
      points: [
        { id: 'p1', x: 1, y: 2, z: 3 },
        { id: 'p2', x: -4, y: 0, z: 0 },
        { id: 'p3', x: 0, y: -1, z: 5 },
      ],
      dependencies: [
        { entityId: 'p2', dependsOn: 'p1' },
        { entityId: 'p3', dependsOn: 'p1' },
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

  it('rejects unknown schema version', () => {
    const error = expectError(parseDocument({ schemaVersion: 99, points: [], dependencies: [] }));
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });

  it('rejects missing dependencies field', () => {
    const error = expectError(parseDocument({ schemaVersion: SCHEMA_VERSION, points: [] }));
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });

  it('rejects extra fields', () => {
    const error = expectError(
      parseDocument({ schemaVersion: SCHEMA_VERSION, points: [], dependencies: [], extra: 1 }),
    );
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });

  it('rejects duplicate point ids', () => {
    const error = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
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
        points: [{ id: 'p1', x: Number.NaN, y: 0, z: 0 }],
        dependencies: [],
      }),
    );
    expect(nan.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);

    const inf = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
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
        points: [{ id: 'a', x: 0, y: 0, z: 0 }],
        dependencies: [{ entityId: 'ghost', dependsOn: 'a' }],
      }),
    );
    expect(missingEntity.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);

    const missingDependency = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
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
});

describe('migrateDocument', () => {
  it('converts valid v1 documents to v2 with empty dependencies', () => {
    const v1 = {
      schemaVersion: 1,
      points: [
        { id: 'p1', x: 1, y: 2, z: 3 },
        { id: 'p2', x: -4, y: 0, z: 0 },
      ],
    };

    const result = expectOk(migrateDocument(v1));
    expect(result).toEqual({ schemaVersion: 2, points: v1.points, dependencies: [] });
    expect(expectOk(parseDocument(serializeDocument(result)))).toEqual(result);
  });

  it('accepts valid v2 documents', () => {
    const document: Document = {
      schemaVersion: SCHEMA_VERSION,
      points: [
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 1, y: 0, z: 0 },
      ],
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
