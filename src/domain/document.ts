import {
  buildDependencyGraph,
  DEPENDENCY_DELETE_POLICIES,
  findDependencyCycle,
  getPropagationOrder,
  getTransitiveDependents,
  type DependencyDeletePolicy,
  type DependencyEdge,
} from './dependencies';
import type { Point3 } from './point';

export const SCHEMA_VERSION = 3 as const;
export const DEFAULT_HISTORY_LIMIT = 100;

export type EntityId = string;

export type PointEntity = Point3 & {
  id: EntityId;
};

export type LineEntity = {
  id: EntityId;
  pointIds: [EntityId, EntityId];
};

export type SegmentEntity = {
  id: EntityId;
  pointIds: [EntityId, EntityId];
};

export type DocumentV1 = {
  schemaVersion: 1;
  points: PointEntity[];
};

export type DocumentV2 = {
  schemaVersion: 2;
  points: PointEntity[];
  dependencies: DependencyEdge[];
};

export type DocumentV3 = {
  schemaVersion: typeof SCHEMA_VERSION;
  points: PointEntity[];
  lines: LineEntity[];
  segments: SegmentEntity[];
  dependencies: DependencyEdge[];
};

export type Document = DocumentV3;

export const COMMAND_TYPES = {
  CREATE_POINT: 'create-point',
  MOVE_POINT: 'move-point',
  SET_DEPENDENCIES: 'set-dependencies',
  DELETE_ENTITY: 'delete-entity',
  BATCH: 'batch',
} as const;

export type CommandType = (typeof COMMAND_TYPES)[keyof typeof COMMAND_TYPES];

export const COLLISION_MODES = {
  MERGE: 'merge',
  KEEP_BOTH: 'keep-both',
} as const;

export type PointCollisionMode = (typeof COLLISION_MODES)[keyof typeof COLLISION_MODES];

export const DOMAIN_ERROR_CODES = {
  INVALID_DOCUMENT: 'INVALID_DOCUMENT',
  INVALID_COMMAND: 'INVALID_COMMAND',
  DUPLICATE_ID: 'DUPLICATE_ID',
  ENTITY_NOT_FOUND: 'ENTITY_NOT_FOUND',
  NO_OP_COMMAND: 'NO_OP_COMMAND',
  AMBIGUOUS_MERGE: 'AMBIGUOUS_MERGE',
  DEPENDENCY_CYCLE: 'DEPENDENCY_CYCLE',
  HAS_DEPENDENTS: 'HAS_DEPENDENTS',
  PROPAGATION_REQUIRED: 'PROPAGATION_REQUIRED',
} as const;

export type DomainErrorCode = (typeof DOMAIN_ERROR_CODES)[keyof typeof DOMAIN_ERROR_CODES];

export type CreatePointCommand = {
  type: typeof COMMAND_TYPES.CREATE_POINT;
  point: PointEntity;
  index?: number;
};

export type MovePointCommand = {
  type: typeof COMMAND_TYPES.MOVE_POINT;
  pointId: EntityId;
  to: Point3;
  collision?: PointCollisionMode; // default: 'keep-both'
};

export type SetDependenciesCommand = {
  type: typeof COMMAND_TYPES.SET_DEPENDENCIES;
  entityId: EntityId;
  dependsOn: EntityId[];
  index?: number;
};

export type DeleteEntityCommand = {
  type: typeof COMMAND_TYPES.DELETE_ENTITY;
  entityId: EntityId;
  onDependents?: DependencyDeletePolicy;
};

export type PrimitiveCommand =
  CreatePointCommand | MovePointCommand | SetDependenciesCommand | DeleteEntityCommand;

export type BatchCommand = {
  type: typeof COMMAND_TYPES.BATCH;
  commands: PrimitiveCommand[];
};

export type Command = PrimitiveCommand | BatchCommand;

export type DomainError = {
  code: DomainErrorCode;
  message: string;
  relatedIds?: EntityId[];
};

export type DomainResult<T> = { ok: true; value: T } | { ok: false; error: DomainError };

export type CommandExecution = {
  document: Document;
  inverse: Command;
};

export type RecomputeEntity = (
  document: Document,
  entityId: EntityId,
) => DomainResult<Command | null>;

export type PropagationResult = {
  document: Document;
  inverse: Command | null;
};

export type ExecuteOptions = {
  propagate?: RecomputeEntity;
};

export type History = {
  past: Command[]; // inverses to undo, most recent at end
  future: Command[]; // commands to redo, most recent at end
  limit: number;
};

function copyPointIds(pointIds: readonly [EntityId, EntityId]): [EntityId, EntityId] {
  return [pointIds[0], pointIds[1]];
}

function cloneLineEntity(line: LineEntity): LineEntity {
  return { id: line.id, pointIds: copyPointIds(line.pointIds) };
}

function cloneSegmentEntity(segment: SegmentEntity): SegmentEntity {
  return { id: segment.id, pointIds: copyPointIds(segment.pointIds) };
}

export function createEmptyDocument(): Document {
  return {
    schemaVersion: SCHEMA_VERSION,
    points: [],
    lines: [],
    segments: [],
    dependencies: [],
  };
}

function ok<T>(value: T): DomainResult<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string, relatedIds?: EntityId[]): DomainResult<T> {
  return { ok: false, error: relatedIds ? { code, message, relatedIds } : { code, message } };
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

function cloneEdge(edge: DependencyEdge): DependencyEdge {
  return { entityId: edge.entityId, dependsOn: edge.dependsOn };
}

function cloneDocument(document: Document): Document {
  return {
    schemaVersion: document.schemaVersion,
    points: document.points.map(clonePoint),
    lines: document.lines.map(cloneLineEntity),
    segments: document.segments.map(cloneSegmentEntity),
    dependencies: document.dependencies.map(cloneEdge),
  };
}

function findPointIndex(document: Document, pointId: EntityId): number {
  return document.points.findIndex((point) => point.id === pointId);
}

function isValidIndex(index: unknown, length: number): index is number {
  return typeof index === 'number' && Number.isInteger(index) && index >= 0 && index <= length;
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
    return err(DOMAIN_ERROR_CODES.INVALID_COMMAND, 'Point id must be a non-empty string');
  }
  if (!isValidPoint3(point)) {
    return err(DOMAIN_ERROR_CODES.INVALID_COMMAND, 'Point coordinates must be finite numbers');
  }
  if (findPointIndex(document, point.id) !== -1) {
    return err(DOMAIN_ERROR_CODES.DUPLICATE_ID, `Point id already exists: ${point.id}`);
  }

  const index = command.index ?? document.points.length;
  if (!isValidIndex(index, document.points.length)) {
    return err(
      DOMAIN_ERROR_CODES.INVALID_COMMAND,
      `Invalid insert index: ${String(command.index)}`,
    );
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
      lines: document.lines.map(cloneLineEntity),
      segments: document.segments.map(cloneSegmentEntity),
      dependencies: document.dependencies.map(cloneEdge),
    },
    inverse: { type: COMMAND_TYPES.DELETE_ENTITY, entityId: plan.point.id },
  };
}

function getBlockInsertIndex(
  dependencies: readonly DependencyEdge[],
  entityId: EntityId,
): number | undefined {
  const firstIndex = dependencies.findIndex((edge) => edge.entityId === entityId);
  if (firstIndex === -1) {
    return undefined;
  }
  return dependencies.slice(0, firstIndex).filter((edge) => edge.entityId !== entityId).length;
}

type DeleteEntityPlan = {
  closure: Set<EntityId>;
  inverse: Command;
};

type DependencyBlock = {
  entityId: EntityId;
  dependsOn: EntityId[];
  startIndex: number;
};

function getDeletedBlocks(
  dependencies: readonly DependencyEdge[],
  closure: ReadonlySet<EntityId>,
): DependencyBlock[] {
  const blocks = new Map<EntityId, DependencyBlock>();
  dependencies.forEach((edge, position) => {
    if (!closure.has(edge.entityId)) {
      return;
    }
    const existing = blocks.get(edge.entityId);
    if (existing) {
      existing.dependsOn.push(edge.dependsOn);
    } else {
      blocks.set(edge.entityId, {
        entityId: edge.entityId,
        dependsOn: [edge.dependsOn],
        startIndex: position,
      });
    }
  });
  return [...blocks.values()].sort((a, b) => a.startIndex - b.startIndex);
}

function buildCascadeInverse(document: Document, closure: ReadonlySet<EntityId>): BatchCommand {
  const points = document.points
    .map((point, index) => ({ point: clonePoint(point), index }))
    .filter((entry) => closure.has(entry.point.id));
  const commands: PrimitiveCommand[] = points.map((entry) => ({
    type: COMMAND_TYPES.CREATE_POINT,
    point: entry.point,
    index: entry.index,
  }));

  const entries = document.dependencies
    .map((edge, originalIndex) => ({ edge, originalIndex }))
    .filter((entry) => !closure.has(entry.edge.entityId) && !closure.has(entry.edge.dependsOn));

  for (const block of getDeletedBlocks(document.dependencies, closure)) {
    const index = entries.filter((entry) => entry.originalIndex < block.startIndex).length;
    commands.push({
      type: COMMAND_TYPES.SET_DEPENDENCIES,
      entityId: block.entityId,
      dependsOn: block.dependsOn,
      index,
    });
    block.dependsOn.forEach((dependsOn, offset) => {
      entries.push({
        edge: { entityId: block.entityId, dependsOn },
        originalIndex: block.startIndex + offset,
      });
    });
  }

  return { type: COMMAND_TYPES.BATCH, commands };
}

function buildRejectInverse(document: Document, entityId: EntityId): Command | null {
  const index = findPointIndex(document, entityId);
  const point = index === -1 ? undefined : document.points[index];
  if (!point) {
    return null;
  }
  const create: CreatePointCommand = {
    type: COMMAND_TYPES.CREATE_POINT,
    point: clonePoint(point),
    index,
  };
  const blockIndex = getBlockInsertIndex(document.dependencies, entityId);
  if (blockIndex === undefined) {
    return create;
  }
  return {
    type: COMMAND_TYPES.BATCH,
    commands: [
      create,
      {
        type: COMMAND_TYPES.SET_DEPENDENCIES,
        entityId,
        dependsOn: document.dependencies
          .filter((edge) => edge.entityId === entityId)
          .map((edge) => edge.dependsOn),
        index: blockIndex,
      },
    ],
  };
}

function validateDeleteEntity(
  document: Document,
  command: DeleteEntityCommand,
): DomainResult<DeleteEntityPlan> {
  if (!isValidId(command.entityId)) {
    return err(DOMAIN_ERROR_CODES.INVALID_COMMAND, 'Entity id must be a non-empty string');
  }
  const mode = command.onDependents ?? DEPENDENCY_DELETE_POLICIES.REJECT;
  if (mode !== DEPENDENCY_DELETE_POLICIES.REJECT && mode !== DEPENDENCY_DELETE_POLICIES.CASCADE) {
    return err(DOMAIN_ERROR_CODES.INVALID_COMMAND, `Invalid delete policy: ${String(mode)}`);
  }
  if (findPointIndex(document, command.entityId) === -1) {
    return err(DOMAIN_ERROR_CODES.ENTITY_NOT_FOUND, `Entity not found: ${command.entityId}`);
  }

  const graph = buildDependencyGraph(document.dependencies);
  const dependents = getTransitiveDependents(graph, command.entityId);
  if (mode === DEPENDENCY_DELETE_POLICIES.REJECT && dependents.length > 0) {
    return err(
      DOMAIN_ERROR_CODES.HAS_DEPENDENTS,
      `Entity has dependents: ${command.entityId}`,
      dependents,
    );
  }

  const closure = new Set<EntityId>([command.entityId, ...dependents]);
  const inverse =
    mode === DEPENDENCY_DELETE_POLICIES.CASCADE
      ? buildCascadeInverse(document, closure)
      : (buildRejectInverse(document, command.entityId) as Command);

  return ok({ closure, inverse });
}

function applyDeleteEntity(document: Document, plan: DeleteEntityPlan): CommandExecution {
  return {
    document: {
      schemaVersion: document.schemaVersion,
      points: document.points.filter((point) => !plan.closure.has(point.id)).map(clonePoint),
      lines: document.lines.filter((line) => !plan.closure.has(line.id)).map(cloneLineEntity),
      segments: document.segments
        .filter((segment) => !plan.closure.has(segment.id))
        .map(cloneSegmentEntity),
      dependencies: document.dependencies
        .filter((edge) => !plan.closure.has(edge.entityId) && !plan.closure.has(edge.dependsOn))
        .map(cloneEdge),
    },
    inverse: plan.inverse,
  };
}

type MovePointPlan = {
  source: PointEntity;
  sourceIndex: number;
  to: Point3;
  target: PointEntity | null;
  dependencies: DependencyEdge[];
  inverse: Command;
};

function buildMergeDependencies(
  document: Document,
  source: PointEntity,
  target: PointEntity,
): DomainResult<{ dependencies: DependencyEdge[]; inverse: BatchCommand }> {
  const dependencies: DependencyEdge[] = [];
  const seen = new Set<string>();
  const affected = new Set<EntityId>();

  for (const edge of document.dependencies) {
    if (edge.entityId === source.id) {
      affected.add(source.id);
      continue;
    }
    const dependsOn = edge.dependsOn === source.id ? target.id : edge.dependsOn;
    if (edge.dependsOn === source.id) {
      affected.add(edge.entityId);
    }
    const key = JSON.stringify([edge.entityId, dependsOn]);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    dependencies.push({ entityId: edge.entityId, dependsOn });
  }

  const cycle = findDependencyCycle(buildDependencyGraph(dependencies));
  if (cycle) {
    return err(
      DOMAIN_ERROR_CODES.DEPENDENCY_CYCLE,
      `Merge would create a dependency cycle: ${cycle.join(' -> ')}`,
      cycle,
    );
  }

  const firstPosition = new Map<string, number>();
  document.dependencies.forEach((edge, position) => {
    const key = JSON.stringify([edge.entityId, edge.dependsOn]);
    if (!firstPosition.has(key)) {
      firstPosition.set(key, position);
    }
  });

  const entries = dependencies
    .filter((edge) => !affected.has(edge.entityId))
    .map((edge) => ({
      edge,
      originalIndex: firstPosition.get(JSON.stringify([edge.entityId, edge.dependsOn])) as number,
    }));

  const blocks = getDeletedBlocks(document.dependencies, affected).sort(
    (a, b) => a.startIndex - b.startIndex,
  );
  const commands: PrimitiveCommand[] = [
    {
      type: COMMAND_TYPES.CREATE_POINT,
      point: clonePoint(source),
      index: findPointIndex(document, source.id),
    },
  ];
  for (const block of blocks) {
    const index = entries.filter((entry) => entry.originalIndex < block.startIndex).length;
    commands.push({
      type: COMMAND_TYPES.SET_DEPENDENCIES,
      entityId: block.entityId,
      dependsOn: block.dependsOn,
      index,
    });
    block.dependsOn.forEach((dependsOn, offset) => {
      entries.push({
        edge: { entityId: block.entityId, dependsOn },
        originalIndex: block.startIndex + offset,
      });
    });
  }

  return ok({
    dependencies,
    inverse: { type: COMMAND_TYPES.BATCH, commands },
  });
}

function validateMovePoint(
  document: Document,
  command: MovePointCommand,
): DomainResult<MovePointPlan> {
  if (!isValidId(command.pointId)) {
    return err(DOMAIN_ERROR_CODES.INVALID_COMMAND, 'Point id must be a non-empty string');
  }
  if (!isValidPoint3(command.to)) {
    return err(DOMAIN_ERROR_CODES.INVALID_COMMAND, 'Target coordinates must be finite numbers');
  }

  const mode: PointCollisionMode = command.collision ?? COLLISION_MODES.KEEP_BOTH;
  if (mode !== COLLISION_MODES.MERGE && mode !== COLLISION_MODES.KEEP_BOTH) {
    return err(DOMAIN_ERROR_CODES.INVALID_COMMAND, `Invalid collision mode: ${String(mode)}`);
  }

  const index = findPointIndex(document, command.pointId);
  if (index === -1) {
    return err(DOMAIN_ERROR_CODES.ENTITY_NOT_FOUND, `Point not found: ${command.pointId}`);
  }
  const source = document.points[index];
  if (!source) {
    return err(DOMAIN_ERROR_CODES.ENTITY_NOT_FOUND, `Point not found: ${command.pointId}`);
  }

  if (samePosition(source, command.to)) {
    return err(
      DOMAIN_ERROR_CODES.NO_OP_COMMAND,
      `Point is already at the requested position: ${command.pointId}`,
    );
  }

  const occupants = document.points.filter(
    (point) => point.id !== source.id && samePosition(point, command.to),
  );

  if (mode === COLLISION_MODES.MERGE && occupants.length > 1) {
    return err(
      DOMAIN_ERROR_CODES.AMBIGUOUS_MERGE,
      `Cannot merge: multiple points occupy the destination position (${occupants.length})`,
    );
  }

  const target =
    mode === COLLISION_MODES.MERGE && occupants.length === 1
      ? clonePoint(occupants[0] as PointEntity)
      : null;

  if (target) {
    const merge = buildMergeDependencies(document, source, target);
    if (!merge.ok) {
      return merge;
    }
    return ok({
      source: clonePoint(source),
      sourceIndex: index,
      to: { x: command.to.x, y: command.to.y, z: command.to.z },
      target,
      dependencies: merge.value.dependencies,
      inverse: merge.value.inverse,
    });
  }

  return ok({
    source: clonePoint(source),
    sourceIndex: index,
    to: { x: command.to.x, y: command.to.y, z: command.to.z },
    target: null,
    dependencies: document.dependencies.map(cloneEdge),
    inverse: {
      type: COMMAND_TYPES.MOVE_POINT,
      pointId: source.id,
      to: { x: source.x, y: source.y, z: source.z },
      collision: COLLISION_MODES.KEEP_BOTH,
    },
  });
}

function applyMovePoint(document: Document, plan: MovePointPlan): CommandExecution {
  if (plan.target) {
    return {
      document: {
        schemaVersion: document.schemaVersion,
        points: document.points.filter((point) => point.id !== plan.source.id).map(clonePoint),
        lines: document.lines.map(cloneLineEntity),
        segments: document.segments.map(cloneSegmentEntity),
        dependencies: plan.dependencies.map(cloneEdge),
      },
      inverse: plan.inverse,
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
      lines: document.lines.map(cloneLineEntity),
      segments: document.segments.map(cloneSegmentEntity),
      dependencies: plan.dependencies.map(cloneEdge),
    },
    inverse: plan.inverse,
  };
}

type SetDependenciesPlan = {
  dependencies: DependencyEdge[];
  inverse: SetDependenciesCommand;
};

function sameDependencyList(a: readonly DependencyEdge[], b: readonly DependencyEdge[]): boolean {
  return (
    a.length === b.length &&
    a.every((edge, position) => {
      const other = b[position];
      return edge.entityId === other?.entityId && edge.dependsOn === other?.dependsOn;
    })
  );
}

function validateSetDependencies(
  document: Document,
  command: SetDependenciesCommand,
): DomainResult<SetDependenciesPlan> {
  if (!isValidId(command.entityId) || !Array.isArray(command.dependsOn)) {
    return err(DOMAIN_ERROR_CODES.INVALID_COMMAND, 'Invalid set-dependencies command');
  }
  if (findPointIndex(document, command.entityId) === -1) {
    return err(DOMAIN_ERROR_CODES.ENTITY_NOT_FOUND, `Entity not found: ${command.entityId}`);
  }

  const dependsOn: EntityId[] = [];
  const seen = new Set<EntityId>();
  for (const id of command.dependsOn) {
    if (!isValidId(id)) {
      return err(DOMAIN_ERROR_CODES.INVALID_COMMAND, 'Dependency id must be a non-empty string');
    }
    if (seen.has(id)) {
      return err(DOMAIN_ERROR_CODES.INVALID_COMMAND, `Duplicate dependency: ${id}`);
    }
    seen.add(id);
    if (findPointIndex(document, id) === -1) {
      return err(DOMAIN_ERROR_CODES.ENTITY_NOT_FOUND, `Entity not found: ${id}`);
    }
    dependsOn.push(id);
  }

  const remaining = document.dependencies.filter((edge) => edge.entityId !== command.entityId);
  const originalBlockIndex = getBlockInsertIndex(document.dependencies, command.entityId);

  const index = command.index ?? remaining.length;
  if (!isValidIndex(index, remaining.length)) {
    return err(
      DOMAIN_ERROR_CODES.INVALID_COMMAND,
      `Invalid insert index: ${String(command.index)}`,
    );
  }

  const newBlock = dependsOn.map((id) => ({ entityId: command.entityId, dependsOn: id }));
  const dependencies = [...remaining.slice(0, index), ...newBlock, ...remaining.slice(index)];
  const cycle = findDependencyCycle(buildDependencyGraph(dependencies));
  if (cycle) {
    return err(
      DOMAIN_ERROR_CODES.DEPENDENCY_CYCLE,
      `Dependency cycle: ${cycle.join(' -> ')}`,
      cycle,
    );
  }

  if (sameDependencyList(document.dependencies, dependencies)) {
    return err(
      DOMAIN_ERROR_CODES.NO_OP_COMMAND,
      `Dependencies are already set for entity: ${command.entityId}`,
    );
  }

  const previousBlock = document.dependencies
    .filter((edge) => edge.entityId === command.entityId)
    .map((edge) => edge.dependsOn);
  const inverse: SetDependenciesCommand =
    originalBlockIndex === undefined
      ? { type: COMMAND_TYPES.SET_DEPENDENCIES, entityId: command.entityId, dependsOn: [] }
      : {
          type: COMMAND_TYPES.SET_DEPENDENCIES,
          entityId: command.entityId,
          dependsOn: previousBlock,
          index: originalBlockIndex,
        };

  return ok({ dependencies, inverse });
}

function applySetDependencies(document: Document, plan: SetDependenciesPlan): CommandExecution {
  return {
    document: {
      schemaVersion: document.schemaVersion,
      points: document.points.map(clonePoint),
      lines: document.lines.map(cloneLineEntity),
      segments: document.segments.map(cloneSegmentEntity),
      dependencies: plan.dependencies,
    },
    inverse: plan.inverse,
  };
}

function flattenCommands(commands: readonly Command[]): PrimitiveCommand[] {
  const flat: PrimitiveCommand[] = [];
  for (const command of commands) {
    if (command.type === COMMAND_TYPES.BATCH) {
      flat.push(...flattenCommands(command.commands));
    } else {
      flat.push(command);
    }
  }
  return flat;
}

function applyBatch(
  document: Document,
  commands: readonly PrimitiveCommand[],
): DomainResult<CommandExecution> {
  let current = document;
  const inverses: Command[] = [];

  for (const subcommand of commands) {
    const applied = applyCommand(current, subcommand);
    if (!applied.ok) {
      return applied;
    }
    current = applied.value.document;
    inverses.push(applied.value.inverse);
  }

  return ok({
    document: current,
    inverse: combineInverses(inverses.reverse()) as Command,
  });
}

function combineInverses(inverses: readonly Command[]): Command | null {
  const flat = flattenCommands(inverses);
  if (flat.length === 0) {
    return null;
  }
  if (flat.length === 1) {
    return flat[0] as PrimitiveCommand;
  }
  return { type: COMMAND_TYPES.BATCH, commands: flat };
}

export function applyCommand(document: Document, command: Command): DomainResult<CommandExecution> {
  // Defensive copy boundary: callers get new objects; we also avoid trusting input aliases.
  const base: Document = cloneDocument(document);

  switch (command.type) {
    case COMMAND_TYPES.CREATE_POINT: {
      const validated = validateCreatePoint(base, command);
      if (!validated.ok) {
        return validated;
      }
      return ok(applyCreatePoint(base, validated.value));
    }
    case COMMAND_TYPES.DELETE_ENTITY: {
      const validated = validateDeleteEntity(base, command);
      if (!validated.ok) {
        return validated;
      }
      return ok(applyDeleteEntity(base, validated.value));
    }
    case COMMAND_TYPES.MOVE_POINT: {
      const validated = validateMovePoint(base, command);
      if (!validated.ok) {
        return validated;
      }
      return ok(applyMovePoint(base, validated.value));
    }
    case COMMAND_TYPES.SET_DEPENDENCIES: {
      const validated = validateSetDependencies(base, command);
      if (!validated.ok) {
        return validated;
      }
      return ok(applySetDependencies(base, validated.value));
    }
    case COMMAND_TYPES.BATCH: {
      if (!Array.isArray(command.commands) || command.commands.length === 0) {
        return err(DOMAIN_ERROR_CODES.INVALID_COMMAND, 'Batch must contain at least one command');
      }
      const hasNestedBatch = (command.commands as readonly Command[]).some(
        (sub) => sub?.type === COMMAND_TYPES.BATCH,
      );
      if (hasNestedBatch) {
        return err(DOMAIN_ERROR_CODES.INVALID_COMMAND, 'Nested batches are not allowed');
      }
      return applyBatch(base, command.commands.map(clonePrimitiveCommand));
    }
    default: {
      const _exhaustive: never = command;
      return err(DOMAIN_ERROR_CODES.INVALID_COMMAND, `Unsupported command: ${String(_exhaustive)}`);
    }
  }
}

function clonePrimitiveCommand(command: PrimitiveCommand): PrimitiveCommand {
  switch (command.type) {
    case COMMAND_TYPES.CREATE_POINT:
      return command.index === undefined
        ? { type: COMMAND_TYPES.CREATE_POINT, point: clonePoint(command.point) }
        : {
            type: COMMAND_TYPES.CREATE_POINT,
            point: clonePoint(command.point),
            index: command.index,
          };
    case COMMAND_TYPES.DELETE_ENTITY:
      return command.onDependents === undefined
        ? { type: COMMAND_TYPES.DELETE_ENTITY, entityId: command.entityId }
        : {
            type: COMMAND_TYPES.DELETE_ENTITY,
            entityId: command.entityId,
            onDependents: command.onDependents,
          };
    case COMMAND_TYPES.MOVE_POINT:
      return command.collision === undefined
        ? {
            type: COMMAND_TYPES.MOVE_POINT,
            pointId: command.pointId,
            to: { x: command.to.x, y: command.to.y, z: command.to.z },
          }
        : {
            type: COMMAND_TYPES.MOVE_POINT,
            pointId: command.pointId,
            to: { x: command.to.x, y: command.to.y, z: command.to.z },
            collision: command.collision,
          };
    case COMMAND_TYPES.SET_DEPENDENCIES:
      return command.index === undefined
        ? {
            type: COMMAND_TYPES.SET_DEPENDENCIES,
            entityId: command.entityId,
            dependsOn: [...command.dependsOn],
          }
        : {
            type: COMMAND_TYPES.SET_DEPENDENCIES,
            entityId: command.entityId,
            dependsOn: [...command.dependsOn],
            index: command.index,
          };
    default: {
      const _exhaustive: never = command;
      return _exhaustive;
    }
  }
}

function cloneCommand(command: Command): Command {
  if (command.type === COMMAND_TYPES.BATCH) {
    return { type: COMMAND_TYPES.BATCH, commands: command.commands.map(clonePrimitiveCommand) };
  }
  return clonePrimitiveCommand(command);
}

function isValidLimit(limit: unknown): limit is number {
  return (
    typeof limit === 'number' && Number.isInteger(limit) && limit > 0 && Number.isFinite(limit)
  );
}

export function createHistory(limit: number = DEFAULT_HISTORY_LIMIT): DomainResult<History> {
  if (!isValidLimit(limit)) {
    return err(DOMAIN_ERROR_CODES.INVALID_COMMAND, `Invalid history limit: ${String(limit)}`);
  }
  return ok({ past: [], future: [], limit });
}

export type HistoryState = {
  document: Document;
  history: History;
};

function runPropagation(
  document: Document,
  order: readonly EntityId[],
  recompute: RecomputeEntity,
): DomainResult<PropagationResult> {
  let current = cloneDocument(document);
  const inverses: Command[] = [];

  for (const entityId of order) {
    const recomputed = recompute(current, entityId);
    if (!recomputed.ok) {
      return recomputed;
    }
    const command = recomputed.value;
    if (command === null) {
      continue;
    }
    const applied = applyCommand(current, command);
    if (!applied.ok) {
      return applied;
    }
    current = applied.value.document;
    inverses.push(applied.value.inverse);
  }

  return ok({ document: current, inverse: combineInverses(inverses.reverse()) });
}

export function propagateChange(
  document: Document,
  changedEntityIds: readonly EntityId[],
  recompute: RecomputeEntity,
): DomainResult<PropagationResult> {
  for (const entityId of changedEntityIds) {
    if (!isValidId(entityId)) {
      return err(DOMAIN_ERROR_CODES.INVALID_COMMAND, 'Entity id must be a non-empty string');
    }
    if (findPointIndex(document, entityId) === -1) {
      return err(DOMAIN_ERROR_CODES.ENTITY_NOT_FOUND, `Entity not found: ${entityId}`);
    }
  }

  const order = getPropagationOrder(buildDependencyGraph(document.dependencies), changedEntityIds);
  return runPropagation(document, order, recompute);
}

function getAffectedDependents(document: Document, command: PrimitiveCommand): EntityId[] {
  if (command.type !== COMMAND_TYPES.MOVE_POINT) {
    return [];
  }
  return getPropagationOrder(buildDependencyGraph(document.dependencies), [command.pointId]);
}

function executePrimitiveWithPropagation(
  document: Document,
  command: PrimitiveCommand,
  propagate: RecomputeEntity | undefined,
): DomainResult<{ document: Document; inverse: Command }> {
  const affected = getAffectedDependents(document, command);
  const applied = applyCommand(document, command);
  if (!applied.ok) {
    return applied;
  }
  if (affected.length === 0) {
    return applied;
  }
  if (!propagate) {
    return err(
      DOMAIN_ERROR_CODES.PROPAGATION_REQUIRED,
      'Propagation handler is required for affected dependents',
      affected,
    );
  }

  const propagation = runPropagation(applied.value.document, affected, propagate);
  if (!propagation.ok) {
    return propagation;
  }
  const inverses: Command[] = [applied.value.inverse];
  if (propagation.value.inverse) {
    inverses.push(propagation.value.inverse);
  }
  return ok({
    document: propagation.value.document,
    inverse: combineInverses(inverses.reverse()) as Command,
  });
}

function executeWithPropagation(
  document: Document,
  command: Command,
  propagate: RecomputeEntity | undefined,
): DomainResult<{ document: Document; inverse: Command }> {
  if (command.type === COMMAND_TYPES.BATCH) {
    let current = document;
    const inverses: Command[] = [];
    for (const subcommand of command.commands) {
      const step = executePrimitiveWithPropagation(current, subcommand, propagate);
      if (!step.ok) {
        return step;
      }
      current = step.value.document;
      inverses.push(step.value.inverse);
    }
    return ok({
      document: current,
      inverse: combineInverses(inverses.reverse()) as Command,
    });
  }
  return executePrimitiveWithPropagation(document, command, propagate);
}

export function executeCommand(
  document: Document,
  history: History,
  command: Command,
  options?: ExecuteOptions,
): DomainResult<HistoryState> {
  if (!isValidLimit(history.limit)) {
    return err(
      DOMAIN_ERROR_CODES.INVALID_COMMAND,
      `Invalid history limit: ${String(history.limit)}`,
    );
  }

  const applied = executeWithPropagation(document, command, options?.propagate);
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
    return err(
      DOMAIN_ERROR_CODES.INVALID_COMMAND,
      `Invalid history limit: ${String(history.limit)}`,
    );
  }
  const previous = history.past[history.past.length - 1];
  if (!previous) {
    return err(DOMAIN_ERROR_CODES.INVALID_COMMAND, 'Nothing to undo');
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
    return err(
      DOMAIN_ERROR_CODES.INVALID_COMMAND,
      `Invalid history limit: ${String(history.limit)}`,
    );
  }
  const next = history.future[history.future.length - 1];
  if (!next) {
    return err(DOMAIN_ERROR_CODES.INVALID_COMMAND, 'Nothing to redo');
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
