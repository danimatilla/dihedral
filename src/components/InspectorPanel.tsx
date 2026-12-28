import { useState } from 'react';
import type { ReactNode } from 'react';
import type { EntityId } from '../domain/document';
import type { Point3 } from '../domain/point';
import { useDocumentStore } from '../features/editor/documentStore';

type InspectorPanelProps = {
  title?: ReactNode;
};

type CoordinateAxis = 'x' | 'y' | 'z';

type CoordinateDraft = {
  pointId: EntityId;
  axis: CoordinateAxis;
  value: string;
};

type InputError = {
  pointId: EntityId;
  message: string;
};

const INSPECTOR_TEXT = {
  emptyTitle: 'Sin selección',
  emptyHint: 'Selecciona un punto en el lienzo para editar sus coordenadas.',
  invalidNumber: 'Introduce un número finito.',
  selectionCount: 'puntos seleccionados',
  deleteSelection: 'Borrar selección',
} as const;

const AXES: { key: CoordinateAxis; label: string; testId: string }[] = [
  { key: 'x', label: 'X', testId: 'inspector-x' },
  { key: 'y', label: 'Y', testId: 'inspector-y' },
  { key: 'z', label: 'Z', testId: 'inspector-z' },
];

const INPUT_CLASS =
  'w-full rounded border border-border bg-paper-bg px-2 py-1 text-sm text-ink focus-visible:outline-2 focus-visible:outline-focus';
const BUTTON_CLASS =
  'rounded border border-border bg-paper-bg px-3 py-1.5 text-sm text-ink hover:border-focus focus-visible:outline-2 focus-visible:outline-focus';

function parseCoordinate(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === '') {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function InspectorPanel({ title }: InspectorPanelProps) {
  const document = useDocumentStore((state) => state.document);
  const selectedIds = useDocumentStore((state) => state.selectedIds);
  const dragPreview = useDocumentStore((state) => state.dragPreview);
  const errorMessage = useDocumentStore((state) => state.errorMessage);
  const [draft, setDraft] = useState<CoordinateDraft | null>(null);
  const [inputError, setInputError] = useState<InputError | null>(null);

  const selectedId = selectedIds.length === 1 ? (selectedIds[0] as EntityId) : null;
  const point = selectedId
    ? document.points.find((candidate) => candidate.id === selectedId)
    : undefined;
  const preview =
    dragPreview && selectedId && dragPreview.pointIds.includes(selectedId) ? dragPreview.to : null;
  const displayed: Point3 | null =
    preview ?? (point ? { x: point.x, y: point.y, z: point.z } : null);
  const alertMessage =
    (inputError?.pointId === selectedId ? inputError.message : null) ?? errorMessage;

  const commitAxis = (axis: CoordinateAxis) => {
    if (!selectedId || !point || !draft || draft.pointId !== selectedId || draft.axis !== axis) {
      return;
    }
    const parsed = parseCoordinate(draft.value);
    if (parsed === null) {
      setDraft(null);
      setInputError({ pointId: selectedId, message: INSPECTOR_TEXT.invalidNumber });
      return;
    }
    setDraft(null);
    setInputError(null);
    const to: Point3 = { x: point.x, y: point.y, z: point.z, [axis]: parsed };
    useDocumentStore.getState().updatePointCoordinates(selectedId, to);
  };

  return (
    <section aria-label="Inspector" className="border-b border-border bg-surface p-4">
      {title ?? <h2 className="text-sm font-semibold text-ink">Inspector</h2>}
      {alertMessage && (
        <p
          role="alert"
          data-testid="editor-error"
          className="mt-3 rounded border border-border bg-paper-bg px-2 py-1 text-xs text-ink"
        >
          {alertMessage}
        </p>
      )}

      {selectedIds.length === 0 && (
        <div className="mt-3">
          <p className="text-sm font-medium text-ink">{INSPECTOR_TEXT.emptyTitle}</p>
          <p className="mt-1 text-sm text-ink-muted">{INSPECTOR_TEXT.emptyHint}</p>
        </div>
      )}

      {selectedId && displayed && (
        <div className="mt-3 flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-2">
            {AXES.map((axis) => {
              const active = draft?.pointId === selectedId && draft.axis === axis.key;
              return (
                <label key={axis.key} className="flex flex-col gap-1 text-xs text-ink-muted">
                  {axis.label}
                  <input
                    type="text"
                    inputMode="decimal"
                    data-testid={axis.testId}
                    aria-label={axis.label}
                    value={active ? draft.value : String(displayed[axis.key])}
                    onChange={(event) => {
                      setDraft({ pointId: selectedId, axis: axis.key, value: event.target.value });
                      setInputError(null);
                    }}
                    onBlur={() => commitAxis(axis.key)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        commitAxis(axis.key);
                        event.currentTarget.blur();
                      } else if (event.key === 'Escape') {
                        event.preventDefault();
                        setDraft(null);
                        setInputError(null);
                        event.currentTarget.blur();
                      }
                    }}
                    className={INPUT_CLASS}
                  />
                </label>
              );
            })}
          </div>
          <button
            type="button"
            data-testid="delete-selection"
            onClick={() => useDocumentStore.getState().deleteSelected()}
            className={BUTTON_CLASS}
          >
            {INSPECTOR_TEXT.deleteSelection}
          </button>
        </div>
      )}

      {selectedIds.length > 1 && (
        <div className="mt-3 flex flex-col gap-3">
          <p className="text-sm font-medium text-ink">
            {selectedIds.length} {INSPECTOR_TEXT.selectionCount}
          </p>
          <button
            type="button"
            data-testid="delete-selection"
            onClick={() => useDocumentStore.getState().deleteSelected()}
            className={BUTTON_CLASS}
          >
            {INSPECTOR_TEXT.deleteSelection}
          </button>
        </div>
      )}
    </section>
  );
}

export default InspectorPanel;
