import { GeneratedRelationalSchema } from '../../schema/relationalSchema.js';
import { RelationalNameError } from '../relationalNames.js';
import { RelationalEnumError } from '../relationalEnums.js';
import { RelationalRelationshipError, RELATIONAL_DIALECTS, renderRelationalSchema, type RelationalDialect } from '../relationalRender.js';
import { DocumentRenderError, renderDocumentSchema } from '../documentRender.js';

export const SCHEMA_EXPORT_REASONS = ['invalid_schema', 'invalid_identifier', 'duplicate_identifier', 'invalid_reference',
  'unsupported_composite_reference', 'unsupported_key_type', 'key_limit_exceeded', 'invalid_enum',
  'unrepresentable_literal', 'constraint_name_exhausted'] as const;
export type SchemaExportReason = (typeof SCHEMA_EXPORT_REASONS)[number];
type SchemaKind = 'relational_schema' | 'document_schema';
type Path = readonly (string | number)[];

// Internal participant for shape errors and future frozen renderer capabilities.
// A matching code on an arbitrary exception is deliberately NOT sufficient.
export class SchemaRenderError extends Error {
  constructor(readonly code: SchemaExportReason, readonly path: Path) {
    super('The saved schema cannot be exported faithfully.');
  }
}

function safePath(path: unknown, kind: SchemaKind): path is Path {
  if (!Array.isArray(path)) return false;
  const position = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
  const sql = kind === 'relational_schema', root = sql ? 'tables' : 'collections', children = sql ? 'columns' : 'fields';
  if (!path.length) return true; // Allocation errors need not name a container.
  if (path[0] !== root) return false;
  if (path.length === 1) return true;
  if (!position(path[1])) return false;
  if (path.length === 2) return true;
  if (path.length === 3) return ['entityId', sql ? 'tableName' : 'collectionName', children].includes(path[2]);
  if (path[2] !== children || !position(path[3])) return false;
  if (path.length === 4) return true;
  const keys = sql ? ['name','type','nullable','primaryKey','references','enumValues'] : ['name','type','required','relation','enumValues'];
  if (path.length === 5) return keys.includes(path[4]);
  if (path.length !== 6) return false;
  return path[4] === 'enumValues' ? position(path[5])
    : path[4] === (sql ? 'references' : 'relation') && (sql ? ['table','column'] : ['kind','targetEntityId']).includes(path[5]);
}

// Created only by the scoped renderer boundary, after validating code/path.
export class SchemaExportError extends Error {
  readonly body;
  constructor(kind: SchemaKind, dialect: RelationalDialect | null, code: SchemaExportReason, path: Path) {
    super('The saved schema cannot be exported faithfully.');
    if (!['relational_schema','document_schema'].includes(kind)
      || (kind === 'relational_schema' ? !RELATIONAL_DIALECTS.includes(dialect as RelationalDialect) : dialect !== null)
      || !SCHEMA_EXPORT_REASONS.includes(code) || !safePath(path, kind)) throw new Error('Invalid internal schema export issue.');
    this.body = Object.freeze({ error: 'artifact_not_exportable' as const, message: this.message, reason: code,
      details: Object.freeze({ artifactType: kind, dialect,
        issues: Object.freeze([Object.freeze({ code, path: Object.freeze([...path]) })]) }) });
  }
}

export function renderSchemaExport(kind: SchemaKind, payload: unknown, dialect: RelationalDialect | null): string {
  if ((kind === 'relational_schema' && !RELATIONAL_DIALECTS.includes(dialect as RelationalDialect))
    || (kind === 'document_schema' && dialect !== null)) throw new Error('Invalid internal schema export scope.');
  try {
    if (kind === 'relational_schema') {
      // R1's naming checks assume declared structure. Shape failures must not
      // become TypeErrors/500s or precede names/references by accident.
      const shape = GeneratedRelationalSchema.safeParse({ tables: payload });
      if (!shape.success) throw new SchemaRenderError('invalid_schema', shape.error.issues[0].path as (string | number)[]);
      // Never use Zod's stripped projection: preserve raw read-only extensions.
      return renderRelationalSchema(payload as Parameters<typeof renderRelationalSchema>[0], dialect!);
    }
    return renderDocumentSchema(payload as Parameters<typeof renderDocumentSchema>[0]);
  } catch (error) {
    // Validate again even for internal instances: unknown codes, private path
    // segments and malformed positions fail closed as unexpected errors.
    if (error instanceof SchemaRenderError) throw new SchemaExportError(kind, dialect, error.code, error.path);
    if (kind === 'relational_schema') {
      if (error instanceof RelationalNameError || error instanceof RelationalEnumError || error instanceof RelationalRelationshipError) {
        throw new SchemaExportError(kind, dialect, error.code, error.path);
      }
    } else if (error instanceof DocumentRenderError) throw new SchemaExportError(kind, dialect, error.code, error.path);
    // A pure renderer cannot legitimately produce a database safety error.
    // Do not let incidental code/zodError properties enter S5's driver mapping.
    throw new Error('Unexpected schema renderer failure.', { cause: error });
  }
}
