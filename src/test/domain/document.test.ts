import { describe, expect, it } from 'vitest';
import {
  applyCommand,
  COLLISION_MODES,
  COMMAND_TYPES,
  createEmptyDocument,
  createHistory,
  DOMAIN_ERROR_CODES,
  executeCommand,
  propagateChange,
  redo,
  SCHEMA_VERSION,
  undo,
  type Command,
  type Document,
  type DomainError,
  type DomainResult,
  type EntityId,
  type RecomputeEntity,
} from '../../domain/document';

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
  return { schemaVersion: SCHEMA_VERSION, points, lines: [], segments: [], dependencies: [] };
}

describe('domain constants', () => {
  it('keeps stable command type values', () => {
    expect(COMMAND_TYPES).toEqual({
      CREATE_POINT: 'create-point',
      MOVE_POINT: 'move-point',
      SET_DEPENDENCIES: 'set-dependencies',
      DELETE_ENTITY: 'delete-entity',
      BATCH: 'batch',
    });
  });

  it('keeps stable collision mode values', () => {
    expect(COLLISION_MODES).toEqual({
      MERGE: 'merge',
      KEEP_BOTH: 'keep-both',
    });
  });

  it('keeps stable domain error code values', () => {
    expect(DOMAIN_ERROR_CODES).toEqual({
      INVALID_DOCUMENT: 'INVALID_DOCUMENT',
      INVALID_COMMAND: 'INVALID_COMMAND',
      DUPLICATE_ID: 'DUPLICATE_ID',
      ENTITY_NOT_FOUND: 'ENTITY_NOT_FOUND',
      NO_OP_COMMAND: 'NO_OP_COMMAND',
      AMBIGUOUS_MERGE: 'AMBIGUOUS_MERGE',
      DEPENDENCY_CYCLE: 'DEPENDENCY_CYCLE',
      HAS_DEPENDENTS: 'HAS_DEPENDENTS',
      PROPAGATION_REQUIRED: 'PROPAGATION_REQUIRED',
    });
  });
});

describe('create-point', () => {
  it('adds a point with explicit id', () => {
    const document = createEmptyDocument();
    const command: Command = {
      type: COMMAND_TYPES.CREATE_POINT,
      point: { id: 'p1', x: 1, y: 2, z: 3 },
    };

    const result = expectOk(applyCommand(document, command));

    expect(result.document.points).toEqual([{ id: 'p1', x: 1, y: 2, z: 3 }]);
    expect(result.inverse).toEqual({ type: COMMAND_TYPES.DELETE_ENTITY, entityId: 'p1' });
    expect(document.points).toEqual([]); // no mutation
  });

  it('allows creating a point at an occupied position', () => {
    const document = docWith([{ id: 'a', x: 1, y: 2, z: 3 }]);
    const result = expectOk(
      applyCommand(document, {
        type: COMMAND_TYPES.CREATE_POINT,
        point: { id: 'b', x: 1, y: 2, z: 3 },
      }),
    );

    expect(result.document.points.map((p) => p.id)).toEqual(['a', 'b']);
  });

  it('fails with DUPLICATE_ID when id already exists', () => {
    const document = docWith([{ id: 'p1', x: 0, y: 0, z: 0 }]);

    const error = expectError(
      applyCommand(document, {
        type: COMMAND_TYPES.CREATE_POINT,
        point: { id: 'p1', x: 1, y: 2, z: 3 },
      }),
    );

    expect(error.code).toBe(DOMAIN_ERROR_CODES.DUPLICATE_ID);
    expect(document.points).toHaveLength(1);
  });

  it('fails with INVALID_COMMAND for non-finite coordinates', () => {
    const error = expectError(
      applyCommand(createEmptyDocument(), {
        type: COMMAND_TYPES.CREATE_POINT,
        point: { id: 'p1', x: Number.NaN, y: 0, z: 0 },
      }),
    );

    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_COMMAND);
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
        type: COMMAND_TYPES.MOVE_POINT,
        pointId: 'p1',
        to: { x: 9, y: 8, z: 7 },
      }),
    );

    expect(result.document.points).toEqual([
      { id: 'p1', x: 9, y: 8, z: 7 },
      { id: 'p2', x: 0, y: 0, z: 0 },
    ]);
    expect(result.inverse).toEqual({
      type: COMMAND_TYPES.MOVE_POINT,
      pointId: 'p1',
      to: { x: 1, y: 2, z: 3 },
      collision: COLLISION_MODES.KEEP_BOTH,
    });
  });

  it('fails with ENTITY_NOT_FOUND when point does not exist', () => {
    const error = expectError(
      applyCommand(createEmptyDocument(), {
        type: COMMAND_TYPES.MOVE_POINT,
        pointId: 'missing',
        to: { x: 1, y: 1, z: 1 },
      }),
    );

    expect(error.code).toBe(DOMAIN_ERROR_CODES.ENTITY_NOT_FOUND);
  });

  it('fails with NO_OP_COMMAND when position does not change', () => {
    const document = docWith([{ id: 'p1', x: 1, y: 2, z: 3 }]);

    const error = expectError(
      applyCommand(document, {
        type: COMMAND_TYPES.MOVE_POINT,
        pointId: 'p1',
        to: { x: 1, y: 2, z: 3 },
      }),
    );

    expect(error.code).toBe(DOMAIN_ERROR_CODES.NO_OP_COMMAND);
  });

  it('keep-both by default allows moving onto another point position', () => {
    const document = docWith([
      { id: 'a', x: 0, y: 0, z: 0 },
      { id: 'b', x: 1, y: 2, z: 3 },
    ]);

    const result = expectOk(
      applyCommand(document, {
        type: COMMAND_TYPES.MOVE_POINT,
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
        type: COMMAND_TYPES.MOVE_POINT,
        pointId: 'a',
        to: { x: 1, y: 2, z: 3 },
        collision: COLLISION_MODES.KEEP_BOTH,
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
        type: COMMAND_TYPES.MOVE_POINT,
        pointId: 'source',
        to: { x: 1, y: 2, z: 3 },
        collision: COLLISION_MODES.MERGE,
      }),
    );

    expect(result.document.points).toEqual([
      { id: 'target', x: 1, y: 2, z: 3 },
      { id: 'other', x: 9, y: 9, z: 9 },
    ]);
    expect(result.inverse).toEqual({
      type: COMMAND_TYPES.BATCH,
      commands: [
        {
          type: COMMAND_TYPES.CREATE_POINT,
          point: { id: 'source', x: 0, y: 0, z: 0 },
          index: 0,
        },
      ],
    });
  });

  it('merge to a free position behaves like a normal move', () => {
    const document = docWith([{ id: 'p1', x: 0, y: 0, z: 0 }]);

    const result = expectOk(
      applyCommand(document, {
        type: COMMAND_TYPES.MOVE_POINT,
        pointId: 'p1',
        to: { x: 5, y: 6, z: 7 },
        collision: COLLISION_MODES.MERGE,
      }),
    );

    expect(result.document.points).toEqual([{ id: 'p1', x: 5, y: 6, z: 7 }]);
    expect(result.inverse).toEqual({
      type: COMMAND_TYPES.MOVE_POINT,
      pointId: 'p1',
      to: { x: 0, y: 0, z: 0 },
      collision: COLLISION_MODES.KEEP_BOTH,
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
        type: COMMAND_TYPES.MOVE_POINT,
        pointId: 'source',
        to: { x: 1, y: 1, z: 1 },
        collision: COLLISION_MODES.MERGE,
      }),
    );

    expect(error.code).toBe(DOMAIN_ERROR_CODES.AMBIGUOUS_MERGE);
    expect(document.points).toHaveLength(3); // unchanged
  });
});

describe('delete-entity', () => {
  it('removes the point and preserves relative order of remaining points', () => {
    const document = docWith([
      { id: 'a', x: 0, y: 0, z: 0 },
      { id: 'b', x: 1, y: 0, z: 0 },
      { id: 'c', x: 2, y: 0, z: 0 },
    ]);

    const result = expectOk(
      applyCommand(document, { type: COMMAND_TYPES.DELETE_ENTITY, entityId: 'b' }),
    );

    expect(result.document.points).toEqual([
      { id: 'a', x: 0, y: 0, z: 0 },
      { id: 'c', x: 2, y: 0, z: 0 },
    ]);
    expect(result.inverse).toEqual({
      type: COMMAND_TYPES.CREATE_POINT,
      point: { id: 'b', x: 1, y: 0, z: 0 },
      index: 1,
    });
  });

  it('fails with ENTITY_NOT_FOUND when point does not exist', () => {
    const error = expectError(
      applyCommand(createEmptyDocument(), {
        type: COMMAND_TYPES.DELETE_ENTITY,
        entityId: 'missing',
      }),
    );
    expect(error.code).toBe(DOMAIN_ERROR_CODES.ENTITY_NOT_FOUND);
  });
});

describe('reversibility', () => {
  it('create-point inverse restores original document', () => {
    const original = docWith([{ id: 'a', x: 0, y: 0, z: 0 }]);
    const command: Command = {
      type: COMMAND_TYPES.CREATE_POINT,
      point: { id: 'b', x: 1, y: 2, z: 3 },
    };

    const applied = expectOk(applyCommand(original, command));
    const restored = expectOk(applyCommand(applied.document, applied.inverse));

    expect(restored.document).toEqual(original);
  });

  it('move-point inverse restores original document', () => {
    const original = docWith([{ id: 'p1', x: 1, y: 2, z: 3 }]);
    const applied = expectOk(
      applyCommand(original, {
        type: COMMAND_TYPES.MOVE_POINT,
        pointId: 'p1',
        to: { x: 9, y: 8, z: 7 },
      }),
    );
    const restored = expectOk(applyCommand(applied.document, applied.inverse));

    expect(restored.document).toEqual(original);
  });

  it('delete-entity inverse restores original document including order', () => {
    const original = docWith([
      { id: 'a', x: 0, y: 0, z: 0 },
      { id: 'b', x: 1, y: 0, z: 0 },
      { id: 'c', x: 2, y: 0, z: 0 },
    ]);
    const applied = expectOk(
      applyCommand(original, { type: COMMAND_TYPES.DELETE_ENTITY, entityId: 'b' }),
    );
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
        type: COMMAND_TYPES.MOVE_POINT,
        pointId: 'source',
        to: { x: 1, y: 2, z: 3 },
        collision: COLLISION_MODES.MERGE,
      }),
    );
    const restored = expectOk(applyCommand(applied.document, applied.inverse));

    expect(restored.document).toEqual(original);
  });

  it('merge reassigns source dependents to target, deduplicates, and restores exactly', () => {
    const original: Document = {
      schemaVersion: SCHEMA_VERSION,
      lines: [],
      segments: [],
      points: [
        { id: 'source', x: 0, y: 0, z: 0 },
        { id: 'target', x: 1, y: 0, z: 0 },
        { id: 'dep', x: 2, y: 0, z: 0 },
        { id: 'both', x: 3, y: 0, z: 0 },
        { id: 'other', x: 4, y: 0, z: 0 },
      ],
      dependencies: [
        { entityId: 'dep', dependsOn: 'source' },
        { entityId: 'other', dependsOn: 'dep' },
        { entityId: 'both', dependsOn: 'source' },
        { entityId: 'both', dependsOn: 'target' },
        { entityId: 'source', dependsOn: 'target' },
      ],
    };

    const applied = expectOk(
      applyCommand(original, {
        type: COMMAND_TYPES.MOVE_POINT,
        pointId: 'source',
        to: { x: 1, y: 0, z: 0 },
        collision: COLLISION_MODES.MERGE,
      }),
    );

    expect(applied.document.points.map((point) => point.id)).toEqual([
      'target',
      'dep',
      'both',
      'other',
    ]);
    expect(applied.document.dependencies).toEqual([
      { entityId: 'dep', dependsOn: 'target' },
      { entityId: 'other', dependsOn: 'dep' },
      { entityId: 'both', dependsOn: 'target' },
    ]);
    expect(applied.inverse.type).toBe(COMMAND_TYPES.BATCH);
    expect(expectOk(applyCommand(applied.document, applied.inverse)).document).toEqual(original);
  });

  it('merge rejects when target depends on source with DEPENDENCY_CYCLE', () => {
    const original: Document = {
      schemaVersion: SCHEMA_VERSION,
      lines: [],
      segments: [],
      points: [
        { id: 'source', x: 0, y: 0, z: 0 },
        { id: 'mid', x: 1, y: 0, z: 0 },
        { id: 'target', x: 2, y: 0, z: 0 },
      ],
      dependencies: [
        { entityId: 'mid', dependsOn: 'source' },
        { entityId: 'target', dependsOn: 'mid' },
      ],
    };

    const error = expectError(
      applyCommand(original, {
        type: COMMAND_TYPES.MOVE_POINT,
        pointId: 'source',
        to: { x: 2, y: 0, z: 0 },
        collision: COLLISION_MODES.MERGE,
      }),
    );

    expect(error.code).toBe(DOMAIN_ERROR_CODES.DEPENDENCY_CYCLE);
    expect(error.relatedIds).toEqual(['mid', 'target']);
    expect(original.points).toHaveLength(3);
    expect(original.dependencies).toHaveLength(2);
  });

  it('merge to a free destination does not rewrite dependencies', () => {
    const original: Document = {
      schemaVersion: SCHEMA_VERSION,
      lines: [],
      segments: [],
      points: [
        { id: 'p1', x: 0, y: 0, z: 0 },
        { id: 'p2', x: 1, y: 0, z: 0 },
      ],
      dependencies: [{ entityId: 'p2', dependsOn: 'p1' }],
    };

    const applied = expectOk(
      applyCommand(original, {
        type: COMMAND_TYPES.MOVE_POINT,
        pointId: 'p1',
        to: { x: 5, y: 0, z: 0 },
        collision: COLLISION_MODES.MERGE,
      }),
    );

    expect(applied.document.dependencies).toEqual(original.dependencies);
    expect(applied.inverse).toEqual({
      type: COMMAND_TYPES.MOVE_POINT,
      pointId: 'p1',
      to: { x: 0, y: 0, z: 0 },
      collision: COLLISION_MODES.KEEP_BOTH,
    });
  });
});

describe('history', () => {
  it('uses default limit 100', () => {
    const history = expectOk(createHistory());
    expect(history).toEqual({ past: [], future: [], limit: 100 });
  });

  it('accepts configurable limit', () => {
    const history = expectOk(createHistory(5));
    expect(history.limit).toBe(5);
  });

  it('rejects invalid history limits', () => {
    expect(expectError(createHistory(0)).code).toBe(DOMAIN_ERROR_CODES.INVALID_COMMAND);
    expect(expectError(createHistory(-1)).code).toBe(DOMAIN_ERROR_CODES.INVALID_COMMAND);
    expect(expectError(createHistory(1.5)).code).toBe(DOMAIN_ERROR_CODES.INVALID_COMMAND);
    expect(expectError(createHistory(Number.POSITIVE_INFINITY)).code).toBe(
      DOMAIN_ERROR_CODES.INVALID_COMMAND,
    );
  });

  it('executeCommand adds inverse to past and clears future', () => {
    const document = createEmptyDocument();
    const history = expectOk(createHistory());
    const command: Command = {
      type: COMMAND_TYPES.CREATE_POINT,
      point: { id: 'p1', x: 1, y: 2, z: 3 },
    };

    const executed = expectOk(executeCommand(document, history, command));

    expect(executed.document.points).toEqual([{ id: 'p1', x: 1, y: 2, z: 3 }]);
    expect(executed.history.past).toEqual([{ type: COMMAND_TYPES.DELETE_ENTITY, entityId: 'p1' }]);
    expect(executed.history.future).toEqual([]);
    expect(executed.history.limit).toBe(100);
    expect(document.points).toEqual([]);
    expect(history.past).toEqual([]);
  });

  it('executeCommand clears redo future after a new command', () => {
    const doc0 = createEmptyDocument();
    const h0 = expectOk(createHistory());
    const c1: Command = { type: COMMAND_TYPES.CREATE_POINT, point: { id: 'p1', x: 0, y: 0, z: 0 } };
    const c2: Command = { type: COMMAND_TYPES.CREATE_POINT, point: { id: 'p2', x: 1, y: 0, z: 0 } };

    const s1 = expectOk(executeCommand(doc0, h0, c1));
    const undone = expectOk(undo(s1.document, s1.history));
    expect(undone.history.future).toHaveLength(1);

    const branched = expectOk(executeCommand(undone.document, undone.history, c2));
    expect(branched.history.future).toEqual([]);
    expect(branched.history.past).toHaveLength(1);
    expect(branched.document.points.map((p) => p.id)).toEqual(['p2']);
  });

  it('undo and redo move commands linearly and restore document', () => {
    const doc0 = createEmptyDocument();
    const h0 = expectOk(createHistory());
    const c1: Command = { type: COMMAND_TYPES.CREATE_POINT, point: { id: 'p1', x: 0, y: 0, z: 0 } };
    const c2: Command = { type: COMMAND_TYPES.MOVE_POINT, pointId: 'p1', to: { x: 5, y: 0, z: 0 } };

    const s1 = expectOk(executeCommand(doc0, h0, c1));
    const s2 = expectOk(executeCommand(s1.document, s1.history, c2));

    const undone1 = expectOk(undo(s2.document, s2.history));
    expect(undone1.document.points).toEqual([{ id: 'p1', x: 0, y: 0, z: 0 }]);
    expect(undone1.history.past).toHaveLength(1);
    expect(undone1.history.future).toHaveLength(1);

    const undone2 = expectOk(undo(undone1.document, undone1.history));
    expect(undone2.document).toEqual(doc0);
    expect(undone2.history.past).toHaveLength(0);
    expect(undone2.history.future).toHaveLength(2);

    const redone1 = expectOk(redo(undone2.document, undone2.history));
    expect(redone1.document.points).toEqual([{ id: 'p1', x: 0, y: 0, z: 0 }]);

    const redone2 = expectOk(redo(redone1.document, redone1.history));
    expect(redone2.document).toEqual(s2.document);
    expect(redone2.history.future).toHaveLength(0);
    expect(redone2.history.past).toHaveLength(2);
  });

  it('discards oldest undo when limit is exceeded and keeps most recent', () => {
    const h0 = expectOk(createHistory(2));
    let state = { document: createEmptyDocument(), history: h0 };

    state = expectOk(
      executeCommand(state.document, state.history, {
        type: COMMAND_TYPES.CREATE_POINT,
        point: { id: 'p1', x: 0, y: 0, z: 0 },
      }),
    );
    state = expectOk(
      executeCommand(state.document, state.history, {
        type: COMMAND_TYPES.CREATE_POINT,
        point: { id: 'p2', x: 1, y: 0, z: 0 },
      }),
    );
    state = expectOk(
      executeCommand(state.document, state.history, {
        type: COMMAND_TYPES.CREATE_POINT,
        point: { id: 'p3', x: 2, y: 0, z: 0 },
      }),
    );

    expect(state.history.past).toHaveLength(2);
    expect(state.document.points.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);

    const undo1 = expectOk(undo(state.document, state.history));
    expect(undo1.document.points.map((p) => p.id)).toEqual(['p1', 'p2']);
    const undo2 = expectOk(undo(undo1.document, undo1.history));
    expect(undo2.document.points.map((p) => p.id)).toEqual(['p1']);

    const undo3 = undo(undo2.document, undo2.history);
    expect(expectError(undo3).code).toBe(DOMAIN_ERROR_CODES.INVALID_COMMAND);
    // p1 creation was discarded from undo history when limit exceeded
    expect(undo2.document.points.map((p) => p.id)).toEqual(['p1']);
  });

  it('returns typed error when undo/redo unavailable', () => {
    const document = createEmptyDocument();
    const history = expectOk(createHistory());

    expect(expectError(undo(document, history)).code).toBe(DOMAIN_ERROR_CODES.INVALID_COMMAND);
    expect(expectError(redo(document, history)).code).toBe(DOMAIN_ERROR_CODES.INVALID_COMMAND);
  });

  it('undo/redo works for merge move-point and restores original order', () => {
    const original = docWith([
      { id: 'source', x: 0, y: 0, z: 0 },
      { id: 'target', x: 1, y: 2, z: 3 },
      { id: 'other', x: 9, y: 9, z: 9 },
    ]);
    const history = expectOk(createHistory());

    const moved = expectOk(
      executeCommand(original, history, {
        type: COMMAND_TYPES.MOVE_POINT,
        pointId: 'source',
        to: { x: 1, y: 2, z: 3 },
        collision: COLLISION_MODES.MERGE,
      }),
    );

    expect(moved.document.points).toEqual([
      { id: 'target', x: 1, y: 2, z: 3 },
      { id: 'other', x: 9, y: 9, z: 9 },
    ]);

    const undone = expectOk(undo(moved.document, moved.history));
    expect(undone.document).toEqual(original);

    const redone = expectOk(redo(undone.document, undone.history));
    expect(redone.document).toEqual(moved.document);
    expect(redone.history.past).toHaveLength(1);
    expect(redone.history.future).toHaveLength(0);
  });
});

describe('set-dependencies', () => {
  it('adds a dependency block and its inverse removes it', () => {
    const original = docWith([
      { id: 'a', x: 0, y: 0, z: 0 },
      { id: 'b', x: 1, y: 0, z: 0 },
    ]);

    const applied = expectOk(
      applyCommand(original, {
        type: COMMAND_TYPES.SET_DEPENDENCIES,
        entityId: 'b',
        dependsOn: ['a'],
      }),
    );

    expect(applied.document.dependencies).toEqual([{ entityId: 'b', dependsOn: 'a' }]);
    expect(applied.inverse).toEqual({
      type: COMMAND_TYPES.SET_DEPENDENCIES,
      entityId: 'b',
      dependsOn: [],
    });
    expect(expectOk(applyCommand(applied.document, applied.inverse)).document).toEqual(original);
    expect(original.dependencies).toEqual([]);
  });

  it('replaces an existing block in place and restores exact edge order on undo', () => {
    const original: Document = {
      ...docWith([
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 1, y: 0, z: 0 },
        { id: 'c', x: 2, y: 0, z: 0 },
      ]),
      dependencies: [
        { entityId: 'b', dependsOn: 'a' },
        { entityId: 'c', dependsOn: 'b' },
      ],
    };

    const applied = expectOk(
      applyCommand(original, {
        type: COMMAND_TYPES.SET_DEPENDENCIES,
        entityId: 'c',
        dependsOn: ['a', 'b'],
      }),
    );

    expect(applied.document.dependencies).toEqual([
      { entityId: 'b', dependsOn: 'a' },
      { entityId: 'c', dependsOn: 'a' },
      { entityId: 'c', dependsOn: 'b' },
    ]);
    expect(expectOk(applyCommand(applied.document, applied.inverse)).document).toEqual(original);
  });

  it('inserts a block at the requested index and restores the previous index', () => {
    const original: Document = {
      ...docWith([
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 1, y: 0, z: 0 },
        { id: 'c', x: 2, y: 0, z: 0 },
      ]),
      dependencies: [{ entityId: 'c', dependsOn: 'a' }],
    };

    const applied = expectOk(
      applyCommand(original, {
        type: COMMAND_TYPES.SET_DEPENDENCIES,
        entityId: 'b',
        dependsOn: ['a'],
        index: 0,
      }),
    );

    expect(applied.document.dependencies).toEqual([
      { entityId: 'b', dependsOn: 'a' },
      { entityId: 'c', dependsOn: 'a' },
    ]);
    expect(expectOk(applyCommand(applied.document, applied.inverse)).document).toEqual(original);
  });

  it('returns NO_OP_COMMAND when dependency list is identical in content and order', () => {
    const original: Document = {
      ...docWith([
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 1, y: 0, z: 0 },
      ]),
      dependencies: [{ entityId: 'b', dependsOn: 'a' }],
    };

    const error = expectError(
      applyCommand(original, {
        type: COMMAND_TYPES.SET_DEPENDENCIES,
        entityId: 'b',
        dependsOn: ['a'],
      }),
    );
    expect(error.code).toBe(DOMAIN_ERROR_CODES.NO_OP_COMMAND);
  });

  it('rejects duplicate dependency ids with INVALID_COMMAND', () => {
    const original = docWith([
      { id: 'a', x: 0, y: 0, z: 0 },
      { id: 'b', x: 1, y: 0, z: 0 },
    ]);

    const error = expectError(
      applyCommand(original, {
        type: COMMAND_TYPES.SET_DEPENDENCIES,
        entityId: 'b',
        dependsOn: ['a', 'a'],
      }),
    );
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_COMMAND);
    expect(original.dependencies).toEqual([]);
  });

  it('rejects nonexistent endpoints with ENTITY_NOT_FOUND', () => {
    const original = docWith([{ id: 'a', x: 0, y: 0, z: 0 }]);

    expect(
      expectError(
        applyCommand(original, {
          type: COMMAND_TYPES.SET_DEPENDENCIES,
          entityId: 'ghost',
          dependsOn: ['a'],
        }),
      ).code,
    ).toBe(DOMAIN_ERROR_CODES.ENTITY_NOT_FOUND);

    expect(
      expectError(
        applyCommand(original, {
          type: COMMAND_TYPES.SET_DEPENDENCIES,
          entityId: 'a',
          dependsOn: ['ghost'],
        }),
      ).code,
    ).toBe(DOMAIN_ERROR_CODES.ENTITY_NOT_FOUND);
  });

  it('rejects self-dependencies and indirect cycles with DEPENDENCY_CYCLE and relatedIds', () => {
    const original: Document = {
      ...docWith([
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 1, y: 0, z: 0 },
        { id: 'c', x: 2, y: 0, z: 0 },
      ]),
      dependencies: [
        { entityId: 'b', dependsOn: 'a' },
        { entityId: 'c', dependsOn: 'b' },
      ],
    };

    const selfError = expectError(
      applyCommand(original, {
        type: COMMAND_TYPES.SET_DEPENDENCIES,
        entityId: 'a',
        dependsOn: ['a'],
      }),
    );
    expect(selfError.code).toBe(DOMAIN_ERROR_CODES.DEPENDENCY_CYCLE);
    expect(selfError.relatedIds).toEqual(['a']);

    const indirectError = expectError(
      applyCommand(original, {
        type: COMMAND_TYPES.SET_DEPENDENCIES,
        entityId: 'a',
        dependsOn: ['c'],
      }),
    );
    expect(indirectError.code).toBe(DOMAIN_ERROR_CODES.DEPENDENCY_CYCLE);
    expect(indirectError.relatedIds).toEqual(['a', 'c', 'b']);
  });

  it('rejects an out-of-range index with INVALID_COMMAND', () => {
    const original = docWith([
      { id: 'a', x: 0, y: 0, z: 0 },
      { id: 'b', x: 1, y: 0, z: 0 },
    ]);

    const tooLarge = expectError(
      applyCommand(original, {
        type: COMMAND_TYPES.SET_DEPENDENCIES,
        entityId: 'b',
        dependsOn: ['a'],
        index: 2,
      }),
    );
    expect(tooLarge.code).toBe(DOMAIN_ERROR_CODES.INVALID_COMMAND);

    const negative = expectError(
      applyCommand(original, {
        type: COMMAND_TYPES.SET_DEPENDENCIES,
        entityId: 'b',
        dependsOn: ['a'],
        index: -1,
      }),
    );
    expect(negative.code).toBe(DOMAIN_ERROR_CODES.INVALID_COMMAND);
  });

  it('undo and redo set-dependencies as a single history entry', () => {
    const original = docWith([
      { id: 'a', x: 0, y: 0, z: 0 },
      { id: 'b', x: 1, y: 0, z: 0 },
    ]);
    const history = expectOk(createHistory());

    const executed = expectOk(
      executeCommand(original, history, {
        type: COMMAND_TYPES.SET_DEPENDENCIES,
        entityId: 'b',
        dependsOn: ['a'],
      }),
    );
    expect(executed.document.dependencies).toEqual([{ entityId: 'b', dependsOn: 'a' }]);
    expect(executed.history.past).toHaveLength(1);

    const undone = expectOk(undo(executed.document, executed.history));
    expect(undone.document).toEqual(original);

    const redone = expectOk(redo(undone.document, undone.history));
    expect(redone.document).toEqual(executed.document);
  });
});

describe('batch', () => {
  it('rejects empty batches and nested batches with INVALID_COMMAND', () => {
    const empty = expectError(
      applyCommand(createEmptyDocument(), { type: COMMAND_TYPES.BATCH, commands: [] }),
    );
    expect(empty.code).toBe(DOMAIN_ERROR_CODES.INVALID_COMMAND);

    const nestedCommand = {
      type: COMMAND_TYPES.BATCH,
      commands: [{ type: COMMAND_TYPES.BATCH, commands: [] }],
    } as unknown as Command;
    const nested = expectError(applyCommand(createEmptyDocument(), nestedCommand));
    expect(nested.code).toBe(DOMAIN_ERROR_CODES.INVALID_COMMAND);
  });

  it('applies subcommands in order and returns a flat inverse in reverse order', () => {
    const original = createEmptyDocument();
    const command: Command = {
      type: COMMAND_TYPES.BATCH,
      commands: [
        { type: COMMAND_TYPES.CREATE_POINT, point: { id: 'a', x: 0, y: 0, z: 0 } },
        { type: COMMAND_TYPES.CREATE_POINT, point: { id: 'b', x: 1, y: 0, z: 0 } },
        {
          type: COMMAND_TYPES.SET_DEPENDENCIES,
          entityId: 'b',
          dependsOn: ['a'],
        },
      ],
    };

    const applied = expectOk(applyCommand(original, command));
    expect(applied.document.points.map((point) => point.id)).toEqual(['a', 'b']);
    expect(applied.document.dependencies).toEqual([{ entityId: 'b', dependsOn: 'a' }]);
    expect(applied.inverse).toEqual({
      type: COMMAND_TYPES.BATCH,
      commands: [
        {
          type: COMMAND_TYPES.SET_DEPENDENCIES,
          entityId: 'b',
          dependsOn: [],
        },
        { type: COMMAND_TYPES.DELETE_ENTITY, entityId: 'b' },
        { type: COMMAND_TYPES.DELETE_ENTITY, entityId: 'a' },
      ],
    });
    expect(expectOk(applyCommand(applied.document, applied.inverse)).document).toEqual(original);
    expect(original.points).toEqual([]);
    expect(original.dependencies).toEqual([]);
  });

  it('fails atomically without changing document or history when a subcommand fails', () => {
    const original = createEmptyDocument();
    const history = expectOk(createHistory());
    const command: Command = {
      type: COMMAND_TYPES.BATCH,
      commands: [
        { type: COMMAND_TYPES.CREATE_POINT, point: { id: 'a', x: 0, y: 0, z: 0 } },
        { type: COMMAND_TYPES.CREATE_POINT, point: { id: 'a', x: 1, y: 0, z: 0 } },
      ],
    };

    const error = expectError(executeCommand(original, history, command));
    expect(error.code).toBe(DOMAIN_ERROR_CODES.DUPLICATE_ID);
    expect(original).toEqual(createEmptyDocument());
    expect(history).toEqual({ past: [], future: [], limit: 100 });
  });

  it('counts as a single history entry and undoes/redoes completely', () => {
    const original = createEmptyDocument();
    const history = expectOk(createHistory());
    const command: Command = {
      type: COMMAND_TYPES.BATCH,
      commands: [
        { type: COMMAND_TYPES.CREATE_POINT, point: { id: 'a', x: 0, y: 0, z: 0 } },
        { type: COMMAND_TYPES.CREATE_POINT, point: { id: 'b', x: 1, y: 0, z: 0 } },
      ],
    };

    const executed = expectOk(executeCommand(original, history, command));
    expect(executed.history.past).toHaveLength(1);
    expect(executed.document.points.map((point) => point.id)).toEqual(['a', 'b']);

    const undone = expectOk(undo(executed.document, executed.history));
    expect(undone.document).toEqual(original);
    expect(undone.history.future).toHaveLength(1);

    const redone = expectOk(redo(undone.document, undone.history));
    expect(redone.document).toEqual(executed.document);
    expect(redone.history.future).toEqual([]);
  });
});

describe('delete-entity with dependents', () => {
  const chain: Document = {
    schemaVersion: SCHEMA_VERSION,
    lines: [],
    segments: [],
    points: [
      { id: 'root', x: 0, y: 0, z: 0 },
      { id: 'a', x: 1, y: 0, z: 0 },
      { id: 'b', x: 2, y: 0, z: 0 },
      { id: 'c', x: 3, y: 0, z: 0 },
      { id: 'other', x: 4, y: 0, z: 0 },
    ],
    dependencies: [
      { entityId: 'a', dependsOn: 'root' },
      { entityId: 'other', dependsOn: 'root' },
      { entityId: 'b', dependsOn: 'a' },
      { entityId: 'c', dependsOn: 'b' },
    ],
  };

  it('rejects by default with HAS_DEPENDENTS and all transitive dependents in relatedIds', () => {
    const history = expectOk(createHistory());
    const error = expectError(
      executeCommand(chain, history, {
        type: COMMAND_TYPES.DELETE_ENTITY,
        entityId: 'root',
      }),
    );

    expect(error.code).toBe(DOMAIN_ERROR_CODES.HAS_DEPENDENTS);
    expect(error.relatedIds).toEqual(expect.arrayContaining(['a', 'b', 'c', 'other']));
    expect(error.relatedIds).toHaveLength(4);
    expect(chain.dependencies).toHaveLength(4);
    expect(history.past).toEqual([]);
  });

  it('rejects with explicit reject policy and leaves document intact', () => {
    const error = expectError(
      applyCommand(chain, {
        type: COMMAND_TYPES.DELETE_ENTITY,
        entityId: 'a',
        onDependents: 'reject',
      }),
    );
    expect(error.code).toBe(DOMAIN_ERROR_CODES.HAS_DEPENDENTS);
    expect(error.relatedIds).toEqual(['b', 'c']);
  });

  it('rejects an invalid policy with INVALID_COMMAND', () => {
    const error = expectError(
      applyCommand(chain, {
        type: COMMAND_TYPES.DELETE_ENTITY,
        entityId: 'c',
        onDependents: 'force' as 'reject',
      }),
    );
    expect(error.code).toBe(DOMAIN_ERROR_CODES.INVALID_COMMAND);
  });

  it('deletes a leaf with its own dependency block and restores exact edge order', () => {
    const original = chain;
    const applied = expectOk(
      applyCommand(original, {
        type: COMMAND_TYPES.DELETE_ENTITY,
        entityId: 'other',
      }),
    );

    expect(applied.document.points.map((point) => point.id)).toEqual(['root', 'a', 'b', 'c']);
    expect(applied.document.dependencies).toEqual([
      { entityId: 'a', dependsOn: 'root' },
      { entityId: 'b', dependsOn: 'a' },
      { entityId: 'c', dependsOn: 'b' },
    ]);
    expect(expectOk(applyCommand(applied.document, applied.inverse)).document).toEqual(original);
  });

  it('cascades root and transitive dependents, preserving survivor order and exact inverse', () => {
    const original: Document = {
      ...chain,
      dependencies: [
        { entityId: 'a', dependsOn: 'root' },
        { entityId: 'a', dependsOn: 'other' },
        { entityId: 'other', dependsOn: 'root' },
        { entityId: 'b', dependsOn: 'a' },
        { entityId: 'c', dependsOn: 'b' },
        { entityId: 'c', dependsOn: 'other' },
      ],
    };
    const history = expectOk(createHistory());

    const applied = expectOk(
      executeCommand(original, history, {
        type: COMMAND_TYPES.DELETE_ENTITY,
        entityId: 'root',
        onDependents: 'cascade',
      }),
    );

    expect(applied.document.points).toEqual([]);
    expect(applied.document.dependencies).toEqual([]);
    expect(applied.history.past).toHaveLength(1);

    const undone = expectOk(undo(applied.document, applied.history));
    expect(undone.document).toEqual(original);

    const redone = expectOk(redo(undone.document, undone.history));
    expect(redone.document).toEqual(applied.document);
  });

  it('cascade preserves surviving points and remaining edges and restores exact order', () => {
    const original: Document = {
      schemaVersion: SCHEMA_VERSION,
      lines: [],
      segments: [],
      points: [
        { id: 's1', x: 0, y: 0, z: 0 },
        { id: 'root', x: 1, y: 0, z: 0 },
        { id: 'a', x: 2, y: 0, z: 0 },
        { id: 's2', x: 3, y: 0, z: 0 },
        { id: 'b', x: 4, y: 0, z: 0 },
        { id: 's3', x: 5, y: 0, z: 0 },
      ],
      dependencies: [
        { entityId: 's2', dependsOn: 's1' },
        { entityId: 'a', dependsOn: 's1' },
        { entityId: 'a', dependsOn: 'root' },
        { entityId: 's3', dependsOn: 's2' },
        { entityId: 'b', dependsOn: 'a' },
        { entityId: 'b', dependsOn: 's2' },
      ],
    };

    const applied = expectOk(
      applyCommand(original, {
        type: COMMAND_TYPES.DELETE_ENTITY,
        entityId: 'root',
        onDependents: 'cascade',
      }),
    );

    expect(applied.document.points.map((point) => point.id)).toEqual(['s1', 's2', 's3']);
    expect(applied.document.dependencies).toEqual([
      { entityId: 's2', dependsOn: 's1' },
      { entityId: 's3', dependsOn: 's2' },
    ]);
    expect(applied.inverse.type).toBe(COMMAND_TYPES.BATCH);
    expect(expectOk(applyCommand(applied.document, applied.inverse)).document).toEqual(original);
  });

  it('cascade keeps unrelated points and edges in relative order and inverts exactly', () => {
    const original: Document = {
      schemaVersion: SCHEMA_VERSION,
      lines: [],
      segments: [],
      points: [
        { id: 'survivor1', x: 0, y: 0, z: 0 },
        { id: 'root', x: 1, y: 0, z: 0 },
        { id: 'dep', x: 2, y: 0, z: 0 },
        { id: 'survivor2', x: 3, y: 0, z: 0 },
        { id: 'dep2', x: 4, y: 0, z: 0 },
        { id: 'survivor3', x: 5, y: 0, z: 0 },
      ],
      dependencies: [
        { entityId: 'dep', dependsOn: 'root' },
        { entityId: 'dep', dependsOn: 'survivor1' },
        { entityId: 'survivor2', dependsOn: 'survivor1' },
        { entityId: 'dep2', dependsOn: 'dep' },
        { entityId: 'survivor3', dependsOn: 'survivor2' },
      ],
    };

    const applied = expectOk(
      applyCommand(original, {
        type: COMMAND_TYPES.DELETE_ENTITY,
        entityId: 'root',
        onDependents: 'cascade',
      }),
    );

    expect(applied.document.points.map((point) => point.id)).toEqual([
      'survivor1',
      'survivor2',
      'survivor3',
    ]);
    expect(applied.document.dependencies).toEqual([
      { entityId: 'survivor2', dependsOn: 'survivor1' },
      { entityId: 'survivor3', dependsOn: 'survivor2' },
    ]);
    expect(applied.inverse.type).toBe(COMMAND_TYPES.BATCH);
    expect(expectOk(applyCommand(applied.document, applied.inverse)).document).toEqual(original);
  });
});

function shiftX(seen: EntityId[] = [], skip: EntityId[] = []): RecomputeEntity {
  return (document, entityId) => {
    seen.push(entityId);
    if (skip.includes(entityId)) {
      return { ok: true, value: null };
    }
    const point = document.points.find((candidate) => candidate.id === entityId);
    if (!point) {
      return {
        ok: false,
        error: {
          code: DOMAIN_ERROR_CODES.ENTITY_NOT_FOUND,
          message: `Point not found: ${entityId}`,
        },
      };
    }
    return {
      ok: true,
      value: {
        type: COMMAND_TYPES.MOVE_POINT,
        pointId: entityId,
        to: { x: point.x + 1, y: point.y, z: point.z },
        collision: COLLISION_MODES.KEEP_BOTH,
      },
    };
  };
}

describe('propagateChange', () => {
  it('calls the handler in topological order, skips null and returns a single flat inverse', () => {
    const original: Document = {
      schemaVersion: SCHEMA_VERSION,
      lines: [],
      segments: [],
      points: [
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 0, y: 0, z: 0 },
        { id: 'c', x: 0, y: 0, z: 0 },
        { id: 'd', x: 0, y: 0, z: 0 },
      ],
      dependencies: [
        { entityId: 'b', dependsOn: 'a' },
        { entityId: 'c', dependsOn: 'a' },
        { entityId: 'd', dependsOn: 'b' },
        { entityId: 'd', dependsOn: 'c' },
      ],
    };
    const seen: EntityId[] = [];

    const propagated = expectOk(propagateChange(original, ['a'], shiftX(seen, ['c'])));

    expect(seen).toEqual(['b', 'c', 'd']);
    expect(propagated.document.points.map((point) => [point.id, point.x])).toEqual([
      ['a', 0],
      ['b', 1],
      ['c', 0],
      ['d', 1],
    ]);
    expect(propagated.inverse?.type).toBe(COMMAND_TYPES.BATCH);
    expect(
      expectOk(applyCommand(propagated.document, propagated.inverse as Command)).document,
    ).toEqual(original);
    expect(original.points.map((point) => point.x)).toEqual([0, 0, 0, 0]);
  });

  it('returns a null inverse when no entity changes', () => {
    const original: Document = {
      ...docWith([
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 0, y: 0, z: 0 },
      ]),
      dependencies: [{ entityId: 'b', dependsOn: 'a' }],
    };

    const propagated = expectOk(
      propagateChange(original, ['a'], () => ({ ok: true, value: null })),
    );
    expect(propagated.document).toEqual(original);
    expect(propagated.inverse).toBeNull();
  });

  it('returns a single primitive inverse when only one entity changes', () => {
    const original: Document = {
      ...docWith([
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 0, y: 0, z: 0 },
      ]),
      dependencies: [{ entityId: 'b', dependsOn: 'a' }],
    };

    const propagated = expectOk(propagateChange(original, ['a'], shiftX([])));
    expect(propagated.inverse).toEqual({
      type: COMMAND_TYPES.MOVE_POINT,
      pointId: 'b',
      to: { x: 0, y: 0, z: 0 },
      collision: COLLISION_MODES.KEEP_BOTH,
    });
    expect(
      expectOk(applyCommand(propagated.document, propagated.inverse as Command)).document,
    ).toEqual(original);
  });

  it('rejects invalid or missing changed ids without mutating the document', () => {
    const original = docWith([{ id: 'a', x: 0, y: 0, z: 0 }]);
    expect(expectError(propagateChange(original, [''], shiftX([]))).code).toBe(
      DOMAIN_ERROR_CODES.INVALID_COMMAND,
    );
    expect(expectError(propagateChange(original, ['missing'], shiftX([]))).code).toBe(
      DOMAIN_ERROR_CODES.ENTITY_NOT_FOUND,
    );
    expect(original.points).toHaveLength(1);
  });

  it('aborts with a typed error when the callback fails', () => {
    const original: Document = {
      ...docWith([
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 0, y: 0, z: 0 },
      ]),
      dependencies: [{ entityId: 'b', dependsOn: 'a' }],
    };
    const recompute: RecomputeEntity = () => ({
      ok: false,
      error: { code: DOMAIN_ERROR_CODES.NO_OP_COMMAND, message: 'Cannot recompute' },
    });

    expect(expectError(propagateChange(original, ['a'], recompute)).code).toBe(
      DOMAIN_ERROR_CODES.NO_OP_COMMAND,
    );
    expect(original.points.map((point) => point.x)).toEqual([0, 0]);
  });

  it('aborts with a typed error when a command returned by the callback fails', () => {
    const original: Document = {
      ...docWith([
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 1, y: 0, z: 0 },
        { id: 'c', x: 9, y: 9, z: 9 },
        { id: 'd', x: 9, y: 9, z: 9 },
      ]),
      dependencies: [{ entityId: 'b', dependsOn: 'a' }],
    };
    const recompute: RecomputeEntity = () => ({
      ok: true,
      value: {
        type: COMMAND_TYPES.MOVE_POINT,
        pointId: 'b',
        to: { x: 9, y: 9, z: 9 },
        collision: COLLISION_MODES.MERGE,
      },
    });

    expect(expectError(propagateChange(original, ['a'], recompute)).code).toBe(
      DOMAIN_ERROR_CODES.AMBIGUOUS_MERGE,
    );
    expect(original.points.map((point) => point.x)).toEqual([0, 1, 9, 9]);
  });
});

describe('executeCommand propagation', () => {
  it('requires a propagation handler and leaves document and history untouched', () => {
    const original: Document = {
      schemaVersion: SCHEMA_VERSION,
      lines: [],
      segments: [],
      points: [
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 0, y: 0, z: 0 },
        { id: 'c', x: 0, y: 0, z: 0 },
      ],
      dependencies: [
        { entityId: 'b', dependsOn: 'a' },
        { entityId: 'c', dependsOn: 'b' },
      ],
    };
    const history = expectOk(createHistory());

    const error = expectError(
      executeCommand(original, history, {
        type: COMMAND_TYPES.MOVE_POINT,
        pointId: 'a',
        to: { x: 5, y: 0, z: 0 },
      }),
    );

    expect(error.code).toBe(DOMAIN_ERROR_CODES.PROPAGATION_REQUIRED);
    expect(error.relatedIds).toEqual(['b', 'c']);
    expect(original.points.map((point) => point.x)).toEqual([0, 0, 0]);
    expect(history).toEqual({ past: [], future: [], limit: 100 });
  });

  it('applies base command and propagation in one atomic history step', () => {
    const original: Document = {
      schemaVersion: SCHEMA_VERSION,
      lines: [],
      segments: [],
      points: [
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 0, y: 0, z: 0 },
        { id: 'c', x: 0, y: 0, z: 0 },
      ],
      dependencies: [
        { entityId: 'b', dependsOn: 'a' },
        { entityId: 'c', dependsOn: 'b' },
      ],
    };
    const history = expectOk(createHistory());
    const seen: EntityId[] = [];
    const propagate = shiftX(seen);

    const executed = expectOk(
      executeCommand(
        original,
        history,
        {
          type: COMMAND_TYPES.MOVE_POINT,
          pointId: 'a',
          to: { x: 5, y: 0, z: 0 },
        },
        { propagate },
      ),
    );

    expect(seen).toEqual(['b', 'c']);
    expect(executed.document.points.map((point) => [point.id, point.x])).toEqual([
      ['a', 5],
      ['b', 1],
      ['c', 1],
    ]);
    expect(executed.history.past).toHaveLength(1);
    expect(executed.history.past[0]?.type).toBe(COMMAND_TYPES.BATCH);

    const undone = expectOk(undo(executed.document, executed.history));
    expect(undone.document).toEqual(original);

    const redone = expectOk(redo(undone.document, undone.history));
    expect(redone.document).toEqual(executed.document);
    expect(redone.history.past).toHaveLength(1);
    expect(redone.history.future).toEqual([]);
  });

  it('propagates only source dependents on merge and excludes target dependents', () => {
    const original: Document = {
      schemaVersion: SCHEMA_VERSION,
      lines: [],
      segments: [],
      points: [
        { id: 'source', x: 0, y: 0, z: 0 },
        { id: 'target', x: 2, y: 0, z: 0 },
        { id: 's1', x: 0, y: 0, z: 0 },
        { id: 's2', x: 0, y: 0, z: 0 },
        { id: 't1', x: 0, y: 0, z: 0 },
      ],
      dependencies: [
        { entityId: 's1', dependsOn: 'source' },
        { entityId: 's2', dependsOn: 's1' },
        { entityId: 't1', dependsOn: 'target' },
      ],
    };
    const history = expectOk(createHistory());
    const seen: EntityId[] = [];
    const propagate = shiftX(seen);

    const error = expectError(
      executeCommand(original, history, {
        type: COMMAND_TYPES.MOVE_POINT,
        pointId: 'source',
        to: { x: 2, y: 0, z: 0 },
        collision: COLLISION_MODES.MERGE,
      }),
    );
    expect(error.code).toBe(DOMAIN_ERROR_CODES.PROPAGATION_REQUIRED);
    expect(error.relatedIds).toEqual(['s1', 's2']);

    const executed = expectOk(
      executeCommand(
        original,
        history,
        {
          type: COMMAND_TYPES.MOVE_POINT,
          pointId: 'source',
          to: { x: 2, y: 0, z: 0 },
          collision: COLLISION_MODES.MERGE,
        },
        { propagate },
      ),
    );

    expect(seen).toEqual(['s1', 's2']);
    expect(executed.document.points.map((point) => [point.id, point.x])).toEqual([
      ['target', 2],
      ['s1', 1],
      ['s2', 1],
      ['t1', 0],
    ]);
    expect(executed.document.dependencies).toEqual([
      { entityId: 's1', dependsOn: 'target' },
      { entityId: 's2', dependsOn: 's1' },
      { entityId: 't1', dependsOn: 'target' },
    ]);
    expect(executed.history.past).toHaveLength(1);

    const undone = expectOk(undo(executed.document, executed.history));
    expect(undone.document).toEqual(original);
    const redone = expectOk(redo(undone.document, undone.history));
    expect(redone.document).toEqual(executed.document);
  });

  it('propagates each batch subcommand in sequence and combines inverses atomically', () => {
    const original: Document = {
      schemaVersion: SCHEMA_VERSION,
      lines: [],
      segments: [],
      points: [
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 0, y: 0, z: 0 },
      ],
      dependencies: [{ entityId: 'b', dependsOn: 'a' }],
    };
    const history = expectOk(createHistory());
    const command: Command = {
      type: COMMAND_TYPES.BATCH,
      commands: [
        {
          type: COMMAND_TYPES.MOVE_POINT,
          pointId: 'a',
          to: { x: 3, y: 0, z: 0 },
        },
        { type: COMMAND_TYPES.CREATE_POINT, point: { id: 'c', x: 9, y: 0, z: 0 } },
      ],
    };
    const seen: EntityId[] = [];
    const propagate = shiftX(seen);

    const missingHandler = expectError(executeCommand(original, history, command));
    expect(missingHandler.code).toBe(DOMAIN_ERROR_CODES.PROPAGATION_REQUIRED);
    expect(missingHandler.relatedIds).toEqual(['b']);
    expect(original.points.map((point) => point.x)).toEqual([0, 0]);
    expect(history.past).toEqual([]);

    const executed = expectOk(executeCommand(original, history, command, { propagate }));
    expect(seen).toEqual(['b']);
    expect(executed.document.points.map((point) => [point.id, point.x])).toEqual([
      ['a', 3],
      ['b', 1],
      ['c', 9],
    ]);
    expect(executed.history.past).toHaveLength(1);
    expect(executed.history.past[0]?.type).toBe(COMMAND_TYPES.BATCH);

    const undone = expectOk(undo(executed.document, executed.history));
    expect(undone.document).toEqual(original);
    const redone = expectOk(redo(undone.document, undone.history));
    expect(redone.document).toEqual(executed.document);
  });

  it('aborts a propagated batch atomically when a later subcommand fails', () => {
    const original: Document = {
      schemaVersion: SCHEMA_VERSION,
      lines: [],
      segments: [],
      points: [
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 0, y: 0, z: 0 },
        { id: 'c', x: 9, y: 9, z: 9 },
      ],
      dependencies: [{ entityId: 'b', dependsOn: 'a' }],
    };
    const history = expectOk(createHistory());
    const propagate = shiftX();

    const error = expectError(
      executeCommand(
        original,
        history,
        {
          type: COMMAND_TYPES.BATCH,
          commands: [
            { type: COMMAND_TYPES.MOVE_POINT, pointId: 'a', to: { x: 5, y: 0, z: 0 } },
            { type: COMMAND_TYPES.CREATE_POINT, point: { id: 'a', x: 1, y: 0, z: 0 } },
          ],
        },
        { propagate },
      ),
    );

    expect(error.code).toBe(DOMAIN_ERROR_CODES.DUPLICATE_ID);
    expect(original.points.map((point) => point.x)).toEqual([0, 0, 9]);
    expect(history.past).toEqual([]);
  });

  it('trims propagated history entries atomically by history limit', () => {
    const original: Document = {
      schemaVersion: SCHEMA_VERSION,
      lines: [],
      segments: [],
      points: [
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 0, y: 0, z: 0 },
      ],
      dependencies: [{ entityId: 'b', dependsOn: 'a' }],
    };
    const history = expectOk(createHistory(1));
    const propagate = shiftX();

    const first = expectOk(
      executeCommand(
        original,
        history,
        { type: COMMAND_TYPES.MOVE_POINT, pointId: 'a', to: { x: 1, y: 0, z: 0 } },
        { propagate },
      ),
    );
    const second = expectOk(
      executeCommand(
        first.document,
        first.history,
        { type: COMMAND_TYPES.MOVE_POINT, pointId: 'a', to: { x: 2, y: 0, z: 0 } },
        { propagate },
      ),
    );

    expect(second.history.past).toHaveLength(1);
    const undone = expectOk(undo(second.document, second.history));
    expect(undone.document).toEqual(first.document);
    expect(expectError(undo(undone.document, undone.history)).code).toBe(
      DOMAIN_ERROR_CODES.INVALID_COMMAND,
    );
  });
});
