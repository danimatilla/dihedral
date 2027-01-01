import { describe, expect, it } from 'vitest';
import { COMMAND_TYPES, createEmptyDocument } from '../../../domain/document';
import type { Document } from '../../../domain/document';
import {
  EDITOR_TOOLS,
  applyDragPreview,
  createDocumentStore,
  getCascadeDeletePlan,
} from '../../../features/editor/documentStore';
import type { EditorTool } from '../../../features/editor/documentStore';
import { EXAMPLE_DOCUMENT } from '../../../features/editor/exampleDocument';

function createDocument(): Document {
  return {
    ...createEmptyDocument(),
    points: [
      { id: 'a', x: 1, y: 2, z: 3 },
      { id: 'b', x: 4, y: 5, z: 6 },
      { id: 'c', x: -1, y: 0, z: 0 },
    ],
    dependencies: [],
  };
}

function createStore(document = createDocument()) {
  let nextId = 0;
  return createDocumentStore({
    initialDocument: document,
    createId: () => `new-${++nextId}`,
  });
}

describe('createDocumentStore', () => {
  it('initializes with the example document, empty history and default ui state', () => {
    const store = createDocumentStore();
    const state = store.getState();

    expect(state.document).toEqual(EXAMPLE_DOCUMENT);
    expect(state.history).toEqual({ past: [], future: [], limit: 100 });
    expect(state.selectedIds).toEqual([]);
    expect(state.activeTool).toBe('select');
    expect(state.snapEnabled).toBe(true);
    expect(state.dragPreview).toBeNull();
    expect(state.errorMessage).toBeNull();
    expect(state.anchorPointId).toBeNull();
    expect(state.pendingDelete).toBeNull();
  });

  it('creates points with an injected id, selects them and records one history step', () => {
    const store = createStore();

    store.getState().setTool('point');
    store.getState().createPoint({ x: 7, y: 1, z: 0 });

    expect(store.getState().document.points.at(-1)).toEqual({
      id: 'new-1',
      x: 7,
      y: 1,
      z: 0,
    });
    expect(store.getState().selectedIds).toEqual(['new-1']);
    expect(store.getState().activeTool).toBe('point');
    expect(store.getState().history.past).toHaveLength(1);
    expect(store.getState().errorMessage).toBeNull();

    store.getState().undo();
    expect(store.getState().document.points).toHaveLength(3);
    expect(store.getState().selectedIds).toEqual([]);
  });

  it('rejects duplicate ids without changing document or history', () => {
    const store = createDocumentStore({
      initialDocument: createDocument(),
      createId: () => 'a',
    });
    const before = store.getState();

    store.getState().createPoint({ x: 9, y: 9, z: 9 });

    expect(store.getState().document).toEqual(before.document);
    expect(store.getState().history).toEqual(before.history);
    expect(store.getState().selectedIds).toEqual(before.selectedIds);
    expect(store.getState().errorMessage).toBe('El identificador del punto ya existe.');
  });

  it('edits coordinates with move-point and ignores no-op edits', () => {
    const store = createStore();
    store.getState().setSelection(['a']);

    store.getState().updatePointCoordinates('a', { x: 10, y: 20, z: 30 });
    expect(store.getState().document.points[0]).toEqual({ id: 'a', x: 10, y: 20, z: 30 });
    expect(store.getState().selectedIds).toEqual(['a']);
    expect(store.getState().history.past).toHaveLength(1);

    store.getState().updatePointCoordinates('a', { x: 10, y: 20, z: 30 });
    expect(store.getState().history.past).toHaveLength(1);
    expect(store.getState().errorMessage).toBeNull();

    store.getState().undo();
    expect(store.getState().document.points[0]).toEqual({ id: 'a', x: 1, y: 2, z: 3 });
  });

  it('derives a preview document and commits a single or batch move with one history step', () => {
    const store = createStore();
    const preview = {
      pointIds: ['a'],
      kind: 'horizontal' as const,
      origin: { x: 1, y: 2, z: 3 },
      to: { x: 3, y: 4, z: 3 },
    };

    expect(applyDragPreview(store.getState().document, null)).toBe(store.getState().document);
    expect(applyDragPreview(store.getState().document, preview).points[0]).toEqual({
      id: 'a',
      x: 3,
      y: 4,
      z: 3,
    });

    store.getState().setDragPreview(preview);
    expect(store.getState().document.points[0]).toEqual({ id: 'a', x: 1, y: 2, z: 3 });
    expect(store.getState().history.past).toHaveLength(0);

    store.getState().commitDrag();
    expect(store.getState().document.points[0]).toEqual({ id: 'a', x: 3, y: 4, z: 3 });
    expect(store.getState().dragPreview).toBeNull();
    expect(store.getState().history.past).toHaveLength(1);
    expect(store.getState().history.past[0]).toEqual({
      type: COMMAND_TYPES.MOVE_POINT,
      pointId: 'a',
      to: { x: 1, y: 2, z: 3 },
      collision: 'keep-both',
    });

    store.getState().setDragPreview({
      pointIds: ['b', 'a'],
      kind: 'vertical',
      origin: { x: 4, y: 5, z: 6 },
      to: { x: 4, y: 5, z: 9 },
    });
    store.getState().commitDrag();

    expect(store.getState().document.points[0]).toEqual({ id: 'a', x: 3, y: 4, z: 6 });
    expect(store.getState().document.points[1]).toEqual({ id: 'b', x: 4, y: 5, z: 9 });
    expect(store.getState().history.past).toHaveLength(2);
    expect(store.getState().history.past[1]).toEqual({
      type: COMMAND_TYPES.BATCH,
      commands: [
        {
          type: COMMAND_TYPES.MOVE_POINT,
          pointId: 'b',
          to: { x: 4, y: 5, z: 6 },
          collision: 'keep-both',
        },
        {
          type: COMMAND_TYPES.MOVE_POINT,
          pointId: 'a',
          to: { x: 3, y: 4, z: 3 },
          collision: 'keep-both',
        },
      ],
    });
  });

  it('ignores a drag without effective changes', () => {
    const store = createStore();
    store.getState().setDragPreview({
      pointIds: ['a'],
      kind: 'horizontal',
      origin: { x: 1, y: 2, z: 3 },
      to: { x: 1, y: 2, z: 3 },
    });

    store.getState().commitDrag();

    expect(store.getState().document.points[0]).toEqual({ id: 'a', x: 1, y: 2, z: 3 });
    expect(store.getState().history.past).toHaveLength(0);
    expect(store.getState().dragPreview).toBeNull();
    expect(store.getState().errorMessage).toBeNull();
  });

  it('deletes selected entities in document order in a single batch and prunes selection on undo/redo', () => {
    const store = createStore();
    store.getState().setSelection(['c', 'b']);
    expect(store.getState().selectedIds).toEqual(['b', 'c']);

    store.getState().deleteSelected();

    expect(store.getState().document.points.map((point) => point.id)).toEqual(['a']);
    expect(store.getState().selectedIds).toEqual([]);
    expect(store.getState().history.past).toEqual([
      {
        type: COMMAND_TYPES.BATCH,
        commands: [
          { type: COMMAND_TYPES.CREATE_POINT, point: { id: 'c', x: -1, y: 0, z: 0 }, index: 1 },
          { type: COMMAND_TYPES.CREATE_POINT, point: { id: 'b', x: 4, y: 5, z: 6 }, index: 1 },
        ],
      },
    ]);

    store.getState().undo();
    expect(store.getState().document.points.map((point) => point.id)).toEqual(['a', 'b', 'c']);
    expect(store.getState().history.future).toHaveLength(1);

    store.getState().setSelection(['b']);
    store.getState().redo();
    expect(store.getState().document.points.map((point) => point.id)).toEqual(['a']);
    expect(store.getState().selectedIds).toEqual([]);
  });

  it('opens delete confirmation and keeps document, history and selection intact when external dependents exist', () => {
    const document: Document = {
      ...createDocument(),
      dependencies: [{ entityId: 'b', dependsOn: 'a' }],
    };
    const store = createStore(document);
    store.getState().setSelection(['a', 'c']);
    const before = store.getState();

    store.getState().deleteSelected();

    expect(store.getState().pendingDelete).toEqual({
      entityIds: ['a', 'c'],
      dependentIds: ['b'],
    });
    expect(store.getState().errorMessage).toBeNull();
    expect(store.getState().document).toEqual(before.document);
    expect(store.getState().history).toEqual(before.history);
    expect(store.getState().selectedIds).toEqual(['a', 'c']);
  });

  it('deduplicates and orders selection, toggles snap and clears errors', () => {
    const store = createStore();
    store.getState().setSelection(['c', 'a', 'c', 'missing']);
    expect(store.getState().selectedIds).toEqual(['a', 'c']);

    store.getState().toggleSelection('b');
    expect(store.getState().selectedIds).toEqual(['a', 'b', 'c']);

    store.getState().toggleSelection('a');
    expect(store.getState().selectedIds).toEqual(['b', 'c']);

    store.getState().clearSelection();
    expect(store.getState().selectedIds).toEqual([]);

    store.getState().toggleSnap();
    expect(store.getState().snapEnabled).toBe(false);

    const duplicate = createDocumentStore({
      initialDocument: createDocument(),
      createId: () => 'a',
    });
    duplicate.getState().createPoint({ x: 3, y: 3, z: 3 });
    expect(duplicate.getState().errorMessage).not.toBeNull();
    duplicate.getState().clearError();
    expect(duplicate.getState().errorMessage).toBeNull();
  });

  it('updates document on an empty document', () => {
    const store = createStore(createEmptyDocument());
    store.getState().createPoint({ x: 0, y: 0, z: 0 });
    expect(store.getState().document.points).toEqual([{ id: 'new-1', x: 0, y: 0, z: 0 }]);
  });
});

const DEGENERATE_LINE_MESSAGE =
  'La recta necesita dos puntos no coincidentes; no se ha aplicado el cambio.';

function createToolStore(tool: EditorTool, document: Document = createDocument()) {
  const store = createStore(document);
  store.getState().setTool(tool);
  return store;
}

describe('anchor state and handleCreationPointClick', () => {
  it('setTool resets anchorPointId and clearAnchorPoint only clears the anchor', () => {
    const store = createToolStore(EDITOR_TOOLS.LINE);
    const initialDocument = store.getState().document;

    store.getState().handleCreationPointClick('a');
    expect(store.getState().anchorPointId).toBe('a');

    store.getState().setSelection(['b']);
    const pendingDelete = { entityIds: ['c'], dependentIds: ['b'] };
    store.setState({ errorMessage: 'previo', pendingDelete });

    store.getState().clearAnchorPoint();

    expect(store.getState().anchorPointId).toBeNull();
    expect(store.getState().errorMessage).toBe('previo');
    expect(store.getState().pendingDelete).toEqual(pendingDelete);
    expect(store.getState().selectedIds).toEqual(['b']);
    expect(store.getState().document).toEqual(initialDocument);

    store.getState().handleCreationPointClick('b');
    expect(store.getState().anchorPointId).toBe('b');

    store.getState().setTool(EDITOR_TOOLS.SEGMENT);

    expect(store.getState().activeTool).toBe(EDITOR_TOOLS.SEGMENT);
    expect(store.getState().anchorPointId).toBeNull();
    expect(store.getState().selectedIds).toEqual(['b']);
    expect(store.getState().document).toEqual(initialDocument);
  });

  it('ignores clicks with non-creation tools or non-existent pointId', () => {
    const store = createStore();
    const initialDocument = store.getState().document;

    for (const tool of [EDITOR_TOOLS.SELECT, EDITOR_TOOLS.POINT] as const) {
      store.getState().setTool(tool);
      store.getState().handleCreationPointClick('a');
      expect(store.getState().anchorPointId).toBeNull();
    }

    store.getState().setTool(EDITOR_TOOLS.LINE);
    store.getState().handleCreationPointClick('missing');

    expect(store.getState().anchorPointId).toBeNull();
    expect(store.getState().selectedIds).toEqual([]);
    expect(store.getState().document).toEqual(initialDocument);
    expect(store.getState().history.past).toHaveLength(0);
  });

  it('first click sets anchor without touching selection or document; repeated anchor click keeps anchor and errorMessage', () => {
    const store = createToolStore(EDITOR_TOOLS.LINE);
    const initialDocument = store.getState().document;
    store.getState().setSelection(['c', 'b']);

    store.getState().handleCreationPointClick('a');

    expect(store.getState().anchorPointId).toBe('a');
    expect(store.getState().selectedIds).toEqual(['b', 'c']);
    expect(store.getState().document).toEqual(initialDocument);
    expect(store.getState().history.past).toHaveLength(0);
    expect(store.getState().errorMessage).toBeNull();

    store.setState({ errorMessage: 'mensaje previo' });
    store.getState().handleCreationPointClick('a');
    store.getState().handleCreationPointClick('missing');

    expect(store.getState().anchorPointId).toBe('a');
    expect(store.getState().errorMessage).toBe('mensaje previo');
    expect(store.getState().selectedIds).toEqual(['b', 'c']);
    expect(store.getState().document).toEqual(initialDocument);
    expect(store.getState().history.past).toHaveLength(0);
  });

  it('treats an anchor missing from document.points as stale and replaces it on next click', () => {
    const store = createToolStore(EDITOR_TOOLS.LINE);
    store.setState({ anchorPointId: 'ghost', errorMessage: 'obsoleto' });

    store.getState().handleCreationPointClick('b');

    expect(store.getState().anchorPointId).toBe('b');
    expect(store.getState().errorMessage).toBeNull();
    expect(store.getState().document.lines).toEqual([]);
  });

  it('second click creates a line with pointIds in click order and two edges in a single flat history batch', () => {
    const store = createToolStore(EDITOR_TOOLS.LINE);
    const initialDocument = store.getState().document;

    store.getState().handleCreationPointClick('b');
    store.getState().handleCreationPointClick('a');

    expect(store.getState().document.lines).toEqual([{ id: 'new-1', pointIds: ['b', 'a'] }]);
    expect(store.getState().document.segments).toEqual([]);
    expect(store.getState().document.dependencies).toEqual([
      { entityId: 'new-1', dependsOn: 'b' },
      { entityId: 'new-1', dependsOn: 'a' },
    ]);
    expect(store.getState().selectedIds).toEqual(['new-1']);
    expect(store.getState().anchorPointId).toBeNull();
    expect(store.getState().activeTool).toBe(EDITOR_TOOLS.LINE);
    expect(store.getState().errorMessage).toBeNull();
    expect(store.getState().history.past).toHaveLength(1);
    expect(store.getState().history.past[0]).toEqual({
      type: COMMAND_TYPES.BATCH,
      commands: [
        { type: COMMAND_TYPES.SET_DEPENDENCIES, entityId: 'new-1', dependsOn: [] },
        { type: COMMAND_TYPES.DELETE_ENTITY, entityId: 'new-1' },
      ],
    });

    store.getState().handleCreationPointClick('c');
    store.getState().handleCreationPointClick('b');

    expect(store.getState().document.lines).toEqual([
      { id: 'new-1', pointIds: ['b', 'a'] },
      { id: 'new-2', pointIds: ['c', 'b'] },
    ]);
    expect(store.getState().document.dependencies).toHaveLength(4);
    expect(store.getState().selectedIds).toEqual(['new-2']);
    expect(store.getState().activeTool).toBe(EDITOR_TOOLS.LINE);
    expect(store.getState().history.past).toHaveLength(2);

    const withTwoLines = store.getState().document;
    store.getState().undo();
    expect(store.getState().document).toEqual({
      ...initialDocument,
      lines: [{ id: 'new-1', pointIds: ['b', 'a'] }],
      dependencies: [
        { entityId: 'new-1', dependsOn: 'b' },
        { entityId: 'new-1', dependsOn: 'a' },
      ],
    });
    store.getState().redo();
    expect(store.getState().document).toEqual(withTwoLines);
  });

  it('second click creates a segment with pointIds in click order and keeps segment tool active', () => {
    const store = createToolStore(EDITOR_TOOLS.SEGMENT);
    const initialDocument = store.getState().document;

    store.getState().handleCreationPointClick('c');
    store.getState().handleCreationPointClick('a');

    const expectedDocument: Document = {
      ...initialDocument,
      segments: [{ id: 'new-1', pointIds: ['c', 'a'] }],
      dependencies: [
        { entityId: 'new-1', dependsOn: 'c' },
        { entityId: 'new-1', dependsOn: 'a' },
      ],
    };
    expect(store.getState().document).toEqual(expectedDocument);
    expect(store.getState().selectedIds).toEqual(['new-1']);
    expect(store.getState().anchorPointId).toBeNull();
    expect(store.getState().activeTool).toBe(EDITOR_TOOLS.SEGMENT);
    expect(store.getState().history.past).toHaveLength(1);
    expect(store.getState().history.past[0]).toEqual({
      type: COMMAND_TYPES.BATCH,
      commands: [
        { type: COMMAND_TYPES.SET_DEPENDENCIES, entityId: 'new-1', dependsOn: [] },
        { type: COMMAND_TYPES.DELETE_ENTITY, entityId: 'new-1' },
      ],
    });

    store.getState().undo();
    expect(store.getState().document).toEqual(initialDocument);
    store.getState().redo();
    expect(store.getState().document).toEqual(expectedDocument);
  });

  it('does not create [id, id] segments on repeated clicks and rejects only degenerate lines on coincident points', () => {
    const document: Document = {
      ...createEmptyDocument(),
      points: [
        { id: 'a', x: 1, y: 2, z: 3 },
        { id: 'a2', x: 1, y: 2, z: 3 },
        { id: 'b', x: 5, y: 6, z: 7 },
      ],
    };
    const store = createToolStore(EDITOR_TOOLS.SEGMENT, document);

    store.getState().handleCreationPointClick('a');
    store.getState().handleCreationPointClick('a');

    expect(store.getState().document.segments).toEqual([]);
    expect(store.getState().anchorPointId).toBe('a');
    expect(store.getState().history.past).toHaveLength(0);
    expect(store.getState().errorMessage).toBeNull();

    store.getState().handleCreationPointClick('a2');

    expect(store.getState().document.segments).toEqual([{ id: 'new-1', pointIds: ['a', 'a2'] }]);
    expect(store.getState().errorMessage).toBeNull();
    expect(store.getState().anchorPointId).toBeNull();

    const afterSegment = store.getState().document;
    store.getState().setTool(EDITOR_TOOLS.LINE);
    store.getState().handleCreationPointClick('a');
    store.getState().handleCreationPointClick('a2');

    expect(store.getState().errorMessage).toBe(DEGENERATE_LINE_MESSAGE);
    expect(store.getState().anchorPointId).toBe('a');
    expect(store.getState().selectedIds).toEqual(['new-1']);
    expect(store.getState().document).toEqual(afterSegment);
    expect(store.getState().document.lines).toEqual([]);
    expect(store.getState().history.past).toHaveLength(1);
  });
});

describe('cascade delete in documentStore', () => {
  it('getCascadeDeletePlan computes antichain roots, sorted external dependents and cascade commands', () => {
    const document: Document = {
      ...createEmptyDocument(),
      points: [
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 1, y: 0, z: 0 },
        { id: 'c', x: 2, y: 0, z: 0 },
        { id: 'z-pt', x: 3, y: 0, z: 0 },
      ],
      lines: [
        { id: 'l1', pointIds: ['a', 'b'] },
        { id: 'a-line', pointIds: ['b', 'c'] },
      ],
      segments: [{ id: 's1', pointIds: ['a', 'c'] }],
      dependencies: [
        { entityId: 'b', dependsOn: 'a' },
        { entityId: 'c', dependsOn: 'b' },
        { entityId: 'l1', dependsOn: 'a' },
        { entityId: 'z-pt', dependsOn: 'a' },
        { entityId: 'a-line', dependsOn: 'a' },
        { entityId: 's1', dependsOn: 'c' },
      ],
    };

    const plan = getCascadeDeletePlan(document, ['l1', 'b', 'a', 'a']);

    expect(plan.entityIds).toEqual(['a']);
    expect(plan.dependentIds).toEqual(['a-line', 'c', 's1', 'z-pt']);
    expect(plan.commands).toEqual([
      { type: COMMAND_TYPES.DELETE_ENTITY, entityId: 'a', onDependents: 'cascade' },
    ]);

    const allSelected = getCascadeDeletePlan(document, [
      'a',
      'b',
      'c',
      'z-pt',
      'l1',
      'a-line',
      's1',
    ]);
    expect(allSelected.entityIds).toEqual(['a']);
    expect(allSelected.dependentIds).toEqual([]);
  });

  it('deletes without external dependents immediately in one history step for 1 and multiple entities and prunes anchor', () => {
    const single = createStore();
    single.getState().setSelection(['b']);
    single.getState().deleteSelected();

    expect(single.getState().document.points.map((point) => point.id)).toEqual(['a', 'c']);
    expect(single.getState().selectedIds).toEqual([]);
    expect(single.getState().pendingDelete).toBeNull();
    expect(single.getState().history.past).toEqual([
      {
        type: COMMAND_TYPES.BATCH,
        commands: [
          { type: COMMAND_TYPES.CREATE_POINT, point: { id: 'b', x: 4, y: 5, z: 6 }, index: 1 },
        ],
      },
    ]);
    single.getState().undo();
    expect(single.getState().document).toEqual(createDocument());

    const mixedDocument: Document = {
      ...createEmptyDocument(),
      points: [
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 4, y: 0, z: 0 },
        { id: 'c', x: 0, y: 4, z: 0 },
        { id: 'keep1', x: 0, y: 0, z: 5 },
        { id: 'keep2', x: 2, y: 2, z: 2 },
      ],
      lines: [
        { id: 'l-ab', pointIds: ['a', 'b'] },
        { id: 'l-c', pointIds: ['c', 'keep1'] },
        { id: 'l-keep', pointIds: ['keep1', 'keep2'] },
      ],
      segments: [
        { id: 's-ab', pointIds: ['a', 'b'] },
        { id: 's-keep', pointIds: ['keep1', 'keep2'] },
      ],
      dependencies: [
        { entityId: 'b', dependsOn: 'a' },
        { entityId: 'l-ab', dependsOn: 'a' },
        { entityId: 'l-ab', dependsOn: 'b' },
        { entityId: 's-ab', dependsOn: 'a' },
        { entityId: 's-ab', dependsOn: 'b' },
        { entityId: 'l-c', dependsOn: 'c' },
        { entityId: 'l-c', dependsOn: 'keep1' },
        { entityId: 'l-keep', dependsOn: 'keep1' },
        { entityId: 'l-keep', dependsOn: 'keep2' },
        { entityId: 's-keep', dependsOn: 'keep1' },
      ],
    };
    const store = createStore(mixedDocument);
    store.getState().setSelection(['s-ab', 'c', 'l-ab', 'a', 'b', 'l-c']);
    store.setState({ anchorPointId: 'a' });

    store.getState().deleteSelected();

    expect(store.getState().pendingDelete).toBeNull();
    expect(store.getState().selectedIds).toEqual([]);
    expect(store.getState().anchorPointId).toBeNull();
    expect(store.getState().document.points.map((point) => point.id)).toEqual(['keep1', 'keep2']);
    expect(store.getState().document.lines).toEqual([
      { id: 'l-keep', pointIds: ['keep1', 'keep2'] },
    ]);
    expect(store.getState().document.segments).toEqual([
      { id: 's-keep', pointIds: ['keep1', 'keep2'] },
    ]);
    expect(store.getState().document.dependencies).toEqual([
      { entityId: 'l-keep', dependsOn: 'keep1' },
      { entityId: 'l-keep', dependsOn: 'keep2' },
      { entityId: 's-keep', dependsOn: 'keep1' },
    ]);
    expect(store.getState().history.past).toHaveLength(1);
    expect(store.getState().history.past[0]?.type).toBe(COMMAND_TYPES.BATCH);

    store.getState().undo();
    expect(store.getState().document).toEqual(mixedDocument);
    store.getState().redo();
    expect(store.getState().document.points.map((point) => point.id)).toEqual(['keep1', 'keep2']);
  });

  it('only deletes external dependents on confirmDelete, restores everything with one undo and leaves nothing touched on cancelDelete', () => {
    const original: Document = {
      ...createEmptyDocument(),
      points: [
        { id: 'p1', x: 0, y: 0, z: 0 },
        { id: 'p2', x: 3, y: 0, z: 0 },
        { id: 'p3', x: 0, y: 4, z: 0 },
        { id: 'p4', x: 0, y: 0, z: 5 },
      ],
      lines: [
        { id: 'l1', pointIds: ['p1', 'p2'] },
        { id: 'l2', pointIds: ['p2', 'p3'] },
        { id: 'l3', pointIds: ['p3', 'p4'] },
      ],
      segments: [
        { id: 's1', pointIds: ['p1', 'p3'] },
        { id: 's2', pointIds: ['p2', 'p4'] },
      ],
      dependencies: [
        { entityId: 'l1', dependsOn: 'p1' },
        { entityId: 'p2', dependsOn: 'p1' },
        { entityId: 'l2', dependsOn: 'p2' },
        { entityId: 's1', dependsOn: 'p1' },
        { entityId: 's2', dependsOn: 'p3' },
        { entityId: 'l3', dependsOn: 'p3' },
      ],
    };
    const store = createStore(original);
    store.getState().setSelection(['p1']);
    store.setState({ anchorPointId: 'p1' });

    store.getState().deleteSelected();

    expect(store.getState().pendingDelete).toEqual({
      entityIds: ['p1'],
      dependentIds: ['l1', 'l2', 'p2', 's1'],
    });
    expect(store.getState().document).toEqual(original);
    expect(store.getState().history.past).toHaveLength(0);
    expect(store.getState().selectedIds).toEqual(['p1']);
    expect(store.getState().anchorPointId).toBe('p1');

    store.getState().cancelDelete();

    expect(store.getState().pendingDelete).toBeNull();
    expect(store.getState().document).toEqual(original);
    expect(store.getState().history.past).toHaveLength(0);
    expect(store.getState().selectedIds).toEqual(['p1']);
    expect(store.getState().anchorPointId).toBe('p1');

    store.getState().deleteSelected();
    expect(store.getState().pendingDelete).not.toBeNull();
    store.getState().confirmDelete();

    const afterConfirm: Document = {
      ...original,
      points: [
        { id: 'p3', x: 0, y: 4, z: 0 },
        { id: 'p4', x: 0, y: 0, z: 5 },
      ],
      lines: [{ id: 'l3', pointIds: ['p3', 'p4'] }],
      segments: [{ id: 's2', pointIds: ['p2', 'p4'] }],
      dependencies: [
        { entityId: 's2', dependsOn: 'p3' },
        { entityId: 'l3', dependsOn: 'p3' },
      ],
    };
    expect(store.getState().document).toEqual(afterConfirm);
    expect(store.getState().history.past).toHaveLength(1);
    expect(store.getState().pendingDelete).toBeNull();
    expect(store.getState().selectedIds).toEqual([]);
    expect(store.getState().anchorPointId).toBeNull();
    expect(store.getState().errorMessage).toBeNull();

    store.getState().confirmDelete();
    expect(store.getState().history.past).toHaveLength(1);

    store.getState().undo();
    expect(store.getState().document).toEqual(original);
    store.getState().redo();
    expect(store.getState().document).toEqual(afterConfirm);
  });

  it('confirmDelete closes empty or stale plans without running an empty batch', () => {
    const store = createStore();
    const before = store.getState();

    store.getState().confirmDelete();
    expect(store.getState().document).toEqual(before.document);
    expect(store.getState().history).toEqual(before.history);

    store.setState({
      pendingDelete: { entityIds: ['missing-a', 'missing-b'], dependentIds: ['missing-c'] },
    });
    store.getState().confirmDelete();

    expect(store.getState().pendingDelete).toBeNull();
    expect(store.getState().document).toEqual(before.document);
    expect(store.getState().history.past).toHaveLength(0);
    expect(store.getState().errorMessage).toBeNull();
  });

  it('effective roots avoid deleting a selected point and a line depending on it twice (no ENTITY_NOT_FOUND)', () => {
    const original: Document = {
      ...createEmptyDocument(),
      points: [
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 4, y: 0, z: 0 },
        { id: 'c', x: 0, y: 4, z: 0 },
      ],
      lines: [
        { id: 'l1', pointIds: ['a', 'b'] },
        { id: 'l2', pointIds: ['b', 'c'] },
      ],
      segments: [{ id: 's1', pointIds: ['a', 'c'] }],
      dependencies: [
        { entityId: 'l1', dependsOn: 'a' },
        { entityId: 'l2', dependsOn: 'b' },
        { entityId: 's1', dependsOn: 'c' },
      ],
    };
    const store = createStore(original);
    store.getState().setSelection(['l1', 'l2', 'a']);

    expect(store.getState().selectedIds).toEqual(['a', 'l1', 'l2']);

    store.getState().deleteSelected();

    expect(store.getState().pendingDelete).toBeNull();
    expect(store.getState().errorMessage).toBeNull();
    expect(store.getState().document.points.map((point) => point.id)).toEqual(['b', 'c']);
    expect(store.getState().document.lines).toEqual([]);
    expect(store.getState().document.segments).toEqual([{ id: 's1', pointIds: ['a', 'c'] }]);
    expect(store.getState().document.dependencies).toEqual([{ entityId: 's1', dependsOn: 'c' }]);
    expect(store.getState().history.past).toHaveLength(1);

    store.getState().undo();
    expect(store.getState().document).toEqual(original);
  });

  it('undo and redo prune anchorPointId and selectedIds of missing entities and clear pendingDelete', () => {
    const store = createStore();
    store.getState().createPoint({ x: 9, y: 9, z: 9 });
    store.getState().setTool(EDITOR_TOOLS.LINE);
    store.getState().handleCreationPointClick('new-1');
    store.getState().setSelection(['a', 'new-1']);

    expect(store.getState().anchorPointId).toBe('new-1');
    expect(store.getState().selectedIds).toEqual(['a', 'new-1']);

    store.setState({
      pendingDelete: { entityIds: ['a'], dependentIds: ['b'] },
    });
    store.getState().undo();

    expect(store.getState().anchorPointId).toBeNull();
    expect(store.getState().selectedIds).toEqual(['a']);
    expect(store.getState().pendingDelete).toBeNull();
    expect(store.getState().document.points.map((point) => point.id)).toEqual(['a', 'b', 'c']);

    store.setState({
      anchorPointId: 'new-1',
      selectedIds: ['a', 'new-1'],
      pendingDelete: { entityIds: ['a'], dependentIds: ['b'] },
    });
    store.getState().redo();

    expect(store.getState().anchorPointId).toBe('new-1');
    expect(store.getState().selectedIds).toEqual(['a', 'new-1']);
    expect(store.getState().pendingDelete).toBeNull();
    expect(store.getState().document.points.map((point) => point.id)).toEqual([
      'a',
      'b',
      'c',
      'new-1',
    ]);
  });
});

describe('propagation and DEGENERATE_LINE protection in store', () => {
  function lineDocument(): Document {
    return {
      ...createEmptyDocument(),
      points: [
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 4, y: 0, z: 0 },
      ],
      lines: [{ id: 'l-ab', pointIds: ['a', 'b'] }],
      segments: [{ id: 's-ab', pointIds: ['a', 'b'] }],
      dependencies: [
        { entityId: 'l-ab', dependsOn: 'a' },
        { entityId: 'l-ab', dependsOn: 'b' },
      ],
    };
  }

  it('applyDragPreview preserves lines and segments', () => {
    const document = lineDocument();
    const previewed = applyDragPreview(document, {
      pointIds: ['a'],
      kind: 'vertical',
      origin: { x: 0, y: 0, z: 0 },
      to: { x: 0, y: 0, z: 3 },
    });

    expect(previewed.points[0]).toEqual({ id: 'a', x: 0, y: 0, z: 3 });
    expect(previewed.lines).toBe(document.lines);
    expect(previewed.segments).toBe(document.segments);
    expect(applyDragPreview(document, null)).toBe(document);
  });

  it('updatePointCoordinates propagates to dependents and blocks DEGENERATE_LINE without touching document or history', () => {
    const document = lineDocument();
    const store = createStore(document);

    store.getState().updatePointCoordinates('a', { x: 0, y: 2, z: 0 });

    expect(store.getState().errorMessage).toBeNull();
    expect(store.getState().document.points[0]).toEqual({ id: 'a', x: 0, y: 2, z: 0 });
    expect(store.getState().history.past).toHaveLength(1);

    const beforeMove = store.getState().document;
    const historyBefore = store.getState().history.past;

    store.getState().updatePointCoordinates('a', { x: 4, y: 0, z: 0 });

    expect(store.getState().errorMessage).toBe(DEGENERATE_LINE_MESSAGE);
    expect(store.getState().document).toEqual(beforeMove);
    expect(store.getState().history.past).toEqual(historyBefore);
    expect(store.getState().history.past).toHaveLength(1);
  });

  it('commitDrag blocked by DEGENERATE_LINE clears dragPreview and keeps document and history intact', () => {
    const document = lineDocument();
    const store = createStore(document);

    store.getState().setDragPreview({
      pointIds: ['a'],
      kind: 'horizontal',
      origin: { x: 0, y: 0, z: 0 },
      to: { x: 4, y: 0, z: 0 },
    });
    store.getState().commitDrag();

    expect(store.getState().dragPreview).toBeNull();
    expect(store.getState().errorMessage).toBe(DEGENERATE_LINE_MESSAGE);
    expect(store.getState().document).toEqual(document);
    expect(store.getState().history.past).toHaveLength(0);
  });

  it('commitDrag allows collapsing a segment to zero length and undo restores it', () => {
    const store = createStore({
      ...createEmptyDocument(),
      points: [
        { id: 'a', x: 0, y: 0, z: 0 },
        { id: 'b', x: 4, y: 0, z: 0 },
      ],
      segments: [{ id: 's-ab', pointIds: ['a', 'b'] }],
    });
    const original = store.getState().document;

    store.getState().setDragPreview({
      pointIds: ['a'],
      kind: 'horizontal',
      origin: { x: 0, y: 0, z: 0 },
      to: { x: 4, y: 0, z: 0 },
    });
    store.getState().commitDrag();

    expect(store.getState().errorMessage).toBeNull();
    expect(store.getState().dragPreview).toBeNull();
    expect(store.getState().document.segments[0]?.pointIds).toEqual(['a', 'b']);
    expect(store.getState().document.points[0]).toEqual({ id: 'a', x: 4, y: 0, z: 0 });
    expect(store.getState().history.past).toHaveLength(1);

    store.getState().undo();
    expect(store.getState().document).toEqual(original);
  });
});
