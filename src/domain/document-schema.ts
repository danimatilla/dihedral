import { z } from 'zod';
import { DOMAIN_ERROR_CODES, SCHEMA_VERSION, type Document, type DomainResult } from './document';

export type ParseDocumentResult = DomainResult<Document>;

const pointEntitySchema = z
  .object({
    id: z.string().min(1),
    x: z.number().finite(),
    y: z.number().finite(),
    z: z.number().finite(),
  })
  .strict();

const documentSchema = z
  .object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    points: z.array(pointEntitySchema).superRefine((points, ctx) => {
      const seen = new Set<string>();
      for (const point of points) {
        if (seen.has(point.id)) {
          ctx.addIssue({
            code: 'custom',
            message: `Duplicate point id: ${point.id}`,
            path: ['points'],
          });
          return;
        }
        seen.add(point.id);
      }
    }),
  })
  .strict();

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

export function parseDocument(input: unknown): ParseDocumentResult {
  if (typeof input === 'string') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(input) as unknown;
    } catch {
      return invalidDocument('document: Invalid JSON');
    }
    return parseDocument(parsed);
  }

  const result = documentSchema.safeParse(input);
  if (!result.success) {
    return invalidDocument(formatZodError(result.error));
  }

  return { ok: true, value: result.data };
}

export function serializeDocument(document: Document): string {
  return JSON.stringify(document);
}

export function migrateDocument(input: unknown): ParseDocumentResult {
  return parseDocument(input);
}
