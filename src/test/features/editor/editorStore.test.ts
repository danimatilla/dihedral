import { beforeEach, describe, expect, it } from 'vitest';
import { createEditorStore } from '../../../features/editor/editorStore';
import type { EditorStoreState } from '../../../features/editor/editorStore';

const BOUNDS = { minX: -4, maxX: 4, minY: -3, maxY: 3 };
const SIZE = { width: 800, height: 600 };

describe('createEditorStore', () => {
  let store: ReturnType<typeof createEditorStore>;

  beforeEach(() => {
    store = createEditorStore();
  });

  function state(): EditorStoreState {
    return store.getState();
  }

  it('starts with the specified initial state', () => {
    expect(state().viewport).toEqual({ zoom: 1, panX: 0, panY: 0 });
    expect(state().canvasSize).toEqual({ width: 0, height: 0 });
    expect(state().isNarrow).toBe(false);
    expect(state().desktopPanels).toEqual({ inspector: true, preview3d: true });
    expect(state().activeDrawer).toBeNull();
    expect(state().hasInitialFit).toBe(false);
  });

  it('toggles desktop panels independently', () => {
    state().togglePanel('inspector');
    expect(state().desktopPanels).toEqual({ inspector: false, preview3d: true });

    state().togglePanel('preview3d');
    expect(state().desktopPanels).toEqual({ inspector: false, preview3d: false });

    state().togglePanel('inspector');
    expect(state().desktopPanels).toEqual({ inspector: true, preview3d: false });
  });

  it('opens at most one drawer in narrow mode and closes it via toggle or closeDrawer', () => {
    state().setIsNarrow(true);
    state().togglePanel('inspector');
    expect(state().activeDrawer).toBe('inspector');

    state().togglePanel('preview3d');
    expect(state().activeDrawer).toBe('preview3d');

    state().togglePanel('preview3d');
    expect(state().activeDrawer).toBeNull();

    state().togglePanel('inspector');
    state().closeDrawer();
    expect(state().activeDrawer).toBeNull();
  });

  it('preserves desktopPanels and clears activeDrawer when switching modes', () => {
    state().togglePanel('preview3d');
    state().setIsNarrow(true);
    state().togglePanel('inspector');
    expect(state().activeDrawer).toBe('inspector');

    state().setIsNarrow(false);
    expect(state().activeDrawer).toBeNull();
    expect(state().desktopPanels).toEqual({ inspector: true, preview3d: false });

    state().setIsNarrow(true);
    expect(state().activeDrawer).toBeNull();
    expect(state().desktopPanels).toEqual({ inspector: true, preview3d: false });
  });

  it('pans and zooms around the anchor and center', () => {
    state().pan(10, -5);
    expect(state().viewport).toEqual({ zoom: 1, panX: 10, panY: -5 });

    state().zoomAt({ x: 100, y: 50 }, 2);
    expect(state().viewport.zoom).toBe(2);
    expect(state().viewport.panX).toBeCloseTo(-80);
    expect(state().viewport.panY).toBeCloseTo(-60);

    state().setCanvasSize(SIZE);
    state().zoomAtCenter(2);
    expect(state().viewport.zoom).toBe(4);
    expect(state().viewport.panX).toBeCloseTo(-560);
    expect(state().viewport.panY).toBeCloseTo(-420);
  });

  it('does nothing on zoomAtCenter when canvas size is not positive', () => {
    const before = state().viewport;
    state().zoomAtCenter(2);
    expect(state().viewport).toEqual(before);
  });

  it('fitView does nothing when size is not positive', () => {
    state().fitView(BOUNDS);
    expect(state().viewport).toEqual({ zoom: 1, panX: 0, panY: 0 });
    expect(state().hasInitialFit).toBe(false);
  });

  it('fitInitialView fits only once and setCanvasSize does not reset the view', () => {
    state().setCanvasSize(SIZE);
    state().fitInitialView(BOUNDS);

    const fitted = state().viewport;
    expect(state().hasInitialFit).toBe(true);
    expect(fitted.zoom).toBeGreaterThan(1);

    state().pan(25, -15);
    state().zoomAtCenter(1.2);
    const userView = state().viewport;

    state().setCanvasSize({ width: 640, height: 480 });
    state().fitInitialView(BOUNDS);
    expect(state().canvasSize).toEqual({ width: 640, height: 480 });
    expect(state().viewport).toEqual(userView);
  });

  it('fitView can refit explicitly after the initial fit', () => {
    state().setCanvasSize(SIZE);
    state().fitInitialView(BOUNDS);
    state().pan(100, 100);
    state().fitView(BOUNDS);

    expect(state().viewport.panX).toBeCloseTo(400);
    expect(state().viewport.panY).toBeCloseTo(300);
    expect(state().hasInitialFit).toBe(true);
  });
});
