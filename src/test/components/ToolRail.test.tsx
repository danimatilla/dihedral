// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EDITOR_TOOLS, useDocumentStore } from '../../features/editor/documentStore';
import { EXAMPLE_DOCUMENT } from '../../features/editor/exampleDocument';
import { ToolRail } from '../../components/ToolRail';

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

describe('ToolRail', () => {
  it('activates Select by default and keeps future tools disabled', () => {
    render(<ToolRail />);

    expect(screen.getByTestId('select-tool')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('point-tool')).toBeEnabled();
    expect(screen.getByTestId('point-tool')).toHaveAttribute('aria-pressed', 'false');

    for (const tool of ['Recta', 'Segmento', 'Plano']) {
      expect(screen.getByRole('button', { name: tool })).toBeDisabled();
    }
  });

  it('switches the active tool when an enabled tool is clicked', () => {
    render(<ToolRail />);

    fireEvent.click(screen.getByTestId('point-tool'));
    expect(useDocumentStore.getState().activeTool).toBe(EDITOR_TOOLS.POINT);
    expect(screen.getByTestId('point-tool')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('select-tool')).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByTestId('select-tool'));
    expect(useDocumentStore.getState().activeTool).toBe(EDITOR_TOOLS.SELECT);
    expect(screen.getByTestId('select-tool')).toHaveAttribute('aria-pressed', 'true');
  });
});
