import type { Point3 } from './point';

export const SCHEMA_VERSION = 1 as const;
export const DEFAULT_HISTORY_LIMIT = 100;

export type EntityId = string;

export type PointEntity = Point3 & {
  id: EntityId;
};

export type DocumentV1 = {
  schemaVersion: typeof SCHEMA_VERSION;
  points: PointEntity[];
};

export type Document = DocumentV1;

export type CreatePointCommand = {
  type: 'create-point';
  point: PointEntity;
  index?: number;
};

export type PointCollisionMode = 'merge' | 'keep-both';

export type MovePointCommand = {
  type: 'move-point';
  pointId: EntityId;
  to: Point3;
  collision?: PointCollisionMode; // default: 'keep-both'
};

export type DeletePointCommand = {
  type: 'delete-point';
  pointId: EntityId;
};

export type Command = CreatePointCommand | MovePointCommand | DeletePointCommand;

export type DomainErrorCode =
  | 'INVALID_DOCUMENT'
  | 'INVALID_COMMAND'
  | 'DUPLICATE_ID'
  | 'ENTITY_NOT_FOUND'
  | 'NO_OP_COMMAND'
  | 'AMBIGUOUS_MERGE';

export type DomainError = {
  code: DomainErrorCode;
  message: string;
};

export type DomainResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: DomainError };

export type CommandExecution = {
  document: Document;
  inverse: Command;
};

export type History = {
  past: Command[]; // inverses to undo, most recent at end
  future: Command[]; // commands to redo, most recent at end
  limit: number;
};

export function createEmptyDocument(): Document {
  return {
    schemaVersion: SCHEMA_VERSION,
    points: [],
  };
}

function ok<T>(value: T): DomainResult<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string): DomainResult<T> {
  return { ok: false, error: { code, message } };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isValidPoint3(value: Point3): boolean {
  return isFiniteNumber(value.x) && isFiniteNumber(value.y) && isFiniteNumber(value.z);
}

function isValidId(id: unknown): id is string {
  return typeof id === 'string' && id.length > 0;
}

function samePosition(a: Point3, b: Point3): boolean {
  return a.x === b.x && a.y === b.y && a.z === b.z;
}

function clonePoint(point: PointEntity): PointEntity {
  return { id: point.id, x: point.x, y: point.y, z: point.z };
}

function cloneDocument(document: Document): Document {
  return {
    schemaVersion: document.schemaVersion,
    points: document.points.map(clonePoint),
  };
}

function findPointIndex(document: Document, pointId: EntityId): number {
  return document.points.findIndex((point) => point.id === pointId);
}

function isValidIndex(index: unknown, length: number): index is number {
  return (
    typeof index === 'number' &&
    Number.isInteger(index) &&
    index >= 0 &&
    index <= length
  );
}

type CreatePointPlan = {
  point: PointEntity;
  index: number;
};

function validateCreatePoint(
  document: Document,
  command: CreatePointCommand,
): DomainResult<CreatePointPlan> {
  const point = command.point;
  if (!point || !isValidId(point.id)) {
    return err('INVALID_COMMAND', 'Point id must be a non-empty string');
  }
  if (!isValidPoint3(point)) {
    return err('INVALID_COMMAND', 'Point coordinates must be finite numbers');
  }
  if (findPointIndex(document, point.id) !== -1) {
    return err('DUPLICATE_ID', `Point id already exists: ${point.id}`);
  }

  const index = command.index ?? document.points.length;
  if (!isValidIndex(index, document.points.length)) {
    return err('INVALID_COMMAND', `Invalid insert index: ${String(command.index)}`);
  }

  return ok({ point: clonePoint(point), index });
}

function applyCreatePoint(document: Document, plan: CreatePointPlan): CommandExecution {
  const points = document.points.map(clonePoint);
  points.splice(plan.index, 0, clonePoint(plan.point));
  return {
    document: {
      schemaVersion: document.schemaVersion,
      points,
    },
    inverse: { type: 'delete-point', pointId: plan.point.id },
  };
}

function validateDeletePoint(
  document: Document,
  command: DeletePointCommand,
): DomainResult<PointEntity & { index: number }> {
  if (!isValidId(command.pointId)) {
    return err('INVALID_COMMAND', 'Point id must be a non-empty string');
  }
  const index = findPointIndex(document, command.pointId);
  if (index === -1) {
    return err('ENTITY_NOT_FOUND', `Point not found: ${command.pointId}`);
  }
  const point = document.points[index];
  if (!point) {
    return err('ENTITY_NOT_FOUND', `Point not found: ${command.pointId}`);
  }
  return ok({ ...clonePoint(point), index });
}

function applyDeletePoint(
  document: Document,
  point: PointEntity & { index: number },
): CommandExecution {
  return {
    document: {
      schemaVersion: document.schemaVersion,
      points: document.points.filter((candidate) => candidate.id !== point.id).map(clonePoint),
    },
    inverse: { type: 'create-point', point: clonePoint(point), index: point.index },
  };
}

type MovePointPlan = {
  source: PointEntity;
  sourceIndex: number;
  to: Point3;
  mode: PointCollisionMode;
  target: PointEntity | null;
};

function validateMovePoint(document: Document, command: MovePointCommand): DomainResult<MovePointPlan> {
  if (!isValidId(command.pointId)) {
    return err('INVALID_COMMAND', 'Point id must be a non-empty string');
  }
  if (!isValidPoint3(command.to)) {
    return err('INVALID_COMMAND', 'Target coordinates must be finite numbers');
  }

  const mode: PointCollisionMode = command.collision ?? 'keep-both';
  if (mode !== 'merge' && mode !== 'keep-both') {
    return err('INVALID_COMMAND', `Invalid collision mode: ${String(mode)}`);
  }

  const index = findPointIndex(document, command.pointId);
  if (index === -1) {
    return err('ENTITY_NOT_FOUND', `Point not found: ${command.pointId}`);
  }
  const source = document.points[index];
  if (!source) {
    return err('ENTITY_NOT_FOUND', `Point not found: ${command.pointId}`);
  }

  if (samePosition(source, command.to)) {
    return err('NO_OP_COMMAND', `Point is already at the requested position: ${command.pointId}`);
  }

  const occupants = document.points.filter(
    (point) => point.id !== source.id && samePosition(point, command.to),
  );

  if (mode === 'merge' && occupants.length > 1) {
    return err(
      'AMBIGUOUS_MERGE',
      `Cannot merge: multiple points occupy the destination position (${occupants.length})`,
    );
  }

  const target =
    mode === 'merge' && occupants.length === 1 ? clonePoint(occupants[0] as PointEntity) : null;
  return ok({
    source: clonePoint(source),
    sourceIndex: index,
    to: { x: command.to.x, y: command.to.y, z: command.to.z },
    mode,
    target,
  });
}

function applyMovePoint(document: Document, plan: MovePointPlan): CommandExecution {
  if (plan.target) {
    return {
      document: {
        schemaVersion: document.schemaVersion,
        points: document.points.filter((point) => point.id !== plan.source.id).map(clonePoint),
      },
      inverse: {
        type: 'create-point',
        point: clonePoint(plan.source),
        index: plan.sourceIndex,
      },
    };
  }

  return {
    document: {
      schemaVersion: document.schemaVersion,
      points: document.points.map((point) => {
        if (point.id !== plan.source.id) {
          return clonePoint(point);
        }
        return {
          id: point.id,
          x: plan.to.x,
          y: plan.to.y,
          z: plan.to.z,
        };
      }),
    },
    inverse: {
      type: 'move-point',
      pointId: plan.source.id,
      to: { x: plan.source.x, y: plan.source.y, z: plan.source.z },
      collision: 'keep-both',
    },
  };
}

export function applyCommand(document: Document, command: Command): DomainResult<CommandExecution> {
  // Defensive copy boundary: callers get new objects; we also avoid trusting input aliases.
  const base: Document = cloneDocument(document);

  switch (command.type) {
    case 'create-point': {
      const validated = validateCreatePoint(base, command);
      if (!validated.ok) {
        return validated;
      }
      return ok(applyCreatePoint(base, validated.value));
    }
    case 'delete-point': {
      const validated = validateDeletePoint(base, command);
      if (!validated.ok) {
        return validated;
      }
      return ok(applyDeletePoint(base, validated.value));
    }
    case 'move-point': {
      const validated = validateMovePoint(base, command);
      if (!validated.ok) {
        return validated;
      }
      return ok(applyMovePoint(base, validated.value));
    }
    default: {
      const _exhaustive: never = command;
      return err('INVALID_COMMAND', `Unsupported command: ${String(_exhaustive)}`);
    }
  }
}

function cloneCommand(command: Command): Command {
  switch (command.type) {
    case 'create-point':
      return command.index === undefined
        ? { type: 'create-point', point: clonePoint(command.point) }
        : { type: 'create-point', point: clonePoint(command.point), index: command.index };
    case 'delete-point':
      return { type: 'delete-point', pointId: command.pointId };
    case 'move-point':
      return command.collision === undefined
        ? {
            type: 'move-point',
            pointId: command.pointId,
            to: { x: command.to.x, y: command.to.y, z: command.to.z },
          }
        : {
            type: 'move-point',
            pointId: command.pointId,
            to: { x: command.to.x, y: command.to.y, z: command.to.z },
            collision: command.collision,
          };
    default: {
      const _exhaustive: never = command;
      return _exhaustive;
    }
  }
}

function isValidLimit(limit: unknown): limit is number {
  return typeof limit === 'number' && Number.isInteger(limit) && limit > 0 && Number.isFinite(limit);
}

export function createHistory(limit: number = DEFAULT_HISTORY_LIMIT): DomainResult<History> {
  if (!isValidLimit(limit)) {
    return err('INVALID_COMMAND', `Invalid history limit: ${String(limit)}`);
  }
  return ok({ past: [], future: [], limit });
}

export type HistoryState = {
  document: Document;
  history: History;
};

export function executeCommand(
  document: Document,
  history: History,
  command: Command,
): DomainResult<HistoryState> {
  if (!isValidLimit(history.limit)) {
    return err('INVALID_COMMAND', `Invalid history limit: ${String(history.limit)}`);
  }

  const applied = applyCommand(document, command);
  if (!applied.ok) {
    return applied;
  }

  const nextPast = [...history.past.map(cloneCommand), cloneCommand(applied.value.inverse)];
  const trimmedPast =
    nextPast.length > history.limit ? nextPast.slice(nextPast.length - history.limit) : nextPast;

  return ok({
    document: applied.value.document,
    history: {
      past: trimmedPast,
      future: [],
      limit: history.limit,
    },
  });
}

export function undo(document: Document, history: History): DomainResult<HistoryState> {
  if (!isValidLimit(history.limit)) {
    return err('INVALID_COMMAND', `Invalid history limit: ${String(history.limit)}`);
  }
  const previous = history.past[history.past.length - 1];
  if (!previous) {
    return err('INVALID_COMMAND', 'Nothing to undo');
  }

  const applied = applyCommand(document, previous);
  if (!applied.ok) {
    return applied;
  }

  return ok({
    document: applied.value.document,
    history: {
      past: history.past.slice(0, -1).map(cloneCommand),
      future: [...history.future.map(cloneCommand), cloneCommand(applied.value.inverse)],
      limit: history.limit,
    },
  });
}

export function redo(document: Document, history: History): DomainResult<HistoryState> {
  if (!isValidLimit(history.limit)) {
    return err('INVALID_COMMAND', `Invalid history limit: ${String(history.limit)}`);
  }
  const next = history.future[history.future.length - 1];
  if (!next) {
    return err('INVALID_COMMAND', 'Nothing to redo');
  }

  const applied = applyCommand(document, next);
  if (!applied.ok) {
    return applied;
  }

  return ok({
    document: applied.value.document,
    history: {
      past: [...history.past.map(cloneCommand), cloneCommand(applied.value.inverse)],
      future: history.future.slice(0, -1).map(cloneCommand),
      limit: history.limit,
    },
  });
}
