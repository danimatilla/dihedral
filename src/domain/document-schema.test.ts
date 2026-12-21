import { describe, expect, it } from 'vitest';
import { DOMAIN_ERROR_CODES, SCHEMA_VERSION, createEmptyDocument, type Document } from './document';
import { migrateDocument, parseDocument, serializeDocument } from './document-schema';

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
  it('round-trips a valid document and preserves point order', () => {
    const document: Document = {
      schemaVersion: SCHEMA_VERSION,
      points: [
        { id: 'p1', x: 1, y: 2, z: 3 },
        { id: 'p2', x: -4, y: 0, z: 0 },
        { id: 'p3', x: 0, y: -1, z: 5 },
      ],
    };

    const roundTrip = parseDocument(serializeDocument(document));
    const value = expectOk(roundTrip);

    expect(value).toEqual(document);
    expect(value.points.map((point) => point.id)).toEqual(['p1', 'p2', 'p3']);
  });

  it('accepts an empty valid document', () => {
    const document = createEmptyDocument();
    const result = parseDocument(document);
    expect(expectOk(result)).toEqual(document);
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
    };

    const result = expectOk(parseDocument(document));
    expect(result.points).toHaveLength(2);
    expect(result.points[0]?.id).toBe('a');
    expect(result.points[1]?.id).toBe('b');
  });

  it('rejects unknown schema version', () => {
    const error = expectError(parseDocument({ schemaVersion: 2, points: [] }));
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
      }),
    );
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });

  it('rejects missing fields', () => {
    const error = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        points: [{ id: 'p1', x: 0, y: 0 }],
      }),
    );
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });

  it('rejects non-finite coordinates', () => {
    const nan = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        points: [{ id: 'p1', x: Number.NaN, y: 0, z: 0 }],
      }),
    );
    expect(nan.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);

    const inf = expectError(
      parseDocument({
        schemaVersion: SCHEMA_VERSION,
        points: [{ id: 'p1', x: 0, y: Number.POSITIVE_INFINITY, z: 0 }],
      }),
    );
    expect(inf.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });

  it('rejects invalid JSON string input', () => {
    const error = expectError(parseDocument('{not-json'));
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });
});

describe('migrateDocument', () => {
  it('returns normalized v1 document for valid v1 input', () => {
    const document = createEmptyDocument();
    expect(expectOk(migrateDocument(document))).toEqual(document);
  });

  it('rejects unknown versions', () => {
    const error = expectError(migrateDocument({ schemaVersion: 99, points: [] }));
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_DOCUMENT);
  });
});
