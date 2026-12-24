const TOOLS = ['Punto', 'Recta', 'Segmento', 'Plano'] as const;

export function ToolRail() {
  return (
    <nav
      aria-label="Herramientas"
      className="flex shrink-0 flex-row gap-1 border-border bg-surface p-2 sm:flex-col"
    >
      {TOOLS.map((tool) => (
        <button
          key={tool}
          type="button"
          disabled
          title={`${tool} (próximamente)`}
          className="min-w-0 flex-1 rounded border border-border bg-paper-bg px-2 py-1.5 text-xs text-ink-muted disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none sm:px-3 sm:py-2 sm:text-sm"
        >
          {tool}
        </button>
      ))}
    </nav>
  );
}

export default ToolRail;
