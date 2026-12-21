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
