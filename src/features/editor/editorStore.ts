import { create } from 'zustand';
import type { StoreApi, UseBoundStore } from 'zustand';
import type { SceneBounds } from './paperScene';
import { fitBounds, panBy, zoomAt as zoomAtTransform } from './viewport';
import type { CanvasPoint, CanvasSize, ViewportTransform } from './viewport';

export type PanelId = 'inspector' | 'preview3d';

export type EditorStoreState = {
  viewport: ViewportTransform;
  canvasSize: CanvasSize;
  isNarrow: boolean;
  desktopPanels: Record<PanelId, boolean>;
  activeDrawer: PanelId | null;
  hasInitialFit: boolean;
  setCanvasSize(size: CanvasSize): void;
  setIsNarrow(narrow: boolean): void;
  togglePanel(panel: PanelId): void;
  closeDrawer(): void;
  pan(dx: number, dy: number): void;
  zoomAt(anchor: CanvasPoint, factor: number): void;
  zoomAtCenter(factor: number): void;
  fitView(bounds: SceneBounds): void;
  fitInitialView(bounds: SceneBounds): void;
  resetView(): void;
};

const INITIAL_VIEWPORT: ViewportTransform = { zoom: 1, panX: 0, panY: 0 };
const INITIAL_CANVAS_SIZE: CanvasSize = { width: 0, height: 0 };

function hasPositiveSize(size: CanvasSize): boolean {
  return size.width > 0 && size.height > 0;
}

export function createEditorStore(): UseBoundStore<StoreApi<EditorStoreState>> {
  return create<EditorStoreState>((set, get) => ({
    viewport: INITIAL_VIEWPORT,
    canvasSize: INITIAL_CANVAS_SIZE,
    isNarrow: false,
    desktopPanels: { inspector: true, preview3d: true },
    activeDrawer: null,
    hasInitialFit: false,

    setCanvasSize: (size) => {
      const current = get().canvasSize;
      if (current.width === size.width && current.height === size.height) {
        return;
      }
      set({ canvasSize: size });
    },

    setIsNarrow: (narrow) => {
      if (get().isNarrow === narrow && get().activeDrawer === null) {
        return;
      }
      set({ isNarrow: narrow, activeDrawer: null });
    },

    togglePanel: (panel) =>
      set((state) => {
        if (!state.isNarrow) {
          return {
            desktopPanels: {
              ...state.desktopPanels,
              [panel]: !state.desktopPanels[panel],
            },
          };
        }
        return {
          activeDrawer: state.activeDrawer === panel ? null : panel,
        };
      }),

    closeDrawer: () => {
      if (get().activeDrawer === null) {
        return;
      }
      set({ activeDrawer: null });
    },

    pan: (dx, dy) => set((state) => ({ viewport: panBy(state.viewport, dx, dy) })),

    zoomAt: (anchor, factor) =>
      set((state) => ({ viewport: zoomAtTransform(state.viewport, anchor, factor) })),

    zoomAtCenter: (factor) => {
      const { canvasSize } = get();
      if (!hasPositiveSize(canvasSize)) {
        return;
      }
      get().zoomAt({ x: canvasSize.width / 2, y: canvasSize.height / 2 }, factor);
    },

    fitView: (bounds) => {
      const { canvasSize } = get();
      if (!hasPositiveSize(canvasSize)) {
        return;
      }
      set({
        viewport: fitBounds(bounds, canvasSize),
        hasInitialFit: true,
      });
    },

    fitInitialView: (bounds) => {
      const { hasInitialFit, canvasSize } = get();
      if (hasInitialFit || !hasPositiveSize(canvasSize)) {
        return;
      }
      set({
        viewport: fitBounds(bounds, canvasSize),
        hasInitialFit: true,
      });
    },

    resetView: () => set({ viewport: INITIAL_VIEWPORT, hasInitialFit: true }),
  }));
}

export const useEditorStore: UseBoundStore<StoreApi<EditorStoreState>> = createEditorStore();
