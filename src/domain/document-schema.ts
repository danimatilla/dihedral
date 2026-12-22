import { z } from 'zod';
import { buildDependencyGraph, findDependencyCycle, type DependencyEdge } from './dependencies';
import {
  DOMAIN_ERROR_CODES,
  SCHEMA_VERSION,
  type Document,
  type DomainResult,
  type PointEntity,
} from './document';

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

type AddIssue = (message: string, path: (string | number)[]) => void;

function validatePoints(points: readonly PointEntity[], addIssue: AddIssue): void {
  const seen = new Set<string>();
  for (const point of points) {
    if (seen.has(point.id)) {
      addIssue(`Duplicate point id: ${point.id}`, ['points']);
      return;
    }
    seen.add(point.id);
  }
}

function validateDependencies(
  points: readonly PointEntity[],
  dependencies: readonly DependencyEdge[],
  addIssue: AddIssue,
): void {
  const pointIds = new Set(points.map((point) => point.id));
  const seenEdges = new Set<string>();

  for (const edge of dependencies) {
    if (!pointIds.has(edge.entityId)) {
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
    dependencies: z.array(dependencyEdgeSchema),
  })
  .strict()
  .superRefine((document, ctx) => {
    const addIssue: AddIssue = (message, path) => {
      ctx.addIssue({ code: 'custom', message, path });
    };
    validatePoints(document.points, addIssue);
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
  if (schemaVersion !== 1) {
    return invalidDocument('schemaVersion: Unsupported schema version');
  }

  const result = documentV1Schema.safeParse(value);
  if (!result.success) {
    return invalidDocument(formatZodError(result.error));
  }

  return {
    ok: true,
    value: {
      schemaVersion: SCHEMA_VERSION,
      points: result.data.points,
      dependencies: [],
    },
  };
}
