import { describe, expect, it } from 'vitest';
import {
  applyCommand,
  createEmptyDocument,
  type Command,
  type Document,
  type DomainError,
  type DomainResult,
} from './document';

function expectOk<T>(result: DomainResult<T>): T {
  expect(result.ok).toBe(true);
  if (!result.ok) {
    throw new Error(`Expected ok result, got ${result.error.code}: ${result.error.message}`);
  }
  return result.value;
}

function expectError(result: DomainResult<unknown>): DomainError {
  expect(result.ok).toBe(false);
  if (result.ok) {
    throw new Error('Expected error result');
  }
  return result.error;
}

function docWith(points: Document['points']): Document {
  return { schemaVersion: 1, points };
}

describe('create-point', () => {
  it('adds a point with explicit id', () => {
    const document = createEmptyDocument();
    const command: Command = {
      type: 'create-point',
      point: { id: 'p1', x: 1, y: 2, z: 3 },
    };

    const result = expectOk(applyCommand(document, command));

    expect(result.document.points).toEqual([{ id: 'p1', x: 1, y: 2, z: 3 }]);
    expect(result.inverse).toEqual({ type: 'delete-point', pointId: 'p1' });
    expect(document.points).toEqual([]); // no mutation
  });

  it('allows creating a point at an occupied position', () => {
    const document = docWith([{ id: 'a', x: 1, y: 2, z: 3 }]);
    const result = expectOk(
      applyCommand(document, {
        type: 'create-point',
        point: { id: 'b', x: 1, y: 2, z: 3 },
      }),
    );

    expect(result.document.points.map((p) => p.id)).toEqual(['a', 'b']);
  });

  it('fails with DUPLICATE_ID when id already exists', () => {
    const document = docWith([{ id: 'p1', x: 0, y: 0, z: 0 }]);

    const error = expectError(
      applyCommand(document, {
        type: 'create-point',
        point: { id: 'p1', x: 1, y: 2, z: 3 },
      }),
    );

    expect(error.code).toBe('DUPLICATE_ID');
    expect(document.points).toHaveLength(1);
  });

  it('fails with INVALID_COMMAND for non-finite coordinates', () => {
    const error = expectError(
      applyCommand(createEmptyDocument(), {
        type: 'create-point',
        point: { id: 'p1', x: Number.NaN, y: 0, z: 0 },
      }),
    );

    expect(error.code).toBe('INVALID_COMMAND');
  });
});

describe('move-point', () => {
  it('replaces x, y, z for the target point', () => {
    const document = docWith([
      { id: 'p1', x: 1, y: 2, z: 3 },
      { id: 'p2', x: 0, y: 0, z: 0 },
    ]);

    const result = expectOk(
      applyCommand(document, {
        type: 'move-point',
        pointId: 'p1',
        to: { x: 9, y: 8, z: 7 },
      }),
    );

    expect(result.document.points).toEqual([
      { id: 'p1', x: 9, y: 8, z: 7 },
      { id: 'p2', x: 0, y: 0, z: 0 },
    ]);
    expect(result.inverse).toEqual({
      type: 'move-point',
      pointId: 'p1',
      to: { x: 1, y: 2, z: 3 },
      collision: 'keep-both',
    });
  });

  it('fails with ENTITY_NOT_FOUND when point does not exist', () => {
    const error = expectError(
      applyCommand(createEmptyDocument(), {
        type: 'move-point',
        pointId: 'missing',
        to: { x: 1, y: 1, z: 1 },
      }),
    );

    expect(error.code).toBe('ENTITY_NOT_FOUND');
  });

  it('fails with NO_OP_COMMAND when position does not change', () => {
    const document = docWith([{ id: 'p1', x: 1, y: 2, z: 3 }]);

    const error = expectError(
      applyCommand(document, {
        type: 'move-point',
        pointId: 'p1',
        to: { x: 1, y: 2, z: 3 },
      }),
    );

    expect(error.code).toBe('NO_OP_COMMAND');
  });

  it('keep-both by default allows moving onto another point position', () => {
    const document = docWith([
      { id: 'a', x: 0, y: 0, z: 0 },
      { id: 'b', x: 1, y: 2, z: 3 },
    ]);

    const result = expectOk(
      applyCommand(document, {
        type: 'move-point',
        pointId: 'a',
        to: { x: 1, y: 2, z: 3 },
      }),
    );

    expect(result.document.points).toEqual([
      { id: 'a', x: 1, y: 2, z: 3 },
      { id: 'b', x: 1, y: 2, z: 3 },
    ]);
  });

  it('keep-both explicit allows moving onto another point position', () => {
    const document = docWith([
      { id: 'a', x: 0, y: 0, z: 0 },
      { id: 'b', x: 1, y: 2, z: 3 },
    ]);

    const result = expectOk(
      applyCommand(document, {
        type: 'move-point',
        pointId: 'a',
        to: { x: 1, y: 2, z: 3 },
        collision: 'keep-both',
      }),
    );

    expect(result.document.points.map((p) => p.id)).toEqual(['a', 'b']);
  });

  it('merge removes moved source and keeps target when exactly one occupant exists', () => {
    const document = docWith([
      { id: 'source', x: 0, y: 0, z: 0 },
      { id: 'target', x: 1, y: 2, z: 3 },
      { id: 'other', x: 9, y: 9, z: 9 },
    ]);

    const result = expectOk(
      applyCommand(document, {
        type: 'move-point',
        pointId: 'source',
        to: { x: 1, y: 2, z: 3 },
        collision: 'merge',
      }),
    );

    expect(result.document.points).toEqual([
      { id: 'target', x: 1, y: 2, z: 3 },
      { id: 'other', x: 9, y: 9, z: 9 },
    ]);
    expect(result.inverse).toEqual({
      type: 'create-point',
      point: { id: 'source', x: 0, y: 0, z: 0 },
      index: 0,
    });
  });

  it('merge to a free position behaves like a normal move', () => {
    const document = docWith([{ id: 'p1', x: 0, y: 0, z: 0 }]);

    const result = expectOk(
      applyCommand(document, {
        type: 'move-point',
        pointId: 'p1',
        to: { x: 5, y: 6, z: 7 },
        collision: 'merge',
      }),
    );

    expect(result.document.points).toEqual([{ id: 'p1', x: 5, y: 6, z: 7 }]);
    expect(result.inverse).toEqual({
      type: 'move-point',
      pointId: 'p1',
      to: { x: 0, y: 0, z: 0 },
      collision: 'keep-both',
    });
  });

  it('merge fails with AMBIGUOUS_MERGE when more than one point occupies destination', () => {
    const document = docWith([
      { id: 'source', x: 0, y: 0, z: 0 },
      { id: 't1', x: 1, y: 1, z: 1 },
      { id: 't2', x: 1, y: 1, z: 1 },
    ]);

    const error = expectError(
      applyCommand(document, {
        type: 'move-point',
        pointId: 'source',
        to: { x: 1, y: 1, z: 1 },
        collision: 'merge',
      }),
    );

    expect(error.code).toBe('AMBIGUOUS_MERGE');
    expect(document.points).toHaveLength(3); // unchanged
  });
});

describe('delete-point', () => {
  it('removes the point and preserves relative order of remaining points', () => {
    const document = docWith([
      { id: 'a', x: 0, y: 0, z: 0 },
      { id: 'b', x: 1, y: 0, z: 0 },
      { id: 'c', x: 2, y: 0, z: 0 },
    ]);

    const result = expectOk(applyCommand(document, { type: 'delete-point', pointId: 'b' }));

    expect(result.document.points).toEqual([
      { id: 'a', x: 0, y: 0, z: 0 },
      { id: 'c', x: 2, y: 0, z: 0 },
    ]);
    expect(result.inverse).toEqual({
      type: 'create-point',
      point: { id: 'b', x: 1, y: 0, z: 0 },
      index: 1,
    });
  });

  it('fails with ENTITY_NOT_FOUND when point does not exist', () => {
    const error = expectError(
      applyCommand(createEmptyDocument(), { type: 'delete-point', pointId: 'missing' }),
    );
    expect(error.code).toBe('ENTITY_NOT_FOUND');
  });
});

describe('reversibility', () => {
  it('create-point inverse restores original document', () => {
    const original = docWith([{ id: 'a', x: 0, y: 0, z: 0 }]);
    const command: Command = { type: 'create-point', point: { id: 'b', x: 1, y: 2, z: 3 } };

    const applied = expectOk(applyCommand(original, command));
    const restored = expectOk(applyCommand(applied.document, applied.inverse));

    expect(restored.document).toEqual(original);
  });

  it('move-point inverse restores original document', () => {
    const original = docWith([{ id: 'p1', x: 1, y: 2, z: 3 }]);
    const applied = expectOk(
      applyCommand(original, { type: 'move-point', pointId: 'p1', to: { x: 9, y: 8, z: 7 } }),
    );
    const restored = expectOk(applyCommand(applied.document, applied.inverse));

    expect(restored.document).toEqual(original);
  });

  it('delete-point inverse restores original document including order', () => {
    const original = docWith([
      { id: 'a', x: 0, y: 0, z: 0 },
      { id: 'b', x: 1, y: 0, z: 0 },
      { id: 'c', x: 2, y: 0, z: 0 },
    ]);
    const applied = expectOk(applyCommand(original, { type: 'delete-point', pointId: 'b' }));
    const restored = expectOk(applyCommand(applied.document, applied.inverse));

    expect(restored.document).toEqual(original);
  });

  it('merge move inverse restores moved point to original position', () => {
    const original = docWith([
      { id: 'source', x: 0, y: 0, z: 0 },
      { id: 'target', x: 1, y: 2, z: 3 },
      { id: 'other', x: 9, y: 9, z: 9 },
    ]);
    const applied = expectOk(
      applyCommand(original, {
        type: 'move-point',
        pointId: 'source',
        to: { x: 1, y: 2, z: 3 },
        collision: 'merge',
      }),
    );
    const restored = expectOk(applyCommand(applied.document, applied.inverse));

    expect(restored.document).toEqual(original);
  });
});
