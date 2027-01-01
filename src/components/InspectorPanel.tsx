import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { EntityId } from '../domain/document';
import { applyDragPreview, useDocumentStore } from '../features/editor/documentStore';
import { classifyLine, createLine, getLineTraces } from '../domain/line';
import type { LineKind } from '../domain/line';
import { DEFAULT_EPSILON } from '../domain/point';
import type { Point3 } from '../domain/point';
import { createSegment, getSegmentLength } from '../domain/segment';
import { lineLabel, pointLetter } from '../features/editor/paperScene';
import { toPaper } from '../domain/point';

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
  itemsCount: 'elementos seleccionados',
} as const;

export const LINE_KIND_LABELS: Record<LineKind, string> = {
  oblique: 'Oblicua',
  horizontal: 'Horizontal',
  frontal: 'Frontal',
  'parallel-to-ground-line': 'Paralela a LT',
  profile: 'De perfil',
  vertical: 'Vertical',
  'perpendicular-to-vertical-plane': 'De punta (perpendicular a PV)',
};

function formatNumber(value: number): number {
  return Number(value.toFixed(4));
}

function basePointLabel(document: { points: readonly { id: EntityId }[] }, id: EntityId): string {
  const index = document.points.findIndex((point) => point.id === id);
  return index >= 0 ? pointLetter(index).toLowerCase() : id;
}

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

  const visualDocument = useMemo(
    () => applyDragPreview(document, dragPreview),
    [document, dragPreview],
  );

  const selectedId = selectedIds.length === 1 ? (selectedIds[0] as EntityId) : null;
  const point = selectedId
    ? document.points.find((candidate) => candidate.id === selectedId)
    : undefined;
  const selectedLineEntity =
    selectedId && !point
      ? document.lines.find((candidate) => candidate.id === selectedId)
      : undefined;
  const selectedSegmentEntity =
    selectedId && !point && !selectedLineEntity
      ? document.segments.find((candidate) => candidate.id === selectedId)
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

  const lineInfo = (() => {
    if (!selectedLineEntity) return null;
    const pa = visualDocument.points.find(
      (candidate) => candidate.id === selectedLineEntity.pointIds[0],
    );
    const pb = visualDocument.points.find(
      (candidate) => candidate.id === selectedLineEntity.pointIds[1],
    );
    const line = pa && pb ? createLine(pa, pb, DEFAULT_EPSILON) : null;
    const lineIndex = document.lines.findIndex(
      (candidate) => candidate.id === selectedLineEntity.id,
    );
    const classification = line ? classifyLine(line, DEFAULT_EPSILON) : null;
    const traces = line ? getLineTraces(line, DEFAULT_EPSILON) : null;
    return { entity: selectedLineEntity, line, lineIndex, classification, traces };
  })();

  const segmentInfo = (() => {
    if (!selectedSegmentEntity) return null;
    const pa = visualDocument.points.find(
      (candidate) => candidate.id === selectedSegmentEntity.pointIds[0],
    );
    const pb = visualDocument.points.find(
      (candidate) => candidate.id === selectedSegmentEntity.pointIds[1],
    );
    const segment = pa && pb ? createSegment(pa, pb) : null;
    const length = segment ? getSegmentLength(segment) : null;
    return { entity: selectedSegmentEntity, segment, length };
  })();

  const allPointsSelected =
    selectedIds.length > 1 &&
    selectedIds.every((id) => visualDocument.points.some((candidate) => candidate.id === id));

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

      {selectedId && point && displayed && (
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

      {selectedId && lineInfo && (
        <div data-testid="line-inspector" className="mt-3 flex flex-col gap-2 text-sm text-ink">
          <p data-testid="line-inspector-label">{lineLabel(lineInfo.lineIndex)}</p>
          <p data-testid="line-kind">
            {lineInfo.classification ? LINE_KIND_LABELS[lineInfo.classification.kind] : '—'}
          </p>
          <p data-testid="line-base-points">
            {`${basePointLabel(document, lineInfo.entity.pointIds[0])}, ${basePointLabel(document, lineInfo.entity.pointIds[1])}`}
          </p>
          <p data-testid="line-trace-horizontal">
            {(() => {
              if (!lineInfo.line || !lineInfo.traces) return '—';
              const trace = lineInfo.traces.horizontal;
              if (trace.kind === 'point') {
                const paper = toPaper(trace.point).horizontal;
                return `(${formatNumber(paper.x)}, ${formatNumber(paper.y)})`;
              }
              return trace.kind === 'none' ? 'Sin traza: paralela a PH' : 'Contenida en PH';
            })()}
          </p>
          <p data-testid="line-trace-vertical">
            {(() => {
              if (!lineInfo.line || !lineInfo.traces) return '—';
              const trace = lineInfo.traces.vertical;
              if (trace.kind === 'point') {
                const paper = toPaper(trace.point).vertical;
                return `(${formatNumber(paper.x)}, ${formatNumber(paper.y)})`;
              }
              return trace.kind === 'none' ? 'Sin traza: paralela a PV' : 'Contenida en PV';
            })()}
          </p>
          <p data-testid="line-on-horizontal">
            {lineInfo.classification
              ? lineInfo.classification.onHorizontalPlane
                ? 'Sobre PH'
                : 'No está sobre PH'
              : '—'}
          </p>
          <p data-testid="line-on-vertical">
            {lineInfo.classification
              ? lineInfo.classification.onVerticalPlane
                ? 'Sobre PV'
                : 'No está sobre PV'
              : '—'}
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

      {selectedId && segmentInfo && (
        <div data-testid="segment-inspector" className="mt-3 flex flex-col gap-2 text-sm text-ink">
          <p data-testid="segment-base-points">
            {`${basePointLabel(document, segmentInfo.entity.pointIds[0])}, ${basePointLabel(document, segmentInfo.entity.pointIds[1])}`}
          </p>
          <p data-testid="segment-length">
            {segmentInfo.segment
              ? String(formatNumber(getSegmentLength(segmentInfo.segment)))
              : '—'}
          </p>
          {segmentInfo.segment && getSegmentLength(segmentInfo.segment) <= DEFAULT_EPSILON && (
            <p data-testid="segment-zero-length">Longitud cero</p>
          )}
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
            {selectedIds.length}{' '}
            {allPointsSelected ? INSPECTOR_TEXT.selectionCount : INSPECTOR_TEXT.itemsCount}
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
