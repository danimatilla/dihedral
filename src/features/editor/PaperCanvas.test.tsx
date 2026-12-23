// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXAMPLE_DOCUMENT } from './exampleDocument';
import { useEditorStore } from './editorStore';
import { PaperCanvas } from './PaperCanvas';
import { buildPaperScene } from './paperScene';
import { worldToScreen } from './viewport';

const SCENE = buildPaperScene(EXAMPLE_DOCUMENT);
const SIZE = { width: 800, height: 600 };

class ResizeObserverStub {
  private readonly callback: ResizeObserverCallback;

  constructor(callback: ResizeObserverCallback) {
    this.callback = callback;
  }

  observe(): void {
    this.callback(
      [{ contentRect: { width: SIZE.width, height: SIZE.height } } as ResizeObserverEntry],
      this,
    );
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

describe('PaperCanvas', () => {
  it('renders the six ordered layers and read-only example projections', () => {
    const { container } = render(<PaperCanvas scene={SCENE} />);

    const layers = Array.from(container.querySelectorAll('g[data-layer]')).map((group) =>
      group.getAttribute('data-layer'),
    );
    expect(layers).toEqual(['paper', 'grid', 'reference', 'ground-line', 'projections', 'labels']);

    const markers = container.querySelectorAll('g[data-layer="projections"] > *');
    const labels = container.querySelectorAll('g[data-layer="labels"] > *');
    expect(markers).toHaveLength(14);
    expect(labels).toHaveLength(14);

    expect(container.querySelectorAll('circle[data-projection="horizontal"]')).toHaveLength(7);
    expect(container.querySelectorAll('polygon[data-projection="vertical"]')).toHaveLength(7);

    for (const projection of SCENE.projections) {
      const marker = container.querySelector(
        `[data-layer="projections"] [data-point-id="${projection.pointId}"][data-projection="${projection.kind}"]`,
      );
      const label = container.querySelector(
        `[data-layer="labels"] [data-point-id="${projection.pointId}"][data-projection="${projection.kind}"]`,
      );
      expect(marker).toBeInTheDocument();
      expect(label).toHaveAttribute('data-label', projection.label);
    }
  });

  it('places the ground line via worldToScreen and sets data-ready after initial fit', () => {
    const { container } = render(<PaperCanvas scene={SCENE} />);

    const canvas = screen.getByTestId('paper-canvas');
    expect(canvas).toHaveAttribute('data-ready', 'true');

    const viewport = useEditorStore.getState().viewport;
    const groundLineY = worldToScreen({ x: 0, y: 0 }, viewport).y;
    const referenceAxisX = worldToScreen({ x: 0, y: 0 }, viewport).x;

    const groundLine = container.querySelector('g[data-layer="ground-line"] > line');
    expect(groundLine).toHaveAttribute('y1', String(groundLineY));
    expect(groundLine).toHaveAttribute('y2', String(groundLineY));

    const referenceAxis = container.querySelector('g[data-layer="reference"] > line');
    expect(referenceAxis).toHaveAttribute('x1', String(referenceAxisX));
    expect(referenceAxis).toHaveAttribute('x2', String(referenceAxisX));

    expect(screen.getByText('PV')).toBeInTheDocument();
    expect(screen.getByText('PH')).toBeInTheDocument();
  });
});
