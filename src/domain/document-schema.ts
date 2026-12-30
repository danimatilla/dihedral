import { z } from 'zod';
import { buildDependencyGraph, findDependencyCycle, type DependencyEdge } from './dependencies';
import {
  DOMAIN_ERROR_CODES,
  SCHEMA_VERSION,
  type Document,
  type DomainResult,
  type PointEntity,
} from './document';
import { createLine } from './line';
import { DEFAULT_EPSILON } from './point';

export type ParseDocumentResult = DomainResult<Document>;

const pointEntitySchema = z
  .object({
    id: z.string().min(1),
    x: z.number().finite(),
    y: z.number().finite(),
    z: z.number().finite(),
  })
  .strict();

const dependencyEdgeSchema = z
  .object({
    entityId: z.string().min(1),
    dependsOn: z.string().min(1),
  })
  .strict();

const pointIdsSchema = z.tuple([z.string().min(1), z.string().min(1)]);

const lineEntitySchema = z
  .object({
    id: z.string().min(1),
    pointIds: pointIdsSchema,
  })
  .strict();

const segmentEntitySchema = z
  .object({
    id: z.string().min(1),
    pointIds: pointIdsSchema,
  })
  .strict();

type AddIssue = (message: string, path: (string | number)[]) => void;

function validatePoints(points: readonly PointEntity[], addIssue: AddIssue): boolean {
  const seen = new Set<string>();
  for (const point of points) {
    if (seen.has(point.id)) {
      addIssue(`Duplicate point id: ${point.id}`, ['points']);
      return false;
    }
    seen.add(point.id);
  }
  return true;
}

function validateDependencies(
  points: readonly PointEntity[],
  dependencies: readonly DependencyEdge[],
  addIssue: AddIssue,
  allowedEntityIds?: ReadonlySet<string>,
): void {
  const pointIds = new Set(points.map((point) => point.id));
  const entityIds = allowedEntityIds ?? pointIds;
  const seenEdges = new Set<string>();

  for (const edge of dependencies) {
    if (!entityIds.has(edge.entityId)) {
      addIssue(`Unknown entity id: ${edge.entityId}`, ['dependencies']);
      return;
    }
    if (!pointIds.has(edge.dependsOn)) {
      addIssue(`Unknown dependency id: ${edge.dependsOn}`, ['dependencies']);
      return;
    }
    if (edge.entityId === edge.dependsOn) {
      addIssue(`Self-dependency: ${edge.entityId}`, ['dependencies']);
      return;
    }
    const key = JSON.stringify([edge.entityId, edge.dependsOn]);
    if (seenEdges.has(key)) {
      addIssue(`Duplicate dependency: ${edge.entityId} -> ${edge.dependsOn}`, ['dependencies']);
      return;
    }
    seenEdges.add(key);
  }

  const cycle = findDependencyCycle(buildDependencyGraph(dependencies));
  if (cycle) {
    addIssue(`Dependency cycle: ${cycle.join(' -> ')}`, ['dependencies']);
  }
}

const documentSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    points: z.array(pointEntitySchema),
    lines: z.array(lineEntitySchema),
    segments: z.array(segmentEntitySchema),
    dependencies: z.array(dependencyEdgeSchema),
  })
  .strict()
  .superRefine((document, ctx) => {
    const addIssue: AddIssue = (message, path) => {
      ctx.addIssue({ code: 'custom', message, path });
    };

    if (!validatePoints(document.points, addIssue)) {
      return;
    }

    const pointIds = new Set(document.points.map((point) => point.id));
    const entityIds = new Set(pointIds);
    for (const line of document.lines) {
      if (entityIds.has(line.id)) {
        addIssue(`Duplicate entity id: ${line.id}`, ['lines']);
        return;
      }
      entityIds.add(line.id);
    }
    for (const segment of document.segments) {
      if (entityIds.has(segment.id)) {
        addIssue(`Duplicate entity id: ${segment.id}`, ['segments']);
        return;
      }
      entityIds.add(segment.id);
    }

    const pointsById = new Map(document.points.map((point) => [point.id, point]));
    for (const line of document.lines) {
      for (const refId of line.pointIds) {
        if (!pointIds.has(refId)) {
          addIssue(`Unknown point reference id: ${refId}`, ['lines']);
          return;
        }
      }
    }
    for (const segment of document.segments) {
      for (const refId of segment.pointIds) {
        if (!pointIds.has(refId)) {
          addIssue(`Unknown point reference id: ${refId}`, ['segments']);
          return;
        }
      }
    }

    for (const line of document.lines) {
      if (line.pointIds[0] === line.pointIds[1]) {
        addIssue(`Degenerate line: ${line.id}`, ['lines']);
        return;
      }
      const pa = pointsById.get(line.pointIds[0]);
      const pb = pointsById.get(line.pointIds[1]);
      if (!pa || !pb || createLine(pa, pb, DEFAULT_EPSILON) === null) {
        addIssue(`Degenerate line: ${line.id}`, ['lines']);
        return;
      }
    }

    validateDependencies(document.points, document.dependencies, addIssue, entityIds);
  });

const documentV2Schema = z
  .object({
    schemaVersion: z.literal(2),
    points: z.array(pointEntitySchema),
    dependencies: z.array(dependencyEdgeSchema),
  })
  .strict()
  .superRefine((document, ctx) => {
    const addIssue: AddIssue = (message, path) => {
      ctx.addIssue({ code: 'custom', message, path });
    };
    if (!validatePoints(document.points, addIssue)) {
      return;
    }
    validateDependencies(document.points, document.dependencies, addIssue);
  });

const documentV1Schema = z
  .object({
    schemaVersion: z.literal(1),
    points: z.array(pointEntitySchema),
  })
  .strict()
  .superRefine((document, ctx) => {
    validatePoints(document.points, (message, path) => {
      ctx.addIssue({ code: 'custom', message, path });
    });
  });

function invalidDocument(message: string): DomainResult<never> {
  return {
    ok: false,
    error: {
      code: DOMAIN_ERROR_CODES.INVALID_DOCUMENT,
      message,
    },
  };
}

function formatZodError(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) {
    return 'Invalid document';
  }
  const path = issue.path.length > 0 ? issue.path.join('.') : 'document';
  return `${path}: ${issue.message}`;
}

function parseInput(input: unknown): DomainResult<unknown> {
  if (typeof input !== 'string') {
    return { ok: true, value: input };
  }
  try {
    return { ok: true, value: JSON.parse(input) as unknown };
  } catch {
    return invalidDocument('document: Invalid JSON');
  }
}

export function parseDocument(input: unknown): ParseDocumentResult {
  const parsed = parseInput(input);
  if (!parsed.ok) {
    return parsed;
  }

  const result = documentSchema.safeParse(parsed.value);
  if (!result.success) {
    return invalidDocument(formatZodError(result.error));
  }

  return { ok: true, value: result.data };
}

export function serializeDocument(document: Document): string {
  return JSON.stringify(document);
}

export function migrateDocument(input: unknown): ParseDocumentResult {
  const parsed = parseInput(input);
  if (!parsed.ok) {
    return parsed;
  }

  const value = parsed.value;
  const schemaVersion =
    typeof value === 'object' && value !== null
      ? (value as { schemaVersion?: unknown }).schemaVersion
      : undefined;

  if (schemaVersion === SCHEMA_VERSION) {
    return parseDocument(value);
  }
  if (schemaVersion === 1) {
    const result = documentV1Schema.safeParse(value);
    if (!result.success) {
      return invalidDocument(formatZodError(result.error));
    }

    return {
      ok: true,
      value: {
        schemaVersion: SCHEMA_VERSION,
        points: result.data.points,
        lines: [],
        segments: [],
        dependencies: [],
      },
    };
  }
  if (schemaVersion === 2) {
    const result = documentV2Schema.safeParse(value);
    if (!result.success) {
      return invalidDocument(formatZodError(result.error));
    }

    return {
      ok: true,
      value: {
        schemaVersion: SCHEMA_VERSION,
        points: result.data.points,
        lines: [],
        segments: [],
        dependencies: result.data.dependencies,
      },
    };
  }

  return invalidDocument('schemaVersion: Unsupported schema version');
}
