import type { ReactNode } from 'react';

type InspectorPanelProps = {
  title?: ReactNode;
};

export function InspectorPanel({ title }: InspectorPanelProps) {
  return (
    <section aria-label="Inspector" className="border-b border-border bg-surface p-4">
      {title ?? <h2 className="text-sm font-semibold text-ink">Inspector</h2>}
      <p className="mt-3 text-sm font-medium text-ink">Sin selección</p>
      <p className="mt-1 text-sm text-ink-muted">
        La selección y la edición de entidades llegarán en la Fase 5.
      </p>
    </section>
  );
}

export default InspectorPanel;
