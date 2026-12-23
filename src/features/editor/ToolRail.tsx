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
          className="rounded border border-border bg-paper-bg px-3 py-2 text-sm text-ink-muted disabled:cursor-not-allowed disabled:opacity-60"
        >
          {tool}
        </button>
      ))}
    </nav>
  );
}

export default ToolRail;
