import type { ReactNode } from 'react';

type Preview3DPanelProps = {
  title?: ReactNode;
};

export function Preview3DPanel({ title }: Preview3DPanelProps) {
  return (
    <section aria-label="Vista 3D" className="bg-surface p-4">
      {title ?? <h2 className="text-sm font-semibold text-ink">Vista 3D</h2>}
      <p className="mt-3 text-sm text-ink-muted">La vista 3D con plegado llegará en la Fase 11.</p>
    </section>
  );
}

export default Preview3DPanel;
