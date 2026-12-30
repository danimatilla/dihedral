import { EDITOR_TOOLS, useDocumentStore } from '../features/editor/documentStore';
import type { EditorTool } from '../features/editor/documentStore';

const ENABLED_TOOLS: { label: string; id: EditorTool; testId: string }[] = [
  { label: 'Seleccionar', id: EDITOR_TOOLS.SELECT, testId: 'select-tool' },
  { label: 'Punto', id: EDITOR_TOOLS.POINT, testId: 'point-tool' },
  { label: 'Recta', id: EDITOR_TOOLS.LINE, testId: 'line-tool' },
  { label: 'Segmento', id: EDITOR_TOOLS.SEGMENT, testId: 'segment-tool' },
];

const DISABLED_TOOLS = ['Plano'] as const;

const BUTTON_CLASS =
  'min-w-0 flex-1 rounded border border-border bg-paper-bg px-2 py-1.5 text-xs text-ink disabled:cursor-not-allowed disabled:opacity-60 disabled:text-ink-muted sm:flex-none sm:px-3 sm:py-2 sm:text-sm';
const ACTIVE_CLASS = 'border-selection bg-selection-fill text-ink';

export function ToolRail() {
  const activeTool = useDocumentStore((state) => state.activeTool);

  return (
    <nav
      aria-label="Herramientas"
      className="flex shrink-0 flex-row gap-1 border-border bg-surface p-2 sm:flex-col"
    >
      {ENABLED_TOOLS.map((tool) => (
        <button
          key={tool.id}
          type="button"
          data-testid={tool.testId}
          aria-pressed={activeTool === tool.id}
          onClick={() => useDocumentStore.getState().setTool(tool.id)}
          className={`${BUTTON_CLASS} ${activeTool === tool.id ? ACTIVE_CLASS : 'border-border'}`}
        >
          {tool.label}
        </button>
      ))}
      {DISABLED_TOOLS.map((tool) => (
        <button
          key={tool}
          type="button"
          disabled
          title={`${tool} (próximamente)`}
          className={BUTTON_CLASS}
        >
          {tool}
        </button>
      ))}
    </nav>
  );
}

export default ToolRail;
