import { describe, expect, it } from 'vitest';
import { COMMAND_TYPES, createEmptyDocument } from '../../../domain/document';
import type { Document } from '../../../domain/document';
import { applyDragPreview, createDocumentStore } from '../../../features/editor/documentStore';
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

  it('keeps document, history and selection intact when delete hits HAS_DEPENDENTS', () => {
    const document: Document = {
      ...createDocument(),
      dependencies: [{ entityId: 'b', dependsOn: 'a' }],
    };
    const store = createStore(document);
    store.getState().setSelection(['a', 'c']);
    const before = store.getState();

    store.getState().deleteSelected();

    expect(store.getState().document).toEqual(before.document);
    expect(store.getState().history).toEqual(before.history);
    expect(store.getState().selectedIds).toEqual(['a', 'c']);
    expect(store.getState().errorMessage).toBe(
      'No se puede borrar: la entidad tiene dependientes.',
    );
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
