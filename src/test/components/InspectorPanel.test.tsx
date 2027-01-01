// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createEmptyDocument, type Document } from '../../domain/document';
import { EDITOR_TOOLS, useDocumentStore } from '../../features/editor/documentStore';
import { EXAMPLE_DOCUMENT } from '../../features/editor/exampleDocument';
import { InspectorPanel } from '../../components/InspectorPanel';

beforeEach(() => {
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
});

function getPoint(id: string) {
  return useDocumentStore.getState().document.points.find((point) => point.id === id);
}

function select(ids: string[]): void {
  act(() => {
    useDocumentStore.getState().setSelection(ids);
  });
}

describe('InspectorPanel', () => {
  it('shows the empty state when nothing is selected', () => {
    render(<InspectorPanel />);

    expect(screen.getByText('Sin selección')).toBeInTheDocument();
    expect(
      screen.getByText('Selecciona un punto en el lienzo para editar sus coordenadas.'),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('inspector-x')).toBeNull();
    expect(screen.queryByTestId('delete-selection')).toBeNull();
  });

  it('displays coordinates for a single selection and commits changes on Enter', () => {
    render(<InspectorPanel />);
    select(['point-a']);

    expect(screen.getByTestId('inspector-x')).toHaveValue('2');
    expect(screen.getByTestId('inspector-y')).toHaveValue('3');
    expect(screen.getByTestId('inspector-z')).toHaveValue('2');

    const xInput = screen.getByTestId('inspector-x');
    fireEvent.change(xInput, { target: { value: '5.5' } });
    fireEvent.keyDown(xInput, { key: 'Enter' });

    expect(getPoint('point-a')).toEqual({ id: 'point-a', x: 5.5, y: 3, z: 2 });
    expect(useDocumentStore.getState().history.past).toHaveLength(1);
    expect(useDocumentStore.getState().selectedIds).toEqual(['point-a']);
    expect(xInput).toHaveValue('5.5');
  });

  it('commits coordinate changes on blur with a single history step', () => {
    render(<InspectorPanel />);
    select(['point-a']);

    const zInput = screen.getByTestId('inspector-z');
    fireEvent.change(zInput, { target: { value: '-4' } });
    fireEvent.blur(zInput);

    expect(getPoint('point-a')).toEqual({ id: 'point-a', x: 2, y: 3, z: -4 });
    expect(useDocumentStore.getState().history.past).toHaveLength(1);
  });

  it('does not add a history step when the value is unchanged', () => {
    render(<InspectorPanel />);
    select(['point-a']);

    const yInput = screen.getByTestId('inspector-y');
    fireEvent.change(yInput, { target: { value: '3' } });
    fireEvent.blur(yInput);

    expect(useDocumentStore.getState().history.past).toHaveLength(0);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('rejects non-finite values with an alert and leaves the document intact', () => {
    render(<InspectorPanel />);
    select(['point-a']);

    const xInput = screen.getByTestId('inspector-x');
    fireEvent.change(xInput, { target: { value: 'Infinity' } });
    fireEvent.blur(xInput);

    expect(screen.getByRole('alert')).toHaveTextContent('Introduce un número finito.');
    expect(getPoint('point-a')).toEqual({ id: 'point-a', x: 2, y: 3, z: 2 });
    expect(useDocumentStore.getState().history.past).toHaveLength(0);
    expect(xInput).toHaveValue('2');

    fireEvent.change(xInput, { target: { value: 'NaN' } });
    fireEvent.keyDown(xInput, { key: 'Enter' });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(getPoint('point-a')).toEqual({ id: 'point-a', x: 2, y: 3, z: 2 });
  });

  it('reverts an in-progress edit with Escape without committing or changing the tool', () => {
    render(<InspectorPanel />);
    select(['point-a']);
    act(() => {
      useDocumentStore.getState().setTool(EDITOR_TOOLS.POINT);
    });

    const yInput = screen.getByTestId('inspector-y');
    fireEvent.change(yInput, { target: { value: '9' } });
    fireEvent.keyDown(yInput, { key: 'Escape' });

    expect(yInput).toHaveValue('3');
    expect(useDocumentStore.getState().activeTool).toBe(EDITOR_TOOLS.POINT);
    fireEvent.blur(yInput);
    expect(getPoint('point-a')).toEqual({ id: 'point-a', x: 2, y: 3, z: 2 });
    expect(useDocumentStore.getState().history.past).toHaveLength(0);
  });

  it('shows live drag preview coordinates for the selected point', () => {
    render(<InspectorPanel />);
    select(['point-a']);
    act(() => {
      useDocumentStore.getState().setDragPreview({
        pointIds: ['point-a'],
        kind: 'horizontal',
        origin: { x: 2, y: 3, z: 2 },
        to: { x: 5, y: 4, z: 2 },
      });
    });

    expect(screen.getByTestId('inspector-x')).toHaveValue('5');
    expect(screen.getByTestId('inspector-y')).toHaveValue('4');
    expect(screen.getByTestId('inspector-z')).toHaveValue('2');
    expect(getPoint('point-a')).toEqual({ id: 'point-a', x: 2, y: 3, z: 2 });
  });

  it('shows the count and delete button without numeric fields for multiple selection', () => {
    render(<InspectorPanel />);
    select(['point-a', 'point-b']);

    expect(screen.getByText('2 puntos seleccionados')).toBeInTheDocument();
    expect(screen.queryByTestId('inspector-x')).toBeNull();
    expect(screen.queryByTestId('inspector-y')).toBeNull();
    expect(screen.queryByTestId('inspector-z')).toBeNull();

    fireEvent.click(screen.getByTestId('delete-selection'));
    expect(useDocumentStore.getState().document.points).toHaveLength(5);
    expect(useDocumentStore.getState().selectedIds).toEqual([]);
    expect(useDocumentStore.getState().history.past).toHaveLength(1);
  });

  it('exposes store errors in an alert', () => {
    render(<InspectorPanel />);
    act(() => {
      useDocumentStore.setState({
        errorMessage: 'No se puede borrar: la entidad tiene dependientes.',
      });
    });

    expect(screen.getByTestId('editor-error')).toHaveTextContent(
      'No se puede borrar: la entidad tiene dependientes.',
    );
  });

  it('opens delete confirmation and keeps state intact when selection has external dependents', () => {
    const document: Document = {
      ...EXAMPLE_DOCUMENT,
      dependencies: [{ entityId: 'point-b', dependsOn: 'point-a' }],
    };
    act(() => {
      useDocumentStore.setState({ document, selectedIds: ['point-a'] });
    });
    render(<InspectorPanel />);
    const before = useDocumentStore.getState();

    fireEvent.click(screen.getByTestId('delete-selection'));

    expect(useDocumentStore.getState().pendingDelete).toEqual({
      entityIds: ['point-a'],
      dependentIds: ['point-b'],
    });
    expect(screen.queryByTestId('editor-error')).toBeNull();
    expect(useDocumentStore.getState().document).toEqual(before.document);
    expect(useDocumentStore.getState().history).toEqual(before.history);
    expect(useDocumentStore.getState().selectedIds).toEqual(['point-a']);
  });

  it('shows read-only line inspector with label, kind, base points, traces and plane flags', () => {
    const document: Document = {
      ...createEmptyDocument(),
      points: [
        { id: 'p1', x: 1, y: 2, z: 3 },
        { id: 'p2', x: 4, y: 5, z: 6 },
      ],
      lines: [{ id: 'l1', pointIds: ['p1', 'p2'] }],
    };
    act(() => {
      useDocumentStore.setState({ document, selectedIds: ['l1'] });
    });
    const { container } = render(<InspectorPanel />);

    expect(screen.getByTestId('line-inspector')).toBeInTheDocument();
    expect(container.querySelectorAll('input')).toHaveLength(0);
    expect(screen.getByTestId('line-inspector-label')).toHaveTextContent('r');
    expect(screen.getByTestId('line-kind')).toHaveTextContent('Oblicua');
    expect(screen.getByTestId('line-base-points')).toHaveTextContent('a, b');
    expect(screen.getByTestId('line-trace-horizontal')).toHaveTextContent('(-2, -1)');
    expect(screen.getByTestId('line-trace-vertical')).toHaveTextContent('(-1, -1)');
    expect(screen.getByTestId('line-on-horizontal')).toHaveTextContent('No está sobre PH');
    expect(screen.getByTestId('line-on-vertical')).toHaveTextContent('No está sobre PV');
    expect(screen.getByTestId('delete-selection')).toBeInTheDocument();
  });

  it('shows line kind labels for all 7 kinds', () => {
    const cases = [
      {
        name: 'Horizontal',
        points: [
          { id: 'a', x: 0, y: 1, z: 2 },
          { id: 'b', x: 4, y: 3, z: 2 },
        ],
      },
      {
        name: 'Frontal',
        points: [
          { id: 'a', x: 0, y: 2, z: 1 },
          { id: 'b', x: 4, y: 2, z: 5 },
        ],
      },
      {
        name: 'Paralela a LT',
        points: [
          { id: 'a', x: 0, y: 2, z: 3 },
          { id: 'b', x: 4, y: 2, z: 3 },
        ],
      },
      {
        name: 'De perfil',
        points: [
          { id: 'a', x: 2, y: 1, z: 1 },
          { id: 'b', x: 2, y: 4, z: 5 },
        ],
      },
      {
        name: 'Vertical',
        points: [
          { id: 'a', x: 2, y: 3, z: 1 },
          { id: 'b', x: 2, y: 3, z: 5 },
        ],
      },
      {
        name: 'De punta (perpendicular a PV)',
        points: [
          { id: 'a', x: 2, y: 1, z: 3 },
          { id: 'b', x: 2, y: 5, z: 3 },
        ],
      },
      {
        name: 'Oblicua',
        points: [
          { id: 'a', x: 1, y: 2, z: 3 },
          { id: 'b', x: 4, y: 5, z: 6 },
        ],
      },
    ] as const;

    for (const c of cases) {
      const document: Document = {
        ...createEmptyDocument(),
        points: c.points as unknown as Document['points'],
        lines: [{ id: 'l1', pointIds: ['a', 'b'] }],
      };
      act(() => {
        useDocumentStore.setState({ document, selectedIds: ['l1'], errorMessage: null });
      });
      const { unmount } = render(<InspectorPanel />);
      expect(screen.getByTestId('line-kind')).toHaveTextContent(c.name);
      unmount();
    }
  });

  it('shows line trace messages for parallel/contained cases and on-plane flags', () => {
    const parallelPH: Document = {
      ...createEmptyDocument(),
      points: [
        { id: 'a', x: 0, y: 1, z: 2 },
        { id: 'b', x: 4, y: 3, z: 2 },
      ],
      lines: [{ id: 'l1', pointIds: ['a', 'b'] }],
    };
    act(() => {
      useDocumentStore.setState({ document: parallelPH, selectedIds: ['l1'] });
    });
    const { rerender } = render(<InspectorPanel />);
    expect(screen.getByTestId('line-trace-horizontal')).toHaveTextContent(
      'Sin traza: paralela a PH',
    );
    expect(screen.getByTestId('line-trace-vertical')).toHaveTextContent('(-2, -2)');
    expect(screen.getByTestId('line-on-horizontal')).toHaveTextContent('No está sobre PH');
    expect(screen.getByTestId('line-on-vertical')).toHaveTextContent('No está sobre PV');

    const parallelPV: Document = {
      ...createEmptyDocument(),
      points: [
        { id: 'a', x: 0, y: 2, z: 1 },
        { id: 'b', x: 4, y: 2, z: 5 },
      ],
      lines: [{ id: 'l1', pointIds: ['a', 'b'] }],
    };
    act(() => {
      useDocumentStore.setState({ document: parallelPV, selectedIds: ['l1'] });
    });
    rerender(<InspectorPanel />);
    expect(screen.getByTestId('line-trace-vertical')).toHaveTextContent('Sin traza: paralela a PV');
    expect(screen.getByTestId('line-trace-horizontal')).toHaveTextContent('(-1, 2)');

    const onPH: Document = {
      ...createEmptyDocument(),
      points: [
        { id: 'a', x: 0, y: 1, z: 0 },
        { id: 'b', x: 4, y: 3, z: 0 },
      ],
      lines: [{ id: 'l1', pointIds: ['a', 'b'] }],
    };
    act(() => {
      useDocumentStore.setState({ document: onPH, selectedIds: ['l1'] });
    });
    rerender(<InspectorPanel />);
    expect(screen.getByTestId('line-trace-horizontal')).toHaveTextContent('Contenida en PH');
    expect(screen.getByTestId('line-on-horizontal')).toHaveTextContent('Sobre PH');
    expect(screen.getByTestId('line-on-vertical')).toHaveTextContent('No está sobre PV');

    const onPV: Document = {
      ...createEmptyDocument(),
      points: [
        { id: 'a', x: 0, y: 0, z: 1 },
        { id: 'b', x: 4, y: 0, z: 3 },
      ],
      lines: [{ id: 'l1', pointIds: ['a', 'b'] }],
    };
    act(() => {
      useDocumentStore.setState({ document: onPV, selectedIds: ['l1'] });
    });
    rerender(<InspectorPanel />);
    expect(screen.getByTestId('line-trace-vertical')).toHaveTextContent('Contenida en PV');
    expect(screen.getByTestId('line-on-vertical')).toHaveTextContent('Sobre PV');
    expect(screen.getByTestId('line-on-horizontal')).toHaveTextContent('No está sobre PH');
  });

  it('shows read-only segment inspector with base points, length and zero-length only when degenerate', () => {
    const document: Document = {
      ...createEmptyDocument(),
      points: [
        { id: 'p1', x: 0, y: 0, z: 0 },
        { id: 'p2', x: 3, y: 4, z: 0 },
      ],
      segments: [{ id: 's1', pointIds: ['p1', 'p2'] }],
    };
    act(() => {
      useDocumentStore.setState({ document, selectedIds: ['s1'] });
    });
    const { container, rerender } = render(<InspectorPanel />);

    expect(screen.getByTestId('segment-inspector')).toBeInTheDocument();
    expect(container.querySelectorAll('input')).toHaveLength(0);
    expect(screen.getByTestId('segment-base-points')).toHaveTextContent('a, b');
    expect(screen.getByTestId('segment-length')).toHaveTextContent('5');
    expect(screen.queryByTestId('segment-zero-length')).toBeNull();
    expect(screen.getByTestId('delete-selection')).toBeInTheDocument();

    const zero: Document = {
      ...document,
      points: [
        { id: 'p1', x: 1, y: 2, z: 3 },
        { id: 'p2', x: 1, y: 2, z: 3 },
      ],
    };
    act(() => {
      useDocumentStore.setState({ document: zero, selectedIds: ['s1'] });
    });
    rerender(<InspectorPanel />);
    expect(screen.getByTestId('segment-length')).toHaveTextContent('0');
    expect(screen.getByTestId('segment-zero-length')).toHaveTextContent('Longitud cero');
  });

  it('shows mixed multi-selection count without inputs and keeps point-only count text', () => {
    const document: Document = {
      ...createEmptyDocument(),
      points: [
        { id: 'p1', x: 0, y: 0, z: 0 },
        { id: 'p2', x: 1, y: 0, z: 0 },
      ],
      lines: [{ id: 'l1', pointIds: ['p1', 'p2'] }],
    };
    act(() => {
      useDocumentStore.setState({ document, selectedIds: ['p1', 'l1'] });
    });
    const { container, rerender } = render(<InspectorPanel />);
    expect(screen.getByText('2 elementos seleccionados')).toBeInTheDocument();
    expect(container.querySelectorAll('input')).toHaveLength(0);
    expect(screen.getByTestId('delete-selection')).toBeInTheDocument();

    act(() => {
      useDocumentStore.setState({ selectedIds: ['p1', 'p2'] });
    });
    rerender(<InspectorPanel />);
    expect(screen.getByText('2 puntos seleccionados')).toBeInTheDocument();
  });

  it('updates line inspector live during dragPreview and returns after preview clears', () => {
    const document: Document = {
      ...createEmptyDocument(),
      points: [
        { id: 'p1', x: 0, y: 0, z: 1 },
        { id: 'p2', x: 4, y: 2, z: 1 },
      ],
      lines: [{ id: 'l1', pointIds: ['p1', 'p2'] }],
    };
    act(() => {
      useDocumentStore.setState({ document, selectedIds: ['l1'], dragPreview: null });
    });
    const { container, rerender } = render(<InspectorPanel />);
    expect(screen.getByTestId('line-kind')).toHaveTextContent('Horizontal');
    expect(container.querySelectorAll('input')).toHaveLength(0);

    act(() => {
      useDocumentStore.setState({
        dragPreview: {
          pointIds: ['p2'],
          kind: 'vertical',
          origin: { x: 4, y: 0, z: 1 },
          to: { x: 4, y: 2, z: 5 },
        },
      });
    });
    rerender(<InspectorPanel />);
    expect(screen.getByTestId('line-kind')).toHaveTextContent('Oblicua');
    expect(container.querySelectorAll('input')).toHaveLength(0);

    act(() => {
      useDocumentStore.setState({ dragPreview: null });
    });
    rerender(<InspectorPanel />);
    expect(screen.getByTestId('line-kind')).toHaveTextContent('Horizontal');
  });

  it('shows DEGENERATE_LINE alert on point edit and keeps point/history unchanged', () => {
    const document: Document = {
      ...createEmptyDocument(),
      points: [
        { id: 'p1', x: 1, y: 2, z: 3 },
        { id: 'p2', x: 4, y: 5, z: 6 },
      ],
      lines: [{ id: 'l1', pointIds: ['p1', 'p2'] }],
    };
    act(() => {
      useDocumentStore.setState({ document, selectedIds: ['p2'], errorMessage: null });
    });
    render(<InspectorPanel />);

    const xInput = screen.getByTestId('inspector-x');
    fireEvent.change(xInput, { target: { value: '1' } });
    fireEvent.blur(xInput);
    const yInput = screen.getByTestId('inspector-y');
    fireEvent.change(yInput, { target: { value: '2' } });
    fireEvent.blur(yInput);
    const zInput = screen.getByTestId('inspector-z');
    fireEvent.change(zInput, { target: { value: '3' } });
    fireEvent.blur(zInput);

    expect(screen.getByTestId('editor-error')).toHaveTextContent(
      'La recta necesita dos puntos no coincidentes; no se ha aplicado el cambio.',
    );
    const p2 = useDocumentStore.getState().document.points.find((p) => p.id === 'p2');
    expect(p2).toEqual({ id: 'p2', x: 1, y: 2, z: 6 });
    expect(useDocumentStore.getState().history.past).toHaveLength(2);
  });
});
