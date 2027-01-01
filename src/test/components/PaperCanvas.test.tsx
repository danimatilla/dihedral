// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyDocument, type Document } from '../../domain/document';
import { EDITOR_TOOLS, useDocumentStore } from '../../features/editor/documentStore';
import { EXAMPLE_DOCUMENT } from '../../features/editor/exampleDocument';
import { useEditorStore } from '../../features/editor/editorStore';
import { DRAG_THRESHOLD_PX } from '../../features/editor/hitTesting';
import { PaperCanvas } from '../../components/PaperCanvas';
import {
  buildPaperScene,
  clipLineProjectionToRect,
  getSceneBounds,
} from '../../features/editor/paperScene';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  WHEEL_ZOOM_SENSITIVITY,
  fitBounds,
  panBy,
  screenToWorld,
  worldToScreen,
  zoomAt,
  type ViewportTransform,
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
      'strokes',
      'projections',
      'traces',
      'labels',
      'selection',
      'marquee',
      'stack-badges',
    ]);

    const markers = container.querySelectorAll('g[data-layer="projections"] > *');
    const labels = container.querySelectorAll('g[data-layer="labels"] > *');
    expect(markers).toHaveLength(14);
    expect(labels).toHaveLength(14);
    expect(container.querySelectorAll('g[data-layer="labels"] > text[data-label]')).toHaveLength(
      14,
    );
    expect(container.querySelector('g[data-layer="strokes"]')?.childElementCount).toBe(0);
    expect(container.querySelector('g[data-layer="traces"]')?.childElementCount).toBe(0);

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
    expect(container.querySelectorAll('g[data-layer]')).toHaveLength(12);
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

  describe('declarative strokes rendering', () => {
    const LAYER_ORDER = [
      'paper',
      'grid',
      'reference',
      'ground-line',
      'snap-guides',
      'strokes',
      'projections',
      'traces',
      'labels',
      'selection',
      'marquee',
      'stack-badges',
    ];
    const PRIME = '′';

    function renderDocument(doc: Document) {
      useDocumentStore.setState({ document: doc, selectedIds: [] });
      useEditorStore.setState({
        hasInitialFit: true,
        viewport: { zoom: 1, panX: 0, panY: 0 },
      });
      return render(<PaperCanvas scene={buildPaperScene(doc)} />);
    }

    function expectCoord(element: Element | null | undefined, name: string, value: number): void {
      expect(element).not.toBeNull();
      expect(Number(element!.getAttribute(name))).toBeCloseTo(value, 8);
    }

    function getVisiblePaperRect(viewport: ViewportTransform) {
      const topLeft = screenToWorld({ x: 0, y: 0 }, viewport);
      const bottomRight = screenToWorld({ x: SIZE.width, y: SIZE.height }, viewport);
      return { minX: topLeft.x, maxX: bottomRight.x, minY: topLeft.y, maxY: bottomRight.y };
    }

    function expectNoReservedPointAttributes(root: Element): void {
      for (const element of Array.from(root.querySelectorAll('*'))) {
        expect(element.hasAttribute('data-projection')).toBe(false);
        expect(element.hasAttribute('data-point-id')).toBe(false);
        expect(element.hasAttribute('data-label')).toBe(false);
      }
    }

    it('always mounts the 12 ordered layers even when empty', () => {
      const { container } = renderDocument(createEmptyDocument());

      const layers = Array.from(container.querySelectorAll('g[data-layer]')).map((group) =>
        group.getAttribute('data-layer'),
      );
      expect(layers).toEqual(LAYER_ORDER);

      for (const layer of LAYER_ORDER) {
        expect(container.querySelector(`g[data-layer="${layer}"]`)).not.toBeNull();
      }
      for (const layer of ['strokes', 'projections', 'traces', 'labels', 'stack-badges']) {
        expect(container.querySelector(`g[data-layer="${layer}"]`)?.childElementCount).toBe(0);
      }
    });

    it('keeps point marker counts intact and adds no reserved attributes to stroke entities', () => {
      const doc: Document = {
        ...EXAMPLE_DOCUMENT,
        lines: [{ id: 'l-1', pointIds: ['point-a', 'point-b'] }],
        segments: [{ id: 's-1', pointIds: ['point-c', 'point-d'] }],
      };
      const { container } = renderDocument(doc);

      expect(container.querySelectorAll('g[data-layer="projections"] > *')).toHaveLength(14);
      expect(container.querySelectorAll('g[data-layer="labels"] > text[data-label]')).toHaveLength(
        14,
      );
      expect(container.querySelectorAll('circle[data-projection="horizontal"]')).toHaveLength(7);
      expect(container.querySelectorAll('polygon[data-projection="vertical"]')).toHaveLength(7);

      expectNoReservedPointAttributes(
        container.querySelector('g[data-layer="strokes"]') as Element,
      );
      expectNoReservedPointAttributes(container.querySelector('g[data-layer="traces"]') as Element);
      for (const element of Array.from(
        container.querySelectorAll(
          '[data-testid="line-label"], [data-testid="trace-label"], [data-testid="stroke-selection-halo"]',
        ),
      )) {
        expect(element.hasAttribute('data-projection')).toBe(false);
        expect(element.hasAttribute('data-point-id')).toBe(false);
        expect(element.hasAttribute('data-label')).toBe(false);
      }
    });

    it('clips line-stroke to visiblePaperRect and recomputes on zoom and pan', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [
          { id: 'pa', x: 1, y: 2, z: 1 },
          { id: 'pb', x: 3, y: 4, z: 5 },
        ],
        lines: [{ id: 'l-clip', pointIds: ['pa', 'pb'] }],
      };
      const scene = buildPaperScene(doc);
      const hGeometry = scene.lines.find(
        (item) => item.lineId === 'l-clip' && item.kind === 'horizontal',
      )!.geometry;

      const { container } = renderDocument(doc);
      expect(useEditorStore.getState().canvasSize).toEqual(SIZE);
      const selector =
        'g[data-layer="strokes"] line[data-testid="line-stroke"][data-kind="horizontal"]';

      const initialStroke = container.querySelector(selector);
      expectCoord(initialStroke, 'x1', 0);
      expectCoord(initialStroke, 'y1', 40);
      expectCoord(initialStroke, 'x2', 560);
      expectCoord(initialStroke, 'y2', 600);

      const assertMatchesViewport = () => {
        const viewport = useEditorStore.getState().viewport;
        const clip = clipLineProjectionToRect(hGeometry, getVisiblePaperRect(viewport));
        expect(clip).not.toBeNull();
        if (!clip || !('start' in clip)) {
          return;
        }
        const start = worldToScreen(clip.start, viewport);
        const end = worldToScreen(clip.end, viewport);
        const stroke = container.querySelector(selector);
        expectCoord(stroke, 'x1', start.x);
        expectCoord(stroke, 'y1', start.y);
        expectCoord(stroke, 'x2', end.x);
        expectCoord(stroke, 'y2', end.y);
      };

      assertMatchesViewport();
      const canvas = screen.getByTestId('paper-canvas');
      fireEvent.wheel(canvas, { deltaY: -100, clientX: 200, clientY: 100 });

      const zoomedViewport = useEditorStore.getState().viewport;
      expect(zoomedViewport.zoom).not.toBe(1);
      assertMatchesViewport();

      canvas.setPointerCapture = vi.fn();
      canvas.hasPointerCapture = vi.fn().mockReturnValue(true);
      canvas.releasePointerCapture = vi.fn();
      fireEvent.pointerDown(canvas, { button: 1, pointerId: 7, clientX: 100, clientY: 100 });
      fireEvent.pointerMove(canvas, { button: 1, pointerId: 7, clientX: 170, clientY: 145 });
      fireEvent.pointerUp(canvas, { button: 1, pointerId: 7, clientX: 170, clientY: 145 });

      expect(useEditorStore.getState().viewport).not.toEqual(zoomedViewport);
      assertMatchesViewport();
    });

    it('renders line-point-projection circle for a point-collapsed line projection', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [
          { id: 'pa', x: 3, y: 4, z: 1 },
          { id: 'pb', x: 3, y: 4, z: 5 },
        ],
        lines: [{ id: 'l-vert', pointIds: ['pa', 'pb'] }],
      };
      const { container } = renderDocument(doc);

      const circles = container.querySelectorAll('circle[data-testid="line-point-projection"]');
      expect(circles).toHaveLength(1);
      const circle = circles[0];
      expect(circle).toHaveAttribute('data-line-id', 'l-vert');
      expect(circle).toHaveAttribute('data-kind', 'horizontal');
      expect(circle).toHaveAttribute('data-line-projection', 'point');
      expect(circle).toHaveAttribute('r', '4');
      expect(circle).toHaveAttribute('fill', 'var(--color-projection-horizontal)');
      expect(circle).not.toHaveAttribute('data-selected');
      expectCoord(circle, 'cx', 120);
      expectCoord(circle, 'cy', 160);

      expect(
        container.querySelector(
          'g[data-layer="strokes"] line[data-line-projection="line"][data-line-id="l-vert"][data-kind="vertical"]',
        ),
      ).not.toBeNull();
    });

    it('renders segment-stroke with exact screen endpoints and no segment labels', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [
          { id: 'pa', x: 2, y: 3, z: 4 },
          { id: 'pb', x: 6, y: 7, z: -2 },
        ],
        segments: [{ id: 's-1', pointIds: ['pa', 'pb'] }],
      };
      const { container } = renderDocument(doc);

      const strokes = container.querySelectorAll(
        'g[data-layer="strokes"] line[data-testid="segment-stroke"]',
      );
      expect(strokes).toHaveLength(2);

      const [h, v] = Array.from(strokes);
      expect(h).toHaveAttribute('data-segment-id', 's-1');
      expect(h).toHaveAttribute('data-kind', 'horizontal');
      expect(h).toHaveAttribute('stroke', 'var(--color-projection-horizontal)');
      expect(h).toHaveAttribute('stroke-width', '2');
      expect(h).toHaveAttribute('stroke-linecap', 'round');
      expectCoord(h, 'x1', 80);
      expectCoord(h, 'y1', 120);
      expectCoord(h, 'x2', 240);
      expectCoord(h, 'y2', 280);

      expect(v).toHaveAttribute('data-kind', 'vertical');
      expect(v).toHaveAttribute('stroke', 'var(--color-projection-vertical)');
      expectCoord(v, 'x1', 80);
      expectCoord(v, 'y1', -160);
      expectCoord(v, 'x2', 240);
      expectCoord(v, 'y2', 80);

      expect(container.querySelectorAll('g[data-layer="labels"] [data-segment-id]')).toHaveLength(
        0,
      );
      expect(container.querySelectorAll('text[data-testid="line-label"]')).toHaveLength(0);
      expect(container.querySelectorAll('text[data-testid="trace-label"]')).toHaveLength(0);
      for (const stroke of Array.from(strokes)) {
        expect(stroke.hasAttribute('data-label')).toBe(false);
      }
    });

    it('renders profile line with solid vertical before dashed horizontal and its plane labels', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [
          { id: 'pa', x: 2, y: 1, z: 3 },
          { id: 'pb', x: 2, y: 4, z: 6 },
        ],
        lines: [{ id: 'l-profile', pointIds: ['pa', 'pb'] }],
      };
      const { container } = renderDocument(doc);

      const strokes = Array.from(
        container.querySelectorAll('line[data-testid="line-stroke"][data-line-id="l-profile"]'),
      );
      expect(strokes).toHaveLength(2);

      const [vertical, horizontal] = strokes;
      expect(vertical).toHaveAttribute('data-kind', 'vertical');
      expect(vertical).toHaveAttribute('data-profile', 'true');
      expect(vertical).toHaveAttribute('data-line-projection', 'line');
      expect(vertical).toHaveAttribute('stroke', 'var(--color-projection-vertical)');
      expect(vertical).toHaveAttribute('stroke-width', '1.5');
      expect(vertical).not.toHaveAttribute('stroke-dasharray');
      expect(vertical).not.toHaveAttribute('data-label');

      expect(horizontal).toHaveAttribute('data-kind', 'horizontal');
      expect(horizontal).toHaveAttribute('data-profile', 'true');
      expect(horizontal).toHaveAttribute('stroke-dasharray', '6 4');
      expect(horizontal).toHaveAttribute('stroke', 'var(--color-projection-horizontal)');
      expect(horizontal).not.toHaveAttribute('data-label');

      const labels = Array.from(
        container.querySelectorAll('g[data-layer="labels"] text[data-testid="line-label"]'),
      );
      expect(labels.map((label) => label.textContent)).toEqual([`r${PRIME}`, 'r']);
      expect(labels[0]).toHaveAttribute('data-kind', 'vertical');
      expect(labels[0]).toHaveAttribute('data-line-label', `r${PRIME}`);
      expect(labels[0]).toHaveAttribute('fill', 'var(--color-projection-vertical)');
      expect(labels[1]).toHaveAttribute('data-kind', 'horizontal');
      expect(labels[1]).toHaveAttribute('data-line-label', 'r');
      expect(labels[1]).toHaveAttribute('fill', 'var(--color-projection-horizontal)');
      for (const label of labels) {
        expect(label).not.toHaveAttribute('data-label');
      }
    });

    it('renders non-profile line labels r and r′ on their own planes and profile-free strokes', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [
          { id: 'pa', x: 1, y: 2, z: 1 },
          { id: 'pb', x: 3, y: 4, z: 5 },
        ],
        lines: [{ id: 'l-oblique', pointIds: ['pa', 'pb'] }],
      };
      const scene = buildPaperScene(doc);
      const viewport = { zoom: 1, panX: 0, panY: 0 };
      const rect = getVisiblePaperRect(viewport);

      const { container } = renderDocument(doc);

      const strokes = Array.from(container.querySelectorAll('line[data-testid="line-stroke"]'));
      expect(strokes).toHaveLength(2);
      for (const stroke of strokes) {
        expect(stroke).not.toHaveAttribute('data-profile');
        expect(stroke).not.toHaveAttribute('stroke-dasharray');
      }

      const hScene = scene.lines.find((item) => item.kind === 'horizontal')!;
      const vScene = scene.lines.find((item) => item.kind === 'vertical')!;
      const hClip = clipLineProjectionToRect(hScene.geometry, rect);
      const vClip = clipLineProjectionToRect(vScene.geometry, rect);
      if (!hClip || !('start' in hClip) || !vClip || !('start' in vClip)) {
        throw new Error('Expected infinite line clips');
      }

      const hLabel = container.querySelector(
        'g[data-layer="labels"] text[data-testid="line-label"][data-kind="horizontal"]',
      );
      const vLabel = container.querySelector(
        'g[data-layer="labels"] text[data-testid="line-label"][data-kind="vertical"]',
      );

      expect(hLabel?.textContent).toBe('r');
      expect(hLabel).toHaveAttribute('data-line-label', 'r');
      expect(hLabel).toHaveAttribute('fill', 'var(--color-projection-horizontal)');
      expect(hLabel).not.toHaveAttribute('data-label');
      expectCoord(
        hLabel ?? null,
        'x',
        worldToScreen(hClip.start, viewport).x +
          (worldToScreen(hClip.end, viewport).x - worldToScreen(hClip.start, viewport).x) * 0.35 -
          6,
      );

      expect(vLabel?.textContent).toBe(`r${PRIME}`);
      expect(vLabel).toHaveAttribute('data-line-label', `r${PRIME}`);
      expect(vLabel).toHaveAttribute('fill', 'var(--color-projection-vertical)');
      expect(vLabel).not.toHaveAttribute('data-label');
      expectCoord(
        vLabel ?? null,
        'x',
        worldToScreen(vClip.start, viewport).x +
          (worldToScreen(vClip.end, viewport).x - worldToScreen(vClip.start, viewport).x) * 0.65 -
          6,
      );
    });

    it('renders trace-marker and trace-label only for point traces', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [
          { id: 'p1', x: 1, y: 2, z: 1 },
          { id: 'p2', x: 3, y: 4, z: 5 },
          { id: 'p3', x: 0, y: 1, z: 2 },
          { id: 'p4', x: 4, y: 3, z: 2 },
          { id: 'p5', x: 1, y: 2, z: 0 },
          { id: 'p6', x: 3, y: 4, z: 0 },
        ],
        lines: [
          { id: 'l-oblique', pointIds: ['p1', 'p2'] },
          { id: 'l-ph-parallel', pointIds: ['p3', 'p4'] },
          { id: 'l-on-ph', pointIds: ['p5', 'p6'] },
        ],
      };
      const { container } = renderDocument(doc);

      const markers = container.querySelectorAll(
        'g[data-layer="traces"] [data-testid="trace-marker"]',
      );
      expect(markers).toHaveLength(4);
      expectNoReservedPointAttributes(container.querySelector('g[data-layer="traces"]') as Element);

      const hCircle = container.querySelector(
        'g[data-layer="traces"] circle[data-trace="horizontal"][data-line-id="l-oblique"]',
      );
      expect(hCircle).not.toBeNull();
      expect(hCircle).toHaveAttribute('r', '3.5');
      expect(hCircle).toHaveAttribute('fill', 'none');
      expect(hCircle).toHaveAttribute('stroke', 'var(--color-projection-horizontal)');
      expectCoord(hCircle, 'cx', 20);
      expectCoord(hCircle, 'cy', 60);

      const vRect = container.querySelector(
        'g[data-layer="traces"] rect[data-trace="vertical"][data-line-id="l-oblique"]',
      );
      expect(vRect).not.toBeNull();
      expect(vRect).toHaveAttribute('width', '6');
      expect(vRect).toHaveAttribute('height', '6');
      expect(vRect).toHaveAttribute('fill', 'none');
      expect(vRect).toHaveAttribute('stroke', 'var(--color-projection-vertical)');
      expectCoord(vRect, 'x', -43);
      expectCoord(vRect, 'y', 117);

      expect(
        container.querySelectorAll('g[data-layer="traces"] [data-line-id="l-ph-parallel"]'),
      ).toHaveLength(1);
      expect(
        container.querySelectorAll('g[data-layer="traces"] [data-line-id="l-on-ph"]'),
      ).toHaveLength(1);
      expect(
        container.querySelector(
          'g[data-layer="traces"] [data-line-id="l-on-ph"][data-trace="horizontal"]',
        ),
      ).toBeNull();

      const labels = container.querySelectorAll(
        'g[data-layer="labels"] text[data-testid="trace-label"]',
      );
      expect(labels).toHaveLength(4);

      const hr = container.querySelector(
        'text[data-testid="trace-label"][data-trace="horizontal"][data-line-id="l-oblique"]',
      );
      const vr = container.querySelector(
        'text[data-testid="trace-label"][data-trace="vertical"][data-line-id="l-oblique"]',
      );
      expect(hr?.textContent).toBe('Hr');
      expect(hr).toHaveAttribute('data-trace-label', 'Hr');
      expect(hr).toHaveAttribute('fill', 'var(--color-projection-horizontal)');
      expect(hr).not.toHaveAttribute('data-label');
      expectCoord(hr ?? null, 'x', 28);
      expectCoord(hr ?? null, 'y', 52);

      expect(vr?.textContent).toBe('Vr');
      expect(vr).toHaveAttribute('data-trace-label', 'Vr');
      expect(vr).toHaveAttribute('fill', 'var(--color-projection-vertical)');
      expect(vr).not.toHaveAttribute('data-label');
      expectCoord(vr ?? null, 'x', -32);
      expectCoord(vr ?? null, 'y', 112);

      expect(
        container.querySelector(
          'text[data-testid="trace-label"][data-trace="horizontal"][data-line-id="l-ph-parallel"]',
        ),
      ).toBeNull();
      expect(
        container.querySelector(
          'text[data-testid="trace-label"][data-trace="horizontal"][data-line-id="l-on-ph"]',
        ),
      ).toBeNull();
    });

    it('renders stroke-selection-halo for selected lines and segments before point halos', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [
          { id: 'pa', x: 1, y: 2, z: 1 },
          { id: 'pb', x: 3, y: 4, z: 5 },
          { id: 'pc', x: 2, y: 3, z: 4 },
          { id: 'pd', x: 6, y: 7, z: -2 },
          { id: 'pe', x: 5, y: 6, z: 1 },
          { id: 'pf', x: 5, y: 6, z: 4 },
        ],
        lines: [
          { id: 'l-1', pointIds: ['pa', 'pb'] },
          { id: 'l-vert', pointIds: ['pe', 'pf'] },
        ],
        segments: [{ id: 's-1', pointIds: ['pc', 'pd'] }],
      };
      const { container } = renderDocument(doc);

      act(() => {
        useDocumentStore.getState().setSelection(['l-1', 's-1', 'l-vert', 'pa']);
      });

      const lineHalos = container.querySelectorAll(
        'g[data-layer="selection"] [data-testid="stroke-selection-halo"][data-line-id="l-1"]',
      );
      expect(lineHalos).toHaveLength(2);
      for (const halo of Array.from(lineHalos)) {
        expect(halo).toHaveAttribute('stroke', 'var(--color-selection)');
        expect(halo).toHaveAttribute('stroke-width', '6');
        expect(halo).toHaveAttribute('stroke-opacity', '0.35');
        expect(halo).toHaveAttribute('stroke-linecap', 'round');
      }

      const segmentHalos = container.querySelectorAll(
        'g[data-layer="selection"] [data-testid="stroke-selection-halo"][data-segment-id="s-1"]',
      );
      expect(segmentHalos).toHaveLength(2);

      const collapsedHalo = container.querySelector(
        'circle[data-testid="stroke-selection-halo"][data-line-id="l-vert"][data-kind="horizontal"]',
      );
      expect(collapsedHalo).not.toBeNull();
      expect(collapsedHalo).toHaveAttribute('r', '8');
      expect(collapsedHalo).toHaveAttribute('fill', 'none');
      expect(collapsedHalo).toHaveAttribute('stroke', 'var(--color-selection)');
      expectCoord(collapsedHalo, 'cx', 200);
      expectCoord(collapsedHalo, 'cy', 240);

      const selectionChildren = Array.from(
        container.querySelector('g[data-layer="selection"]')?.children ?? [],
      );
      let lastStrokeHaloIndex = -1;
      let firstPointHaloIndex = -1;
      selectionChildren.forEach((child, index) => {
        const testId = child.getAttribute('data-testid');
        if (testId === 'stroke-selection-halo') {
          lastStrokeHaloIndex = index;
        }
        if (testId === 'selection-halo' && firstPointHaloIndex === -1) {
          firstPointHaloIndex = index;
        }
      });
      expect(lastStrokeHaloIndex).toBeGreaterThanOrEqual(0);
      expect(firstPointHaloIndex).toBeGreaterThan(lastStrokeHaloIndex);
      expectNoReservedPointAttributesOnStrokeHalos(container);
    });

    it('shows stack badges only when activeTool is select or point', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [
          { id: 'p1', x: 1, y: 2, z: 0 },
          { id: 'p2', x: 1, y: 2, z: 0 },
        ],
      };
      const { container } = renderDocument(doc);
      const badgesSelector = 'g[data-layer="stack-badges"] [data-testid="stack-badge"]';

      expect(container.querySelector('g[data-layer="stack-badges"]')).not.toBeNull();
      expect(container.querySelectorAll(badgesSelector)).toHaveLength(2);

      act(() => {
        useDocumentStore.getState().setTool(EDITOR_TOOLS.POINT);
      });
      expect(container.querySelectorAll(badgesSelector)).toHaveLength(2);

      act(() => {
        useDocumentStore.getState().setTool(EDITOR_TOOLS.LINE);
      });
      expect(container.querySelector('g[data-layer="stack-badges"]')).not.toBeNull();
      expect(container.querySelector('g[data-layer="stack-badges"]')?.childElementCount).toBe(0);
      expect(container.querySelectorAll(badgesSelector)).toHaveLength(0);

      act(() => {
        useDocumentStore.getState().setTool(EDITOR_TOOLS.SEGMENT);
      });
      expect(container.querySelector('g[data-layer="stack-badges"]')?.childElementCount).toBe(0);

      act(() => {
        useDocumentStore.getState().setTool(EDITOR_TOOLS.SELECT);
      });
      expect(container.querySelectorAll(badgesSelector)).toHaveLength(2);
    });

    it('uses only CSS tokens for SVG stroke and fill attributes with no hex colors', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [
          { id: 'pa', x: 1, y: 2, z: 1 },
          { id: 'pb', x: 3, y: 4, z: 5 },
          { id: 'pc', x: 2, y: 1, z: 3 },
          { id: 'pd', x: 2, y: 4, z: 6 },
          { id: 'pe', x: 5, y: 6, z: 1 },
          { id: 'pf', x: 5, y: 6, z: 4 },
        ],
        lines: [
          { id: 'l-1', pointIds: ['pa', 'pb'] },
          { id: 'l-2', pointIds: ['pc', 'pd'] },
          { id: 'l-3', pointIds: ['pe', 'pf'] },
        ],
        segments: [{ id: 's-1', pointIds: ['pa', 'pc'] }],
      };
      const { container } = renderDocument(doc);
      act(() => {
        useDocumentStore.getState().setSelection(['l-1', 'l-3', 's-1', 'pa']);
      });

      for (const element of Array.from(container.querySelectorAll('svg, svg *'))) {
        for (const attr of ['stroke', 'fill']) {
          const value = element.getAttribute(attr);
          if (value === null) {
            continue;
          }
          expect(value.startsWith('#')).toBe(false);
          expect(value === 'none' || /^var\(--color-[a-z0-9-]+\)$/.test(value)).toBe(true);
        }
      }
    });

    function expectNoReservedPointAttributesOnStrokeHalos(container: HTMLElement): void {
      for (const halo of Array.from(
        container.querySelectorAll('[data-testid="stroke-selection-halo"]'),
      )) {
        expect(halo.hasAttribute('data-point-id')).toBe(false);
        expect(halo.hasAttribute('data-projection')).toBe(false);
        expect(halo.hasAttribute('data-label')).toBe(false);
      }
    }
  });

  describe('interaction (step 7)', () => {
    function renderDoc(doc: Document) {
      useDocumentStore.setState({
        document: doc,
        selectedIds: [],
        activeTool: EDITOR_TOOLS.SELECT,
        anchorPointId: null,
        pendingDelete: null,
        dragPreview: null,
      });
      useEditorStore.setState({
        hasInitialFit: true,
        viewport: { zoom: 1, panX: 0, panY: 0 },
      });
      return render(<PaperCanvas scene={buildPaperScene(doc)} />);
    }

    it('prioritizes a point hit over a stroke hit in SELECT', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [
          { id: 'p1', x: 2, y: 3, z: 2 },
          { id: 'p2', x: 6, y: 3, z: 2 },
        ],
        lines: [{ id: 'l1', pointIds: ['p1', 'p2'] }],
      };
      renderDoc(doc);
      const canvas = screen.getByTestId('paper-canvas');
      clickCanvas(canvas, paperScreen(2, 3));
      expect(useDocumentStore.getState().selectedIds).toEqual(['p1']);
      expect(screen.queryByTestId('marquee')).toBeNull();
    });

    it('selects a line stroke on click without marquee or drag, even if moved > 5px before release', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [
          { id: 'p1', x: 0, y: 2, z: 1 },
          { id: 'p2', x: 4, y: 2, z: 1 },
        ],
        lines: [{ id: 'l1', pointIds: ['p1', 'p2'] }],
      };
      renderDoc(doc);
      const canvas = screen.getByTestId('paper-canvas');
      const pos = paperScreen(2, 2);
      pointerDown(canvas, pos);
      pointerMove(canvas, { x: pos.x + 8, y: pos.y }); // > 5px
      expect(useDocumentStore.getState().dragPreview).toBeNull();
      expect(screen.queryByTestId('marquee')).toBeNull();
      pointerUp(canvas, { x: pos.x + 8, y: pos.y });
      expect(useDocumentStore.getState().selectedIds).toEqual(['l1']);
      expect(useDocumentStore.getState().dragPreview).toBeNull();
    });

    it('selects a segment stroke on click', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [
          { id: 'p1', x: 0, y: 2, z: 0 },
          { id: 'p2', x: 4, y: 2, z: 0 },
        ],
        segments: [{ id: 's1', pointIds: ['p1', 'p2'] }],
      };
      renderDoc(doc);
      const canvas = screen.getByTestId('paper-canvas');
      clickCanvas(canvas, paperScreen(2, 2));
      expect(useDocumentStore.getState().selectedIds).toEqual(['s1']);
    });

    it('toggles stroke selection with Shift/Ctrl/Meta and keeps document order for mixed selection', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [
          { id: 'p1', x: 0, y: 2, z: 1 },
          { id: 'p2', x: 4, y: 2, z: 1 },
          { id: 'p3', x: 6, y: 5, z: 0 },
        ],
        lines: [{ id: 'l1', pointIds: ['p1', 'p2'] }],
      };
      renderDoc(doc);
      const canvas = screen.getByTestId('paper-canvas');

      clickCanvas(canvas, paperScreen(6, 5));
      expect(useDocumentStore.getState().selectedIds).toEqual(['p3']);

      clickCanvas(canvas, paperScreen(2, 2), { shiftKey: true });
      expect(useDocumentStore.getState().selectedIds).toEqual(['p3', 'l1']);

      clickCanvas(canvas, paperScreen(2, 2), { ctrlKey: true });
      expect(useDocumentStore.getState().selectedIds).toEqual(['p3']);

      clickCanvas(canvas, paperScreen(2, 2), { metaKey: true });
      expect(useDocumentStore.getState().selectedIds).toEqual(['p3', 'l1']);
    });

    it('clears selection on empty paper click in SELECT', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [{ id: 'p1', x: 2, y: 2, z: 0 }],
      };
      renderDoc(doc);
      const canvas = screen.getByTestId('paper-canvas');
      useDocumentStore.getState().setSelection(['p1']);
      clickCanvas(canvas, paperScreen(8, 8));
      expect(useDocumentStore.getState().selectedIds).toEqual([]);
    });

    it('dragging from a stroke does not start marquee; dragging from empty paper does and selects only points', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [
          { id: 'p1', x: 0, y: 2, z: 0 },
          { id: 'p2', x: 4, y: 2, z: 0 },
          { id: 'p3', x: 2, y: 5, z: 0 },
        ],
        lines: [{ id: 'l1', pointIds: ['p1', 'p2'] }],
      };
      renderDoc(doc);
      const canvas = screen.getByTestId('paper-canvas');

      const onStroke = paperScreen(2, 2);
      pointerDown(canvas, onStroke);
      pointerMove(canvas, { x: onStroke.x + 20, y: onStroke.y + 20 });
      expect(screen.queryByTestId('marquee')).toBeNull();
      pointerUp(canvas, { x: onStroke.x + 20, y: onStroke.y + 20 });
      expect(useDocumentStore.getState().selectedIds).toEqual(['l1']);

      useDocumentStore.getState().setSelection([]);
      const start = paperScreen(1.5, 1.5);
      const end = paperScreen(4.5, 5.5);
      pointerDown(canvas, start);
      pointerMove(canvas, end);
      expect(screen.getByTestId('marquee')).toBeInTheDocument();
      pointerUp(canvas, end);
      const selected = useDocumentStore.getState().selectedIds;
      expect(selected).toContain('p2');
      expect(selected).toContain('p3');
      expect(selected).not.toContain('l1');
      expect(selected).not.toContain('p1');
    });

    it('in POINT tool a click on a line-stroke creates a new point and does not select the line', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [
          { id: 'p1', x: 0, y: 2, z: 0 },
          { id: 'p2', x: 4, y: 2, z: 0 },
        ],
        lines: [{ id: 'l1', pointIds: ['p1', 'p2'] }],
      };
      renderDoc(doc);
      useDocumentStore.getState().setTool(EDITOR_TOOLS.POINT);
      const canvas = screen.getByTestId('paper-canvas');
      const before = useDocumentStore.getState().document.points.length;
      clickCanvas(canvas, paperScreen(2, 2));
      const state = useDocumentStore.getState();
      expect(state.document.points).toHaveLength(before + 1);
      expect(state.selectedIds).not.toContain('l1');
      expect(state.selectedIds).toHaveLength(1);
      expect(state.document.lines).toHaveLength(1);
    });

    it('shows creation preview with two strokes on hover over a different point and clears on leave/tool change', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [
          { id: 'p1', x: 1, y: 2, z: 3 },
          { id: 'p2', x: 4, y: 5, z: 1 },
        ],
      };
      const { container } = renderDoc(doc);
      useDocumentStore.getState().setTool(EDITOR_TOOLS.LINE);
      const canvas = screen.getByTestId('paper-canvas');

      clickCanvas(canvas, paperScreen(1, 2));
      expect(useDocumentStore.getState().anchorPointId).toBe('p1');

      pointerMove(canvas, paperScreen(4, 5));
      const previewStrokes = container.querySelectorAll('[data-testid="creation-preview-stroke"]');
      expect(previewStrokes).toHaveLength(2);
      const kinds = Array.from(previewStrokes)
        .map((el) => el.getAttribute('data-kind'))
        .sort();
      expect(kinds).toEqual(['horizontal', 'vertical']);
      for (const stroke of Array.from(previewStrokes)) {
        expect(stroke).toHaveAttribute('stroke-dasharray', '4 4');
        expect(stroke).toHaveAttribute('stroke-width', '1.5');
        const strokeColor = stroke.getAttribute('stroke');
        expect(
          strokeColor === 'var(--color-projection-horizontal)' ||
            strokeColor === 'var(--color-projection-vertical)',
        ).toBe(true);
      }

      fireEvent.pointerLeave(canvas);
      expect(container.querySelectorAll('[data-testid="creation-preview-stroke"]')).toHaveLength(0);
      expect(useDocumentStore.getState().anchorPointId).toBe('p1');

      pointerMove(canvas, paperScreen(4, 5));
      expect(container.querySelectorAll('[data-testid="creation-preview-stroke"]')).toHaveLength(2);
      act(() => {
        useDocumentStore.getState().setTool(EDITOR_TOOLS.SELECT);
      });
      expect(container.querySelectorAll('[data-testid="creation-preview-stroke"]')).toHaveLength(0);
    });

    it('creates a line/segment on two clicks, keeps tool active, and selects the new entity', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [
          { id: 'p1', x: 1, y: 2, z: 3 },
          { id: 'p2', x: 4, y: 5, z: 1 },
        ],
      };
      renderDoc(doc);
      useDocumentStore.getState().setTool(EDITOR_TOOLS.LINE);
      const canvas = screen.getByTestId('paper-canvas');

      clickCanvas(canvas, paperScreen(1, 2));
      expect(useDocumentStore.getState().anchorPointId).toBe('p1');
      clickCanvas(canvas, paperScreen(4, 5));
      const afterLine = useDocumentStore.getState();
      expect(afterLine.document.lines).toHaveLength(1);
      expect(afterLine.document.lines[0]?.pointIds).toEqual(['p1', 'p2']);
      expect(afterLine.activeTool).toBe(EDITOR_TOOLS.LINE);
      expect(afterLine.anchorPointId).toBeNull();
      expect(afterLine.selectedIds).toEqual([afterLine.document.lines[0]?.id]);

      act(() => {
        useDocumentStore.getState().setTool(EDITOR_TOOLS.SEGMENT);
      });
      clickCanvas(canvas, paperScreen(1, -3));
      clickCanvas(canvas, paperScreen(4, -1));
      const afterSeg = useDocumentStore.getState();
      expect(afterSeg.document.segments).toHaveLength(1);
      expect(afterSeg.document.segments[0]?.pointIds).toEqual(['p1', 'p2']);
      expect(afterSeg.activeTool).toBe(EDITOR_TOOLS.SEGMENT);
      expect(afterSeg.selectedIds).toEqual([afterSeg.document.segments[0]?.id]);
    });

    it('clicking the same anchor point does not create anything and keeps anchor', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [{ id: 'p1', x: 1, y: 2, z: 0 }],
      };
      renderDoc(doc);
      useDocumentStore.getState().setTool(EDITOR_TOOLS.SEGMENT);
      const canvas = screen.getByTestId('paper-canvas');
      clickCanvas(canvas, paperScreen(1, 2));
      expect(useDocumentStore.getState().anchorPointId).toBe('p1');
      clickCanvas(canvas, paperScreen(1, 2));
      const state = useDocumentStore.getState();
      expect(state.document.segments).toHaveLength(0);
      expect(state.anchorPointId).toBe('p1');
      expect(state.history.past).toHaveLength(0);
    });

    it('clicking empty paper with a pending anchor does not change document/history/selection/anchor and does not open stack selector', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [{ id: 'p1', x: 1, y: 2, z: 0 }],
      };
      renderDoc(doc);
      useDocumentStore.getState().setTool(EDITOR_TOOLS.LINE);
      const canvas = screen.getByTestId('paper-canvas');
      clickCanvas(canvas, paperScreen(1, 2));
      const before = useDocumentStore.getState();
      const snapshot = {
        doc: before.document,
        historyLen: before.history.past.length,
        selected: before.selectedIds,
        anchor: before.anchorPointId,
      };
      clickCanvas(canvas, paperScreen(8, 8));
      const after = useDocumentStore.getState();
      expect(after.document).toBe(snapshot.doc);
      expect(after.history.past).toHaveLength(snapshot.historyLen);
      expect(after.selectedIds).toEqual(snapshot.selected);
      expect(after.anchorPointId).toBe(snapshot.anchor);
      expect(screen.queryByTestId('stack-selector')).toBeNull();
    });

    it('clicking a stacked pair in LINE tool uses hits[0] without opening stack selector', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [
          { id: 'p1', x: 2, y: 3, z: 0 },
          { id: 'p2', x: 2, y: 0, z: -3 },
          { id: 'p3', x: 6, y: 1, z: 0 },
        ],
      };
      renderDoc(doc);
      useDocumentStore.getState().setTool(EDITOR_TOOLS.LINE);
      const canvas = screen.getByTestId('paper-canvas');
      clickCanvas(canvas, paperScreen(2, 3));
      const state = useDocumentStore.getState();
      expect(state.anchorPointId === 'p1' || state.anchorPointId === 'p2').toBe(true);
      expect(screen.queryByTestId('stack-selector')).toBeNull();
    });

    it('stack-badges remain visible in SELECT/POINT and do not block creation clicks', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [
          { id: 'p1', x: 2, y: 3, z: 0 },
          { id: 'p2', x: 2, y: 3, z: 2 }, // same H projection as p1 -> stack badge
          { id: 'p3', x: 6, y: 1, z: 0 },
        ],
      };
      const { container } = renderDoc(doc);
      const canvas = screen.getByTestId('paper-canvas');

      expect(container.querySelectorAll('[data-testid="stack-badge"]').length).toBeGreaterThan(0);

      act(() => {
        useDocumentStore.getState().setTool(EDITOR_TOOLS.POINT);
      });
      expect(container.querySelectorAll('[data-testid="stack-badge"]').length).toBeGreaterThan(0);

      act(() => {
        useDocumentStore.getState().setTool(EDITOR_TOOLS.LINE);
      });
      expect(container.querySelectorAll('[data-testid="stack-badge"]').length).toBe(0);
      clickCanvas(canvas, paperScreen(2, 3));
      expect(screen.queryByTestId('stack-selector')).toBeNull();
      expect(useDocumentStore.getState().anchorPointId).not.toBeNull();
    });

    it('Escape chain: cancels drag, then closes stack selector, then clears anchor keeping tool, then returns to SELECT', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [
          { id: 'p1', x: 2, y: 2, z: 0 },
          { id: 'p2', x: 5, y: 2, z: 0 },
          { id: 'p3', x: 2, y: 2, z: 2 }, // same H projection as p1 -> stack badge
        ],
      };
      const { container } = renderDoc(doc);
      const canvas = screen.getByTestId('paper-canvas');

      // 1) drag cancel (drag p2, which is not stacked)
      pointerDown(canvas, paperScreen(5, 2));
      pointerMove(canvas, paperScreen(6, 2));
      expect(useDocumentStore.getState().dragPreview).not.toBeNull();
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(useDocumentStore.getState().dragPreview).toBeNull();
      expect(useDocumentStore.getState().document.points.find((p) => p.id === 'p2')?.x).toBe(5);
      expect(useDocumentStore.getState().activeTool).toBe(EDITOR_TOOLS.SELECT);

      // 2) close stack selector (open via badge click)
      const badge = container.querySelector('[data-testid="stack-badge"]') as HTMLElement;
      expect(badge).not.toBeNull();
      fireEvent.click(badge);
      expect(screen.getByTestId('stack-selector')).toBeInTheDocument();
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByTestId('stack-selector')).toBeNull();
      expect(useDocumentStore.getState().activeTool).toBe(EDITOR_TOOLS.SELECT);

      // 3) clear anchor keeping tool
      act(() => {
        useDocumentStore.getState().setTool(EDITOR_TOOLS.LINE);
      });
      clickCanvas(canvas, paperScreen(5, 2));
      expect(useDocumentStore.getState().anchorPointId).toBe('p2');
      expect(useDocumentStore.getState().activeTool).toBe(EDITOR_TOOLS.LINE);
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(useDocumentStore.getState().anchorPointId).toBeNull();
      expect(useDocumentStore.getState().activeTool).toBe(EDITOR_TOOLS.LINE);

      // 4) then return to SELECT
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(useDocumentStore.getState().activeTool).toBe(EDITOR_TOOLS.SELECT);
    });

    it('with pendingDelete set, Delete/Ctrl+Z/Escape on window do not delete, undo, or clear anchor from canvas', () => {
      const doc: Document = {
        ...createEmptyDocument(),
        points: [
          { id: 'p1', x: 1, y: 2, z: 0 },
          { id: 'p2', x: 4, y: 5, z: 0 },
        ],
        lines: [{ id: 'l1', pointIds: ['p1', 'p2'] }],
      };
      renderDoc(doc);
      const canvas = screen.getByTestId('paper-canvas');

      clickCanvas(canvas, paperScreen(1, 2));
      expect(useDocumentStore.getState().selectedIds).toEqual(['p1']);
      act(() => {
        useDocumentStore.getState().setTool(EDITOR_TOOLS.LINE);
      });
      clickCanvas(canvas, paperScreen(4, 5));
      expect(useDocumentStore.getState().anchorPointId).toBe('p2');

      act(() => {
        useDocumentStore.setState({
          pendingDelete: { entityIds: ['p1'], dependentIds: ['l1'] },
          selectedIds: ['p1'],
          activeTool: EDITOR_TOOLS.LINE,
          anchorPointId: 'p2',
        });
      });
      const before = useDocumentStore.getState();
      const beforeDoc = before.document;
      const beforeHistory = before.history;

      fireEvent.keyDown(window, { key: 'Delete' });
      fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
      fireEvent.keyDown(window, { key: 'Escape' });

      const after = useDocumentStore.getState();
      expect(after.document).toBe(beforeDoc);
      expect(after.history).toBe(beforeHistory);
      expect(after.pendingDelete).toEqual({ entityIds: ['p1'], dependentIds: ['l1'] });
      expect(after.anchorPointId).toBe('p2');
      expect(after.activeTool).toBe(EDITOR_TOOLS.LINE);
    });
  });
});
