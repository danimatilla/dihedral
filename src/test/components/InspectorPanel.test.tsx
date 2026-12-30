// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Document } from '../../domain/document';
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
});
