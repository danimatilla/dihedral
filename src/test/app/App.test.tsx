// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyDocument } from '../../domain/document';
import { EDITOR_TOOLS, useDocumentStore } from '../../features/editor/documentStore';
import { EXAMPLE_DOCUMENT } from '../../features/editor/exampleDocument';
import { useEditorStore } from '../../features/editor/editorStore';
import App from '../../app/App';

class ResizeObserverStub {
  private readonly callback: ResizeObserverCallback;

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
  }

  observe(): void {
    this.callback([{ contentRect: { width: 800, height: 600 } } as ResizeObserverEntry], this);
  }

  unobserve(): void {}
  disconnect(): void {}
}

const mediaListeners = new Set<() => void>();
let narrowMedia = false;

function setNarrowMedia(narrow: boolean): void {
  narrowMedia = narrow;
  for (const listener of mediaListeners) {
    listener();
  }
}

beforeEach(() => {
  mediaListeners.clear();
  narrowMedia = false;
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      get matches() {
        return query === '(max-width: 1023px)' && narrowMedia;
      },
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: (_type: string, listener: () => void) => {
        mediaListeners.add(listener);
      },
      removeEventListener: (_type: string, listener: () => void) => {
        mediaListeners.delete(listener);
      },
      dispatchEvent: vi.fn(),
    })),
  );
  useEditorStore.setState({
    viewport: { zoom: 1, panX: 0, panY: 0 },
    canvasSize: { width: 0, height: 0 },
    isNarrow: false,
    desktopPanels: { inspector: true, preview3d: true },
    activeDrawer: null,
    hasInitialFit: false,
  });
  useDocumentStore.setState({
    document: EXAMPLE_DOCUMENT,
    history: { past: [], future: [], limit: 100 },
    selectedIds: [],
    activeTool: EDITOR_TOOLS.SELECT,
    snapEnabled: true,
    dragPreview: null,
    errorMessage: null,
    anchorPointId: null,
    pendingDelete: null,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('App', () => {
  it('renders the desktop shell with example canvas, panels and disabled tools', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Dihedral', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ajustar vista' })).toBeInTheDocument();
    expect(screen.getByTestId('snap-toggle')).toHaveAttribute('data-snap-enabled', 'true');
    expect(screen.getByTestId('undo-button')).toBeDisabled();
    expect(screen.getByTestId('redo-button')).toBeDisabled();
    expect(screen.getByTestId('zoom-readout')).toHaveTextContent('210 %');
    expect(screen.getByTestId('paper-canvas')).toHaveAttribute('data-ready', 'true');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    expect(screen.getByTestId('select-tool')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('point-tool')).toBeEnabled();
    expect(screen.getByTestId('line-tool')).toBeEnabled();
    expect(screen.getByTestId('segment-tool')).toBeEnabled();

    for (const tool of ['Plano']) {
      expect(screen.getByRole('button', { name: tool })).toBeDisabled();
    }

    expect(screen.getByRole('heading', { name: 'Inspector' })).toBeInTheDocument();
    expect(screen.getByText('Sin selección')).toBeInTheDocument();
    expect(
      screen.getByText('Selecciona un punto en el lienzo para editar sus coordenadas.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Vista 3D' })).toBeInTheDocument();
    expect(screen.getByText('La vista 3D con plegado llegará en la Fase 11.')).toBeInTheDocument();
  });

  it('toggles desktop panels independently and fits the view', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: 'Inspector' }));
    expect(useEditorStore.getState().desktopPanels).toEqual({ inspector: false, preview3d: true });
    expect(screen.queryByText('Sin selección')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Vista 3D' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Vista 3D' }));
    expect(useEditorStore.getState().desktopPanels).toEqual({ inspector: false, preview3d: false });
    expect(screen.queryByRole('heading', { name: 'Vista 3D' })).not.toBeInTheDocument();

    useEditorStore.getState().pan(100, 50);
    fireEvent.click(screen.getByRole('button', { name: 'Ajustar vista' }));
    expect(useEditorStore.getState().viewport.panX).toBeCloseTo(400);
    expect(useEditorStore.getState().viewport.panY).toBeCloseTo(300);
  });

  it('toggles snap and exposes undo/redo state from the document store', () => {
    render(<App />);

    const snap = screen.getByTestId('snap-toggle');
    const undo = screen.getByTestId('undo-button');
    const redo = screen.getByTestId('redo-button');

    expect(snap).toHaveAttribute('data-snap-enabled', 'true');
    expect(undo).toBeDisabled();
    expect(redo).toBeDisabled();

    fireEvent.click(snap);
    expect(useDocumentStore.getState().snapEnabled).toBe(false);
    expect(snap).toHaveAttribute('data-snap-enabled', 'false');

    act(() => {
      useDocumentStore.getState().createPoint({ x: 1, y: 2, z: 0 });
    });
    expect(undo).toBeEnabled();
    expect(redo).toBeDisabled();

    fireEvent.click(undo);
    expect(useDocumentStore.getState().document.points).toHaveLength(
      EXAMPLE_DOCUMENT.points.length,
    );
    expect(undo).toBeDisabled();
    expect(redo).toBeEnabled();

    fireEvent.click(redo);
    expect(useDocumentStore.getState().document.points).toHaveLength(
      EXAMPLE_DOCUMENT.points.length + 1,
    );
    expect(undo).toBeEnabled();
    expect(redo).toBeDisabled();
  });

  it('opens exclusive drawers in narrow mode and closes them with Cerrar, Escape and outside click', async () => {
    setNarrowMedia(true);
    render(<App />);

    expect(useEditorStore.getState().isNarrow).toBe(true);
    expect(screen.getByTestId('paper-canvas')).toHaveAttribute('data-ready', 'true');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('Sin selección')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Inspector' }));
    expect(screen.getByRole('dialog', { name: 'Inspector' })).toBeInTheDocument();
    expect(screen.getByText('Sin selección')).toBeInTheDocument();
    expect(screen.getByText('Inspector', { selector: 'button' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(useEditorStore.getState().activeDrawer).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Vista 3D' }));
    expect(screen.getByRole('dialog', { name: 'Vista 3D' })).toBeInTheDocument();
    expect(screen.getByText('La vista 3D con plegado llegará en la Fase 11.')).toBeInTheDocument();
    expect(screen.queryByText('Sin selección')).not.toBeInTheDocument();

    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.pointerDown(document.body, { button: 0 });
    fireEvent.click(document.body, { button: 0 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(useEditorStore.getState().activeDrawer).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Vista 3D' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(useEditorStore.getState().activeDrawer).toBeNull();
    expect(useEditorStore.getState().desktopPanels).toEqual({ inspector: true, preview3d: true });
  });

  it('resets the viewport when fitting an empty document', () => {
    act(() => {
      useDocumentStore.setState({ document: createEmptyDocument() });
    });
    render(<App />);

    useEditorStore.getState().pan(100, 50);
    fireEvent.click(screen.getByRole('button', { name: 'Ajustar vista' }));
    expect(useEditorStore.getState().viewport).toEqual({ zoom: 1, panX: 0, panY: 0 });

    useEditorStore.getState().pan(80, 20);
    fireEvent.keyDown(window, { key: '0' });
    expect(useEditorStore.getState().viewport).toEqual({ zoom: 1, panX: 0, panY: 0 });
  });

  it('closes the active drawer when switching layout modes and preserves desktop panels', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Inspector' }));

    act(() => {
      setNarrowMedia(true);
    });
    expect(useEditorStore.getState().isNarrow).toBe(true);
    expect(useEditorStore.getState().activeDrawer).toBeNull();
    expect(useEditorStore.getState().desktopPanels).toEqual({ inspector: false, preview3d: true });

    fireEvent.click(screen.getByRole('button', { name: 'Inspector' }));
    expect(screen.getByRole('dialog', { name: 'Inspector' })).toBeInTheDocument();

    act(() => {
      setNarrowMedia(false);
    });
    expect(useEditorStore.getState().isNarrow).toBe(false);
    expect(useEditorStore.getState().activeDrawer).toBeNull();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('Sin selección')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Vista 3D' })).toBeInTheDocument();
  });
});
