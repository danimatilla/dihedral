// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyDocument } from '../../domain/document';
import { EDITOR_TOOLS, useDocumentStore } from '../../features/editor/documentStore';
import { EXAMPLE_DOCUMENT } from '../../features/editor/exampleDocument';
import { useEditorStore } from '../../features/editor/editorStore';
import { DRAG_THRESHOLD_PX } from '../../features/editor/hitTesting';
import { PaperCanvas } from '../../components/PaperCanvas';
import { buildPaperScene, getSceneBounds } from '../../features/editor/paperScene';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  WHEEL_ZOOM_SENSITIVITY,
  fitBounds,
  panBy,
  worldToScreen,
  zoomAt,
} from '../../features/editor/viewport';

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

describe('PaperCanvas', () => {
  it('renders the ordered layers and example projections', () => {
    const { container } = render(<PaperCanvas scene={SCENE} />);

    const layers = Array.from(container.querySelectorAll('g[data-layer]')).map((group) =>
      group.getAttribute('data-layer'),
    );
    expect(layers).toEqual([
      'paper',
      'grid',
      'reference',
      'ground-line',
      'snap-guides',
      'projections',
      'labels',
      'selection',
      'marquee',
      'stack-badges',
    ]);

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

  it('zooms with the wheel anchored at the pointer and clamps zoom', () => {
    render(<PaperCanvas scene={SCENE} />);
    const canvas = screen.getByTestId('paper-canvas');
    const before = useEditorStore.getState().viewport;
    const anchor = { x: 200, y: 100 };
    const factor = Math.exp(100 * WHEEL_ZOOM_SENSITIVITY);

    const notPrevented = fireEvent.wheel(canvas, { deltaY: -100, clientX: 200, clientY: 100 });
    expect(notPrevented).toBe(false);
    expect(useEditorStore.getState().viewport).toEqual(zoomAt(before, anchor, factor));

    const worldBefore = worldToScreen({ x: 0, y: 0 }, before);
    expect(worldToScreen({ x: 0, y: 0 }, useEditorStore.getState().viewport).x).not.toBe(
      worldBefore.x,
    );

    useEditorStore.setState({ viewport: { zoom: MAX_ZOOM, panX: 0, panY: 0 } });
    fireEvent.wheel(canvas, { deltaY: -500, clientX: 200, clientY: 100 });
    expect(useEditorStore.getState().viewport.zoom).toBe(MAX_ZOOM);

    useEditorStore.setState({ viewport: { zoom: MIN_ZOOM, panX: 0, panY: 0 } });
    fireEvent.wheel(canvas, { deltaY: 500, clientX: 200, clientY: 100 });
    expect(useEditorStore.getState().viewport.zoom).toBe(MIN_ZOOM);
  });

  it('normalizes line-based wheel deltas', () => {
    render(<PaperCanvas scene={SCENE} />);
    const canvas = screen.getByTestId('paper-canvas');
    const before = useEditorStore.getState().viewport;

    fireEvent.wheel(canvas, { deltaMode: 1, deltaY: -1, clientX: 100, clientY: 100 });

    expect(useEditorStore.getState().viewport).toEqual(
      zoomAt(before, { x: 100, y: 100 }, Math.exp(16 * WHEEL_ZOOM_SENSITIVITY)),
    );
  });

  it('pans with the middle button using pointer capture', () => {
    render(<PaperCanvas scene={SCENE} />);
    const canvas = screen.getByTestId('paper-canvas');
    const capture = vi.fn();
    const release = vi.fn();
    canvas.setPointerCapture = capture;
    canvas.hasPointerCapture = vi.fn().mockReturnValue(true);
    canvas.releasePointerCapture = release;

    const before = useEditorStore.getState().viewport;
    fireEvent.pointerDown(canvas, { button: 1, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(canvas, { button: 1, pointerId: 1, clientX: 130, clientY: 80 });
    fireEvent.pointerUp(canvas, { button: 1, pointerId: 1, clientX: 130, clientY: 80 });

    expect(capture).toHaveBeenCalledWith(1);
    expect(release).toHaveBeenCalledWith(1);
    expect(useEditorStore.getState().viewport).toEqual(panBy(before, 30, -20));
  });

  it('pans with Space + primary button but not with a plain primary drag', () => {
    render(<PaperCanvas scene={SCENE} />);
    const canvas = screen.getByTestId('paper-canvas');
    const initial = useEditorStore.getState().viewport;

    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(canvas, { button: 0, pointerId: 1, clientX: 150, clientY: 150 });
    fireEvent.pointerUp(canvas, { button: 0, pointerId: 1, clientX: 150, clientY: 150 });
    expect(useEditorStore.getState().viewport).toEqual(initial);

    fireEvent.keyDown(window, { code: 'Space', key: ' ' });
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 2, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(canvas, { button: 0, pointerId: 2, clientX: 140, clientY: 120 });
    fireEvent.pointerUp(canvas, { button: 0, pointerId: 2, clientX: 140, clientY: 120 });
    fireEvent.keyUp(window, { code: 'Space', key: ' ' });

    expect(useEditorStore.getState().viewport).toEqual(panBy(initial, 40, 20));
  });

  it('pinches with two touch pointers and applies midpoint pan', () => {
    render(<PaperCanvas scene={SCENE} />);
    const canvas = screen.getByTestId('paper-canvas');
    canvas.setPointerCapture = vi.fn();
    canvas.hasPointerCapture = vi.fn().mockReturnValue(true);
    canvas.releasePointerCapture = vi.fn();

    const before = useEditorStore.getState().viewport;
    fireEvent.pointerDown(canvas, {
      pointerType: 'touch',
      pointerId: 1,
      button: 0,
      clientX: 100,
      clientY: 100,
    });
    fireEvent.pointerDown(canvas, {
      pointerType: 'touch',
      pointerId: 2,
      button: 0,
      clientX: 200,
      clientY: 100,
    });
    fireEvent.pointerMove(canvas, {
      pointerType: 'touch',
      pointerId: 2,
      button: 0,
      clientX: 300,
      clientY: 100,
    });

    const expected = panBy(zoomAt(before, { x: 200, y: 100 }, 2), 50, 0);
    const actual = useEditorStore.getState().viewport;
    expect(actual.zoom).toBeCloseTo(expected.zoom);
    expect(actual.panX).toBeCloseTo(expected.panX);
    expect(actual.panY).toBeCloseTo(expected.panY);

    fireEvent.pointerUp(canvas, { pointerType: 'touch', pointerId: 1 });
    fireEvent.pointerUp(canvas, { pointerType: 'touch', pointerId: 2 });
  });

  it('supports 0, +/= and -/_ shortcuts', () => {
    render(<PaperCanvas scene={SCENE} />);
    const fitted = useEditorStore.getState().viewport;
    const sceneBounds = getSceneBounds(SCENE);
    expect(sceneBounds).not.toBeNull();
    expect(fitted).toEqual(fitBounds(sceneBounds as NonNullable<typeof sceneBounds>, SIZE));

    useEditorStore.getState().pan(50, 50);
    fireEvent.keyDown(window, { key: '0' });
    expect(useEditorStore.getState().viewport).toEqual(fitted);

    fireEvent.keyDown(window, { key: '+' });
    expect(useEditorStore.getState().viewport).toEqual(
      zoomAt(fitted, { x: SIZE.width / 2, y: SIZE.height / 2 }, 1.2),
    );

    fireEvent.keyDown(window, { key: '=' });
    expect(useEditorStore.getState().viewport.zoom).toBeCloseTo(fitted.zoom * 1.2 * 1.2);

    fireEvent.keyDown(window, { key: '-' });
    const afterMinus = useEditorStore.getState().viewport.zoom;
    fireEvent.keyDown(window, { key: '_' });
    expect(afterMinus).toBeCloseTo(fitted.zoom * 1.2);
    expect(useEditorStore.getState().viewport.zoom).toBeCloseTo(fitted.zoom);
  });

  it('ignores shortcuts in editable and interactive targets', () => {
    render(
      <>
        <PaperCanvas scene={SCENE} />
        <input data-testid="shortcut-input" />
        <button type="button">Action</button>
        <div contentEditable suppressContentEditableWarning>
          Editable
        </div>
      </>,
    );
    const before = useEditorStore.getState().viewport;
    useDocumentStore.getState().setTool(EDITOR_TOOLS.POINT);

    fireEvent.keyDown(screen.getByTestId('shortcut-input'), { key: '+' });
    fireEvent.keyDown(screen.getByRole('button', { name: 'Action' }), { key: '0' });
    fireEvent.keyDown(screen.getByText('Editable'), { key: '-' });
    fireEvent.keyDown(screen.getByTestId('shortcut-input'), { key: 'Escape' });

    expect(useEditorStore.getState().viewport).toEqual(before);
    expect(useDocumentStore.getState().activeTool).toBe(EDITOR_TOOLS.POINT);
  });

  function clickCanvas(
    canvas: HTMLElement,
    position: { x: number; y: number },
    options: { altKey?: boolean; shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean } = {},
  ): void {
    fireEvent.pointerDown(canvas, {
      button: 0,
      pointerId: 1,
      clientX: position.x,
      clientY: position.y,
      ...options,
    });
    fireEvent.pointerUp(canvas, {
      button: 0,
      pointerId: 1,
      clientX: position.x,
      clientY: position.y,
      ...options,
    });
  }

  function paperScreen(x: number, y: number) {
    return worldToScreen({ x, y }, useEditorStore.getState().viewport);
  }

  it('creates points on PH, PV and LT with the point tool and keeps it active', () => {
    render(<PaperCanvas scene={SCENE} />);
    const canvas = screen.getByTestId('paper-canvas');
    useDocumentStore.getState().setTool(EDITOR_TOOLS.POINT);

    clickCanvas(canvas, paperScreen(5.1, 4.1));
    const created = useDocumentStore.getState().document.points.at(-1);
    expect(created?.id).toEqual(expect.any(String));
    expect({ x: created?.x, y: created?.y, z: created?.z }).toEqual({ x: 5, y: 4, z: 0 });
    expect(useDocumentStore.getState().activeTool).toBe(EDITOR_TOOLS.POINT);
    const createdId = useDocumentStore.getState().selectedIds;
    expect(createdId).toHaveLength(1);

    clickCanvas(canvas, paperScreen(-5.1, -4.1));
    expect(useDocumentStore.getState().document.points.at(-1)).toMatchObject({
      x: -5,
      y: 0,
      z: 4,
    });

    clickCanvas(canvas, paperScreen(6.1, 0.1));
    expect(useDocumentStore.getState().document.points.at(-1)).toMatchObject({
      x: 6,
      y: 0,
      z: 0,
    });
  });

  it('suppresses snapping while Alt is held during creation', () => {
    render(<PaperCanvas scene={SCENE} />);
    const canvas = screen.getByTestId('paper-canvas');
    useDocumentStore.getState().setTool(EDITOR_TOOLS.POINT);

    clickCanvas(canvas, paperScreen(5.12, 4.12), { altKey: true });
    const created = useDocumentStore.getState().document.points.at(-1);
    expect(created?.x).toBeCloseTo(5.12);
    expect(created?.y).toBeCloseTo(4.12);
    expect(created?.z).toBe(0);
  });

  it('does not create points over existing projections or on drags past the threshold', () => {
    render(<PaperCanvas scene={SCENE} />);
    const canvas = screen.getByTestId('paper-canvas');
    useDocumentStore.getState().setTool(EDITOR_TOOLS.POINT);

    const { x, y } = paperScreen(2, 3);
    clickCanvas(canvas, { x, y });
    expect(useDocumentStore.getState().document.points).toHaveLength(
      EXAMPLE_DOCUMENT.points.length,
    );
    expect(useDocumentStore.getState().selectedIds).toEqual(['point-a']);

    fireEvent.pointerDown(canvas, {
      button: 0,
      pointerId: 2,
      clientX: paperScreen(7, 4).x,
      clientY: paperScreen(7, 4).y,
    });
    fireEvent.pointerMove(canvas, {
      button: 0,
      pointerId: 2,
      clientX: paperScreen(7, 4).x + DRAG_THRESHOLD_PX + 1,
      clientY: paperScreen(7, 4).y,
    });
    fireEvent.pointerUp(canvas, {
      button: 0,
      pointerId: 2,
      clientX: paperScreen(7, 4).x + DRAG_THRESHOLD_PX + 1,
      clientY: paperScreen(7, 4).y,
    });
    expect(useDocumentStore.getState().document.points).toHaveLength(
      EXAMPLE_DOCUMENT.points.length,
    );
  });

  it('keeps a selected point among stacked coincident markers without duplicating', () => {
    const stacked = {
      ...createEmptyDocument(),
      points: [
        { id: 'p1', x: 1, y: 2, z: 0 },
        { id: 'p2', x: 1, y: 2, z: 0 },
      ],
      dependencies: [],
    };
    useDocumentStore.setState({ document: stacked });
    useDocumentStore.getState().setSelection(['p2']);
    useDocumentStore.getState().setTool(EDITOR_TOOLS.POINT);
    useEditorStore.setState({ hasInitialFit: true, viewport: { zoom: 1, panX: 0, panY: 0 } });

    const { container } = render(<PaperCanvas scene={buildPaperScene(stacked)} />);
    const canvas = screen.getByTestId('paper-canvas');
    clickCanvas(canvas, paperScreen(1, 2));

    expect(useDocumentStore.getState().document.points).toHaveLength(2);
    expect(useDocumentStore.getState().selectedIds).toEqual(['p2']);

    pointerDown(canvas, paperScreen(1, 2));
    pointerMove(canvas, paperScreen(3.1, 4.1));
    pointerUp(canvas, paperScreen(3.1, 4.1));
    expect(useDocumentStore.getState().document.points[1]).toEqual({
      id: 'p2',
      x: 3,
      y: 4,
      z: 0,
    });

    act(() => {
      useDocumentStore.setState({
        document: stacked,
        history: { past: [], future: [], limit: 100 },
        selectedIds: [],
      });
    });
    clickCanvas(canvas, paperScreen(1, 2));
    expect(canvas).toHaveAttribute('data-stack-selector-open', 'true');
    expect(useDocumentStore.getState().document.points).toHaveLength(2);
    expect(container.querySelectorAll('g[data-layer]')).toHaveLength(10);
  });

  it('returns to Select from Point with Escape when no drag is active', () => {
    render(<PaperCanvas scene={SCENE} />);
    useDocumentStore.getState().setTool(EDITOR_TOOLS.POINT);

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(useDocumentStore.getState().activeTool).toBe(EDITOR_TOOLS.SELECT);
  });

  function pointerDown(
    canvas: HTMLElement,
    position: { x: number; y: number },
    options: { altKey?: boolean; pointerId?: number } = {},
  ): void {
    fireEvent.pointerDown(canvas, {
      button: 0,
      pointerId: options.pointerId ?? 1,
      clientX: position.x,
      clientY: position.y,
      ...options,
    });
  }

  function pointerMove(
    canvas: HTMLElement,
    position: { x: number; y: number },
    options: { altKey?: boolean; pointerId?: number } = {},
  ): void {
    fireEvent.pointerMove(canvas, {
      button: 0,
      pointerId: options.pointerId ?? 1,
      clientX: position.x,
      clientY: position.y,
      ...options,
    });
  }

  function pointerUp(
    canvas: HTMLElement,
    position: { x: number; y: number },
    options: { altKey?: boolean; pointerId?: number } = {},
  ): void {
    fireEvent.pointerUp(canvas, {
      button: 0,
      pointerId: options.pointerId ?? 1,
      clientX: position.x,
      clientY: position.y,
      ...options,
    });
  }

  function getPoint(id: string) {
    return useDocumentStore.getState().document.points.find((point) => point.id === id);
  }

  it('drags the horizontal projection keeping z and moving the shared x', () => {
    render(<PaperCanvas scene={SCENE} />);
    const canvas = screen.getByTestId('paper-canvas');

    pointerDown(canvas, paperScreen(2, 3));
    pointerMove(canvas, paperScreen(5.1, 4.1));

    expect(useDocumentStore.getState().dragPreview).toEqual({
      pointIds: ['point-a'],
      kind: 'horizontal',
      origin: { x: 2, y: 3, z: 2 },
      to: { x: 5, y: 4, z: 2 },
    });
    expect(getPoint('point-a')).toEqual({ id: 'point-a', x: 2, y: 3, z: 2 });
    expect(useDocumentStore.getState().history.past).toHaveLength(0);

    pointerUp(canvas, paperScreen(5.1, 4.1));

    expect(getPoint('point-a')).toEqual({ id: 'point-a', x: 5, y: 4, z: 2 });
    expect(useDocumentStore.getState().dragPreview).toBeNull();
    expect(useDocumentStore.getState().history.past).toHaveLength(1);
    expect(useDocumentStore.getState().selectedIds).toEqual(['point-a']);
  });

  it('drags the vertical projection keeping y and deriving z from paper y', () => {
    render(<PaperCanvas scene={SCENE} />);
    const canvas = screen.getByTestId('paper-canvas');

    pointerDown(canvas, paperScreen(2, -2));
    pointerMove(canvas, paperScreen(5.1, -5.1));
    pointerUp(canvas, paperScreen(5.1, -5.1));

    expect(getPoint('point-a')).toEqual({ id: 'point-a', x: 5, y: 3, z: 5 });
    expect(useDocumentStore.getState().history.past).toHaveLength(1);
  });

  it('drags a multi-selection with a single paper delta and one history step', () => {
    render(<PaperCanvas scene={SCENE} />);
    const canvas = screen.getByTestId('paper-canvas');
    useDocumentStore.getState().setSelection(['point-a', 'point-b']);

    pointerDown(canvas, paperScreen(2, 3));
    pointerMove(canvas, paperScreen(3.1, 4.1));
    expect(useDocumentStore.getState().dragPreview).toMatchObject({
      pointIds: ['point-a', 'point-b'],
      to: { x: 3, y: 4, z: 2 },
    });
    pointerUp(canvas, paperScreen(3.1, 4.1));

    expect(getPoint('point-a')).toEqual({ id: 'point-a', x: 3, y: 4, z: 2 });
    expect(getPoint('point-b')).toEqual({ id: 'point-b', x: -1, y: -1, z: 3 });
    expect(useDocumentStore.getState().selectedIds).toEqual(['point-a', 'point-b']);
    expect(useDocumentStore.getState().history.past).toHaveLength(1);
  });

  it('snaps to a same-kind projection during drag and exposes active guides', () => {
    render(<PaperCanvas scene={SCENE} />);
    const canvas = screen.getByTestId('paper-canvas');

    pointerDown(canvas, paperScreen(2, 3));
    pointerMove(canvas, paperScreen(4.1, 2.1));

    expect(useDocumentStore.getState().dragPreview?.to).toEqual({ x: 4, y: 2, z: 2 });
    expect(canvas).toHaveAttribute('data-snap-active', 'true');

    pointerUp(canvas, paperScreen(4.1, 2.1));

    expect(getPoint('point-a')).toEqual({ id: 'point-a', x: 4, y: 2, z: 2 });
    expect(canvas).not.toHaveAttribute('data-snap-active');
  });

  it('suppresses snapping during drag while Alt is held', () => {
    render(<PaperCanvas scene={SCENE} />);
    const canvas = screen.getByTestId('paper-canvas');

    pointerDown(canvas, paperScreen(2, 3));
    pointerMove(canvas, paperScreen(4.05, 2.05));
    expect(useDocumentStore.getState().dragPreview?.to).toEqual({ x: 4, y: 2, z: 2 });

    fireEvent.keyDown(window, { key: 'Alt' });
    expect(useDocumentStore.getState().dragPreview?.to.x).toBeCloseTo(4.05);
    expect(useDocumentStore.getState().dragPreview?.to.y).toBeCloseTo(2.05);
    expect(canvas).not.toHaveAttribute('data-snap-active');

    fireEvent.keyUp(window, { key: 'Alt' });
    expect(useDocumentStore.getState().dragPreview?.to).toEqual({ x: 4, y: 2, z: 2 });

    pointerMove(canvas, paperScreen(4.05, 2.05), { altKey: true });
    pointerUp(canvas, paperScreen(4.05, 2.05), { altKey: true });
    expect(getPoint('point-a')?.x).toBeCloseTo(4.05);
    expect(getPoint('point-a')?.y).toBeCloseTo(2.05);
    expect(getPoint('point-a')?.z).toBe(2);
  });

  it('cancels a drag with Escape or pointercancel without changing document or history', () => {
    render(<PaperCanvas scene={SCENE} />);
    const canvas = screen.getByTestId('paper-canvas');

    pointerDown(canvas, paperScreen(2, 3));
    pointerMove(canvas, paperScreen(5.1, 4.1));
    expect(useDocumentStore.getState().dragPreview).not.toBeNull();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(useDocumentStore.getState().dragPreview).toBeNull();
    expect(canvas).not.toHaveAttribute('data-snap-active');
    pointerUp(canvas, paperScreen(5.1, 4.1));
    expect(getPoint('point-a')).toEqual({ id: 'point-a', x: 2, y: 3, z: 2 });
    expect(useDocumentStore.getState().history.past).toHaveLength(0);

    pointerDown(canvas, paperScreen(2, 3), { pointerId: 2 });
    pointerMove(canvas, paperScreen(5.1, 4.1), { pointerId: 2 });
    fireEvent.pointerCancel(canvas, {
      button: 0,
      pointerId: 2,
      clientX: paperScreen(5.1, 4.1).x,
      clientY: paperScreen(5.1, 4.1).y,
    });
    expect(useDocumentStore.getState().dragPreview).toBeNull();
    expect(getPoint('point-a')).toEqual({ id: 'point-a', x: 2, y: 3, z: 2 });
    expect(useDocumentStore.getState().history.past).toHaveLength(0);
  });

  it('selects a point with a click, highlights both projections and clears on empty click', () => {
    const { container } = render(<PaperCanvas scene={SCENE} />);
    const canvas = screen.getByTestId('paper-canvas');

    clickCanvas(canvas, paperScreen(2, 3));
    expect(useDocumentStore.getState().selectedIds).toEqual(['point-a']);
    expect(
      container.querySelectorAll('[data-layer="selection"] [data-testid="selection-halo"]'),
    ).toHaveLength(2);
    expect(
      container.querySelectorAll('[data-layer="projections"] [data-selected="true"]'),
    ).toHaveLength(2);
    expect(container.querySelectorAll('[data-layer="labels"] [data-selected="true"]')).toHaveLength(
      2,
    );

    clickCanvas(canvas, paperScreen(8, 8));
    expect(useDocumentStore.getState().selectedIds).toEqual([]);
    expect(container.querySelectorAll('[data-testid="selection-halo"]')).toHaveLength(0);
  });

  it('toggles selection membership with Shift, Ctrl and Meta modifiers', () => {
    render(<PaperCanvas scene={SCENE} />);
    const canvas = screen.getByTestId('paper-canvas');

    clickCanvas(canvas, paperScreen(2, 3), { shiftKey: true });
    expect(useDocumentStore.getState().selectedIds).toEqual(['point-a']);

    clickCanvas(canvas, paperScreen(-2, -2), { ctrlKey: true });
    expect(useDocumentStore.getState().selectedIds).toEqual(['point-a', 'point-b']);

    clickCanvas(canvas, paperScreen(2, 3), { metaKey: true });
    expect(useDocumentStore.getState().selectedIds).toEqual(['point-b']);
  });

  it('draws a marquee on empty paper and selects points with a projection inside', () => {
    const { container } = render(<PaperCanvas scene={SCENE} />);
    const canvas = screen.getByTestId('paper-canvas');
    const start = paperScreen(1.5, -2.5);
    const end = paperScreen(2.5, 3.5);

    pointerDown(canvas, start);
    pointerMove(canvas, end);
    const marquee = screen.getByTestId('marquee');
    expect(Number(marquee.getAttribute('width'))).toBeGreaterThan(0);
    expect(Number(marquee.getAttribute('height'))).toBeGreaterThan(0);
    expect(useDocumentStore.getState().selectedIds).toEqual([]);

    pointerUp(canvas, end);
    expect(screen.queryByTestId('marquee')).toBeNull();
    expect(useDocumentStore.getState().selectedIds).toEqual(['point-a']);
    expect(container.querySelectorAll('[data-testid="selection-halo"]')).toHaveLength(2);
  });

  it('ignores marquees smaller than the minimum size', () => {
    render(<PaperCanvas scene={SCENE} />);
    const canvas = screen.getByTestId('paper-canvas');
    const start = paperScreen(1.5, -2.5);

    pointerDown(canvas, start);
    pointerMove(canvas, { x: start.x + 2, y: start.y + 30 });
    pointerUp(canvas, { x: start.x + 2, y: start.y + 30 });

    expect(useDocumentStore.getState().selectedIds).toEqual([]);
    expect(screen.queryByTestId('marquee')).toBeNull();
  });

  it('renders snap guide elements in the snap-guides layer during a snapped drag', () => {
    const { container } = render(<PaperCanvas scene={SCENE} />);
    const canvas = screen.getByTestId('paper-canvas');

    pointerDown(canvas, paperScreen(2, 3));
    pointerMove(canvas, paperScreen(4.05, 2.05));

    const guides = container.querySelectorAll(
      '[data-layer="snap-guides"] [data-testid="snap-guide"]',
    );
    expect(guides).toHaveLength(1);
    expect(guides[0]).toHaveAttribute('data-guide-kind', 'projection');
    expect(canvas).toHaveAttribute('data-snap-active', 'true');

    pointerUp(canvas, paperScreen(4.05, 2.05));
    expect(container.querySelectorAll('[data-testid="snap-guide"]')).toHaveLength(0);
  });

  it('shows stack badges and chooses a stacked point by derived label', () => {
    const stacked = {
      ...createEmptyDocument(),
      points: [
        { id: 'p1', x: 1, y: 2, z: 0 },
        { id: 'p2', x: 1, y: 2, z: 0 },
      ],
      dependencies: [],
    };
    const { container } = render(<PaperCanvas scene={buildPaperScene(stacked)} />);
    useDocumentStore.setState({ document: stacked });

    const badges = container.querySelectorAll(
      '[data-layer="stack-badges"] [data-testid="stack-badge"]',
    );
    expect(badges).toHaveLength(2);
    expect(badges[0]).toHaveAttribute('data-stack-count', '2');

    fireEvent.click(badges[0] as Element);
    const selector = screen.getByTestId('stack-selector');
    expect(selector).toHaveTextContent('Elegir punto');
    const buttons = Array.from(selector.querySelectorAll('button'));
    expect(buttons.map((button) => button.textContent)).toEqual(['a', 'b']);

    fireEvent.click(buttons[1] as Element);
    expect(useDocumentStore.getState().selectedIds).toEqual(['p2']);
    expect(screen.queryByTestId('stack-selector')).toBeNull();
  });

  it('updates selection halos live during a drag preview', () => {
    const { container } = render(<PaperCanvas scene={SCENE} />);
    const canvas = screen.getByTestId('paper-canvas');
    act(() => {
      useDocumentStore.getState().setSelection(['point-a']);
    });

    pointerDown(canvas, paperScreen(2, 3));
    pointerMove(canvas, paperScreen(5.1, 4.1));

    const halos = container.querySelectorAll(
      '[data-layer="selection"] [data-testid="selection-halo"]',
    );
    expect(halos).toHaveLength(2);
    const horizontal = paperScreen(5, 4);
    expect(Number((halos[0] as Element).getAttribute('cx'))).toBeCloseTo(horizontal.x);
    expect(Number((halos[0] as Element).getAttribute('cy'))).toBeCloseTo(horizontal.y);

    pointerUp(canvas, paperScreen(5.1, 4.1));
  });

  it('deletes the selection with Delete or Backspace and supports undo/redo shortcuts', () => {
    render(<PaperCanvas scene={SCENE} />);
    const canvas = screen.getByTestId('paper-canvas');

    clickCanvas(canvas, paperScreen(2, 3));
    expect(useDocumentStore.getState().selectedIds).toEqual(['point-a']);

    fireEvent.keyDown(window, { key: 'Delete' });
    expect(useDocumentStore.getState().document.points.map((point) => point.id)).not.toContain(
      'point-a',
    );
    expect(useDocumentStore.getState().selectedIds).toEqual([]);
    expect(useDocumentStore.getState().history.past).toHaveLength(1);

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(useDocumentStore.getState().document.points.map((point) => point.id)).toContain(
      'point-a',
    );
    expect(useDocumentStore.getState().history.future).toHaveLength(1);

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: true });
    expect(useDocumentStore.getState().document.points.map((point) => point.id)).not.toContain(
      'point-a',
    );

    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(useDocumentStore.getState().document.points.map((point) => point.id)).toContain(
      'point-a',
    );
    fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
    expect(useDocumentStore.getState().document.points.map((point) => point.id)).not.toContain(
      'point-a',
    );

    fireEvent.keyDown(window, { key: 'z', metaKey: true });
    expect(useDocumentStore.getState().document.points.map((point) => point.id)).toContain(
      'point-a',
    );

    clickCanvas(canvas, paperScreen(-2, -2));
    expect(useDocumentStore.getState().selectedIds).toEqual(['point-b']);
    fireEvent.keyDown(window, { key: 'Backspace' });
    expect(useDocumentStore.getState().document.points.map((point) => point.id)).not.toContain(
      'point-b',
    );
  });

  it('ignores global edit shortcuts when focus is on an interactive target', () => {
    render(
      <div>
        <button type="button" data-testid="outside-button">
          outside
        </button>
        <PaperCanvas scene={SCENE} />
      </div>,
    );

    act(() => {
      useDocumentStore.getState().setSelection(['point-a']);
    });
    const button = screen.getByTestId('outside-button');
    button.focus();

    fireEvent.keyDown(button, { key: 'Delete' });
    expect(useDocumentStore.getState().document.points.map((point) => point.id)).toContain(
      'point-a',
    );

    act(() => {
      useDocumentStore.getState().deleteSelected();
    });
    expect(useDocumentStore.getState().history.past).toHaveLength(1);
    fireEvent.keyDown(button, { key: 'z', ctrlKey: true });
    expect(useDocumentStore.getState().document.points.map((point) => point.id)).not.toContain(
      'point-a',
    );
  });
});
