import { create } from 'zustand';
import type { StoreApi, UseBoundStore } from 'zustand';
import {
  COMMAND_TYPES,
  COLLISION_MODES,
  DOMAIN_ERROR_CODES,
  createHistory,
  executeCommand,
  redo as redoDocument,
  undo as undoDocument,
} from '../../domain/document';
import type {
  Command,
  Document,
  DomainError,
  EntityId,
  History,
  MovePointCommand,
  PrimitiveCommand,
} from '../../domain/document';
import type { Point3 } from '../../domain/point';
import { EXAMPLE_DOCUMENT } from './exampleDocument';
import type { ProjectionKind } from './paperScene';

export const EDITOR_TOOLS = {
  SELECT: 'select',
  POINT: 'point',
} as const;

export type EditorTool = (typeof EDITOR_TOOLS)[keyof typeof EDITOR_TOOLS];

export type DragPreview = {
  pointIds: EntityId[];
  kind: ProjectionKind;
  origin: Point3;
  to: Point3;
};

export type EditorDocumentState = {
  document: Document;
  history: History;
  selectedIds: EntityId[];
  activeTool: EditorTool;
  snapEnabled: boolean;
  dragPreview: DragPreview | null;
  errorMessage: string | null;
  setTool(tool: EditorTool): void;
  toggleSnap(): void;
  setSelection(pointIds: EntityId[]): void;
  toggleSelection(pointId: EntityId): void;
  clearSelection(): void;
  createPoint(point: Point3): void;
  setDragPreview(preview: DragPreview | null): void;
  commitDrag(): void;
  updatePointCoordinates(pointId: EntityId, to: Point3): void;
  deleteSelected(): void;
  undo(): void;
  redo(): void;
  clearError(): void;
};

type DocumentStoreOptions = {
  initialDocument?: Document;
  createId?: () => EntityId;
};

const ERROR_MESSAGES: Record<DomainError['code'], string> = {
  INVALID_DOCUMENT: 'El documento no es válido.',
  INVALID_COMMAND: 'La operación no es válida.',
  DUPLICATE_ID: 'El identificador del punto ya existe.',
  ENTITY_NOT_FOUND: 'La entidad no existe.',
  NO_OP_COMMAND: 'No hay cambios que aplicar.',
  AMBIGUOUS_MERGE: 'Varios puntos ocupan la posición de destino.',
  DEPENDENCY_CYCLE: 'La operación crearía un ciclo de dependencias.',
  HAS_DEPENDENTS: 'No se puede borrar: la entidad tiene dependientes.',
  PROPAGATION_REQUIRED: 'Se requiere propagación para los dependientes.',
  DEGENERATE_LINE: 'La recta necesita dos puntos no coincidentes; no se ha aplicado el cambio.',
};

function defaultCreateId(): EntityId {
  return crypto.randomUUID();
}

function getErrorMessage(error: DomainError): string {
  return ERROR_MESSAGES[error.code];
}

function orderSelection(document: Document, ids: readonly EntityId[]): EntityId[] {
  const order = new Map(document.points.map((point, index) => [point.id, index]));
  return [...new Set(ids)]
    .filter((id) => order.has(id))
    .sort((first, second) => (order.get(first) as number) - (order.get(second) as number));
}

export function applyDragPreview(document: Document, preview: DragPreview | null): Document {
  if (!preview) {
    return document;
  }

  const selected = new Set(preview.pointIds);
  const dx = preview.to.x - preview.origin.x;
  const dy = preview.to.y - preview.origin.y;
  const dz = preview.to.z - preview.origin.z;

  return {
    ...document,
    points: document.points.map((point) =>
      selected.has(point.id)
        ? { ...point, x: point.x + dx, y: point.y + dy, z: point.z + dz }
        : point,
    ),
  };
}

function buildDragCommands(document: Document, preview: DragPreview): MovePointCommand[] {
  const previewDocument = applyDragPreview(document, preview);
  const moved = new Map(
    previewDocument.points.map((point) => [point.id, { x: point.x, y: point.y, z: point.z }]),
  );

  return orderSelection(document, preview.pointIds)
    .filter((id) => moved.has(id))
    .map((pointId) => ({
      type: COMMAND_TYPES.MOVE_POINT,
      pointId,
      to: moved.get(pointId) as Point3,
      collision: COLLISION_MODES.KEEP_BOTH,
    }));
}

function buildDeleteCommands(
  document: Document,
  selectedIds: readonly EntityId[],
): PrimitiveCommand[] {
  return orderSelection(document, selectedIds).map((entityId) => ({
    type: COMMAND_TYPES.DELETE_ENTITY,
    entityId,
  }));
}

export function createDocumentStore(
  options: DocumentStoreOptions = {},
): UseBoundStore<StoreApi<EditorDocumentState>> {
  const initialDocument = options.initialDocument ?? EXAMPLE_DOCUMENT;
  const createId = options.createId ?? defaultCreateId;
  const initialHistory = createHistory();
  if (!initialHistory.ok) {
    throw new Error(initialHistory.error.message);
  }

  const runCommand = (
    document: Document,
    history: History,
    command: Command,
  ): { document: Document; history: History } | { error: DomainError } | null => {
    const result = executeCommand(document, history, command);
    if (result.ok) {
      return result.value;
    }
    if (result.error.code === DOMAIN_ERROR_CODES.NO_OP_COMMAND) {
      return null;
    }
    return { error: result.error };
  };

  return create<EditorDocumentState>((set, get) => ({
    document: initialDocument,
    history: initialHistory.value,
    selectedIds: [],
    activeTool: EDITOR_TOOLS.SELECT,
    snapEnabled: true,
    dragPreview: null,
    errorMessage: null,

    setTool: (tool) => set({ activeTool: tool }),

    toggleSnap: () => set((state) => ({ snapEnabled: !state.snapEnabled })),

    setSelection: (pointIds) =>
      set((state) => ({ selectedIds: orderSelection(state.document, pointIds) })),

    toggleSelection: (pointId) =>
      set((state) => {
        const current = new Set(state.selectedIds);
        if (current.has(pointId)) {
          current.delete(pointId);
        } else {
          current.add(pointId);
        }
        return { selectedIds: orderSelection(state.document, [...current]) };
      }),

    clearSelection: () => set({ selectedIds: [] }),

    createPoint: (point) => {
      const state = get();
      const id = createId();
      const result = runCommand(state.document, state.history, {
        type: COMMAND_TYPES.CREATE_POINT,
        point: { id, ...point },
      });

      if (!result) {
        return;
      }
      if ('error' in result) {
        set({ errorMessage: getErrorMessage(result.error) });
        return;
      }
      set({
        document: result.document,
        history: result.history,
        selectedIds: [id],
        errorMessage: null,
      });
    },

    setDragPreview: (preview) => set({ dragPreview: preview }),

    commitDrag: () => {
      const state = get();
      const preview = state.dragPreview;
      if (!preview) {
        return;
      }

      const commands = buildDragCommands(state.document, preview);
      const command =
        commands.length === 1 ? (commands[0] as Command) : { type: COMMAND_TYPES.BATCH, commands };
      const result =
        commands.length === 0 ? null : runCommand(state.document, state.history, command);

      if (!result) {
        set({ dragPreview: null });
        return;
      }
      if ('error' in result) {
        set({ dragPreview: null, errorMessage: getErrorMessage(result.error) });
        return;
      }
      set({
        document: result.document,
        history: result.history,
        dragPreview: null,
        errorMessage: null,
      });
    },

    updatePointCoordinates: (pointId, to) => {
      const state = get();
      const result = runCommand(state.document, state.history, {
        type: COMMAND_TYPES.MOVE_POINT,
        pointId,
        to,
        collision: COLLISION_MODES.KEEP_BOTH,
      });

      if (!result) {
        return;
      }
      if ('error' in result) {
        set({ errorMessage: getErrorMessage(result.error) });
        return;
      }
      set({
        document: result.document,
        history: result.history,
        errorMessage: null,
      });
    },

    deleteSelected: () => {
      const state = get();
      const commands = buildDeleteCommands(state.document, state.selectedIds);
      if (commands.length === 0) {
        return;
      }

      const result = runCommand(state.document, state.history, {
        type: COMMAND_TYPES.BATCH,
        commands,
      });

      if (!result) {
        return;
      }
      if ('error' in result) {
        set({ errorMessage: getErrorMessage(result.error) });
        return;
      }
      set({
        document: result.document,
        history: result.history,
        selectedIds: [],
        errorMessage: null,
      });
    },

    undo: () => {
      const state = get();
      const result = undoDocument(state.document, state.history);
      if (!result.ok) {
        set({ errorMessage: getErrorMessage(result.error) });
        return;
      }
      set({
        document: result.value.document,
        history: result.value.history,
        selectedIds: orderSelection(result.value.document, state.selectedIds),
        errorMessage: null,
      });
    },

    redo: () => {
      const state = get();
      const result = redoDocument(state.document, state.history);
      if (!result.ok) {
        set({ errorMessage: getErrorMessage(result.error) });
        return;
      }
      set({
        document: result.value.document,
        history: result.value.history,
        selectedIds: orderSelection(result.value.document, state.selectedIds),
        errorMessage: null,
      });
    },

    clearError: () => set({ errorMessage: null }),
  }));
}

export const useDocumentStore: UseBoundStore<StoreApi<EditorDocumentState>> = createDocumentStore();
