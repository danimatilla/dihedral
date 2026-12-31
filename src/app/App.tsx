import { useEffect, useMemo } from 'react';
import { Dialog } from 'radix-ui';
import { useDocumentStore } from '../features/editor/documentStore';
import { useEditorStore } from '../features/editor/editorStore';
import { InspectorPanel } from '../components/InspectorPanel';
import { PaperCanvas } from '../components/PaperCanvas';
import { buildPaperScene, getSceneBounds } from '../features/editor/paperScene';
import { ToolRail } from '../components/ToolRail';
import { Preview3DPanel } from '../components/Preview3DPanel';
import { useMediaQuery } from './useMediaQuery';
import type { PanelId } from '../features/editor/editorStore';
const BUTTON_CLASS =
  'rounded border border-border bg-paper-bg px-2 py-1 text-sm text-ink hover:border-focus focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-60';
const TITLE_CLASS = 'text-sm font-semibold text-ink';

function App() {
  const isNarrow = useMediaQuery('(max-width: 1023px)');
  const zoom = useEditorStore((state) => state.viewport.zoom);
  const desktopPanels = useEditorStore((state) => state.desktopPanels);
  const activeDrawer = useEditorStore((state) => state.activeDrawer);
  const document = useDocumentStore((state) => state.document);
  const history = useDocumentStore((state) => state.history);
  const snapEnabled = useDocumentStore((state) => state.snapEnabled);
  const pendingDelete = useDocumentStore((state) => state.pendingDelete);
  const scene = useMemo(() => buildPaperScene(document), [document]);
  const bounds = useMemo(() => getSceneBounds(scene), [scene]);

  useEffect(() => {
    useEditorStore.getState().setIsNarrow(isNarrow);
  }, [isNarrow]);

  const isPanelOpen = (panel: PanelId) =>
    isNarrow ? activeDrawer === panel : desktopPanels[panel];

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-paper-bg text-ink">
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border bg-surface px-3 py-2">
        <h1 className="text-base font-semibold">Dihedral</h1>
        <button
          type="button"
          onClick={() => {
            if (bounds) {
              useEditorStore.getState().fitView(bounds);
            } else {
              useEditorStore.getState().resetView();
            }
          }}
          className={BUTTON_CLASS}
        >
          Ajustar vista
        </button>
        <button
          type="button"
          data-testid="snap-toggle"
          data-snap-enabled={snapEnabled ? 'true' : 'false'}
          aria-pressed={snapEnabled}
          onClick={() => useDocumentStore.getState().toggleSnap()}
          className={BUTTON_CLASS}
        >
          Imán
        </button>
        <button
          type="button"
          data-testid="undo-button"
          disabled={history.past.length === 0}
          onClick={() => useDocumentStore.getState().undo()}
          className={BUTTON_CLASS}
        >
          Deshacer
        </button>
        <button
          type="button"
          data-testid="redo-button"
          disabled={history.future.length === 0}
          onClick={() => useDocumentStore.getState().redo()}
          className={BUTTON_CLASS}
        >
          Rehacer
        </button>
        <span data-testid="zoom-readout" className="text-sm text-ink-muted">
          {Math.round(zoom * 100)} %
        </span>
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            aria-pressed={isPanelOpen('inspector')}
            onClick={() => useEditorStore.getState().togglePanel('inspector')}
            className={BUTTON_CLASS}
          >
            Inspector
          </button>
          <button
            type="button"
            aria-pressed={isPanelOpen('preview3d')}
            onClick={() => useEditorStore.getState().togglePanel('preview3d')}
            className={BUTTON_CLASS}
          >
            Vista 3D
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
        <ToolRail />
        <main className="min-w-0 flex-1">
          <PaperCanvas scene={scene} />
        </main>
        {!isNarrow && (
          <aside className="flex w-72 shrink-0 flex-col overflow-y-auto border-l border-border">
            {desktopPanels.inspector && <InspectorPanel />}
            {desktopPanels.preview3d && <Preview3DPanel />}
          </aside>
        )}
      </div>

      {isNarrow && (
        <Dialog.Root
          open={activeDrawer !== null}
          onOpenChange={(open) => {
            if (!open) {
              useEditorStore.getState().closeDrawer();
            }
          }}
        >
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/30" />
            <Dialog.Content className="fixed inset-y-0 right-0 z-50 flex w-80 max-w-[85vw] flex-col overflow-y-auto border-l border-border bg-surface p-4 shadow-lg">
              <div className="flex justify-end">
                <Dialog.Close asChild>
                  <button type="button" className={BUTTON_CLASS}>
                    Cerrar
                  </button>
                </Dialog.Close>
              </div>
              {activeDrawer === 'inspector' && (
                <InspectorPanel
                  title={<Dialog.Title className={TITLE_CLASS}>Inspector</Dialog.Title>}
                />
              )}
              {activeDrawer === 'preview3d' && (
                <Preview3DPanel
                  title={<Dialog.Title className={TITLE_CLASS}>Vista 3D</Dialog.Title>}
                />
              )}
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      )}

      <Dialog.Root
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) {
            useDocumentStore.getState().cancelDelete();
          }
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/30" />
          <Dialog.Content
            data-testid="delete-confirm-dialog"
            className="fixed left-1/2 top-1/2 z-50 flex w-80 -translate-x-1/2 -translate-y-1/2 flex-col gap-3 rounded border border-border bg-surface p-4 text-ink shadow-lg"
          >
            <Dialog.Title className={TITLE_CLASS}>Confirmar borrado</Dialog.Title>
            {pendingDelete && (
              <Dialog.Description className="text-sm text-ink">
                {`Se borrarán también ${pendingDelete.dependentIds.length} entidades dependientes. Esta acción se puede deshacer.`}
              </Dialog.Description>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                data-testid="delete-confirm-cancel"
                onClick={() => useDocumentStore.getState().cancelDelete()}
                className={BUTTON_CLASS}
              >
                Cancelar
              </button>
              <button
                type="button"
                data-testid="delete-confirm-accept"
                onClick={() => useDocumentStore.getState().confirmDelete()}
                className={BUTTON_CLASS}
              >
                Borrar
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

export default App;
