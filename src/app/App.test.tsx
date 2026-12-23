// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEditorStore } from '../features/editor/editorStore';
import App from './App';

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

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverStub);
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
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
    expect(screen.getByTestId('zoom-readout')).toHaveTextContent('210 %');
    expect(screen.getByTestId('paper-canvas')).toHaveAttribute('data-ready', 'true');

    for (const tool of ['Punto', 'Recta', 'Segmento', 'Plano']) {
      expect(screen.getByRole('button', { name: tool })).toBeDisabled();
    }

    expect(screen.getByRole('heading', { name: 'Inspector' })).toBeInTheDocument();
    expect(screen.getByText('Sin selección')).toBeInTheDocument();
    expect(
      screen.getByText('La selección y la edición de entidades llegarán en la Fase 5.'),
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
});
