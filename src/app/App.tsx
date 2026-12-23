import { useEditorStore } from '../features/editor/editorStore';
import { InspectorPanel } from '../features/editor/InspectorPanel';
import { EXAMPLE_DOCUMENT } from '../features/editor/exampleDocument';
import { PaperCanvas } from '../features/editor/PaperCanvas';
import { buildPaperScene, getSceneBounds } from '../features/editor/paperScene';
import { ToolRail } from '../features/editor/ToolRail';
import { Preview3DPanel } from '../features/preview3d/Preview3DPanel';

const SCENE = buildPaperScene(EXAMPLE_DOCUMENT);
const SCENE_BOUNDS = getSceneBounds(SCENE);

function App() {
  const zoom = useEditorStore((state) => state.viewport.zoom);
  const desktopPanels = useEditorStore((state) => state.desktopPanels);

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-paper-bg text-ink">
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border bg-surface px-3 py-2">
        <h1 className="text-base font-semibold">Dihedral</h1>
        <button
          type="button"
          onClick={() => {
            if (SCENE_BOUNDS) {
              useEditorStore.getState().fitView(SCENE_BOUNDS);
            }
          }}
          className="rounded border border-border bg-paper-bg px-2 py-1 text-sm text-ink hover:border-focus focus-visible:outline-2 focus-visible:outline-focus"
        >
          Ajustar vista
        </button>
        <span data-testid="zoom-readout" className="text-sm text-ink-muted">
          {Math.round(zoom * 100)} %
        </span>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            aria-pressed={desktopPanels.inspector}
            onClick={() => useEditorStore.getState().togglePanel('inspector')}
            className="rounded border border-border bg-paper-bg px-2 py-1 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus"
          >
            Inspector
          </button>
          <button
            type="button"
            aria-pressed={desktopPanels.preview3d}
            onClick={() => useEditorStore.getState().togglePanel('preview3d')}
            className="rounded border border-border bg-paper-bg px-2 py-1 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus"
          >
            Vista 3D
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <ToolRail />
        <main className="min-w-0 flex-1">
          <PaperCanvas scene={SCENE} />
        </main>
        <aside className="flex w-72 shrink-0 flex-col overflow-y-auto border-l border-border">
          {desktopPanels.inspector && <InspectorPanel />}
          {desktopPanels.preview3d && <Preview3DPanel />}
        </aside>
      </div>
    </div>
  );
}

export default App;
