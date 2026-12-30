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
  it('activates Select by default, enables Line and Segment and keeps only Plane disabled', () => {
    render(<ToolRail />);

    expect(screen.getByTestId('select-tool')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('point-tool')).toBeEnabled();
    expect(screen.getByTestId('point-tool')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('line-tool')).toBeEnabled();
    expect(screen.getByTestId('line-tool')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('segment-tool')).toBeEnabled();
    expect(screen.getByTestId('segment-tool')).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByTestId('line-tool'));
    expect(useDocumentStore.getState().activeTool).toBe(EDITOR_TOOLS.LINE);
    expect(screen.getByTestId('line-tool')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('select-tool')).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByTestId('segment-tool'));
    expect(useDocumentStore.getState().activeTool).toBe(EDITOR_TOOLS.SEGMENT);
    expect(screen.getByTestId('segment-tool')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('line-tool')).toHaveAttribute('aria-pressed', 'false');

    const planeButton = screen.getByRole('button', { name: 'Plano' });
    expect(planeButton).toBeDisabled();
    expect(planeButton).toHaveAttribute('title', 'Plano (próximamente)');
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
