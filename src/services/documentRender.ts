import type { DocumentCollection, DocumentField, DocumentLogicalType } from '../schema/documentSchema.js';
import { GeneratedDocumentSchema } from '../schema/documentSchema.js';

// Frozen MongoDB 8.0/FCV 8.0, unsharded, simple-collation profile. The operator
// selects an empty ordinary database with a valid 1..63 UTF-8-byte name. This
// exporter neither selects a database nor certifies native BSON/command limits.
export const DOCUMENT_COLLECTION_MAX_BYTES = 255 - 63 - 1;

export class DocumentRenderError extends Error {
  constructor(readonly code: 'invalid_schema' | 'invalid_identifier' | 'duplicate_identifier' | 'invalid_reference'
    | 'invalid_enum' | 'unrepresentable_literal', readonly path: readonly (string | number)[]) {
    super('The document schema cannot be exported faithfully.');
    this.name = 'DocumentRenderError';
  }
}

function wellFormed(value: string): boolean {
  for (const scalar of value) {
    const point = scalar.codePointAt(0)!;
    if (point >= 0xd800 && point <= 0xdfff) return false;
  }
  return true;
}

// One conditional mapping for output keys AND reference-target identity lookup.
// It never changes raw field names or their stored/recorded identities.
function fieldMapping(collection: DocumentCollection): (rawName: string) => string {
  const hasLiteralIdentity = collection.fields.some(field => field.name === '_id');
  return rawName => rawName === 'id' && !hasLiteralIdentity ? '_id' : rawName;
}

// Shared pure interpretation for export and editing eligibility; never rename raw keys.
export function documentIdentityField(collection: DocumentCollection): DocumentField | undefined {
  const name = fieldMapping(collection);
  return collection.fields.find(field => name(field.name) === '_id');
}

function validateDocumentExport(collections: DocumentCollection[]): void {
  // Validate shape, but deliberately retain the original raw objects/extensions.
  const shape = GeneratedDocumentSchema.safeParse({ collections });
  if (!shape.success) throw new DocumentRenderError('invalid_schema', shape.error.issues[0].path as (string | number)[]);
  const names = new Set<string>();
  for (let c = 0; c < collections.length; c++) {
    const collection = collections[c], name = collection.collectionName, path = ['collections', c];
    if (!name || !wellFormed(name) || name.includes('\0') || name.includes('$')
      || name.startsWith('system.') || name.includes('.system.') || Buffer.byteLength(name, 'utf8') > DOCUMENT_COLLECTION_MAX_BYTES) {
      throw new DocumentRenderError('invalid_identifier', [...path, 'collectionName']);
    }
    if (names.has(name)) throw new DocumentRenderError('duplicate_identifier', [...path, 'collectionName']);
    names.add(name);
    const rawNames = new Set<string>(), outputNames = new Set<string>(), mappedName = fieldMapping(collection);
    for (let f = 0; f < collection.fields.length; f++) {
      const field = collection.fields[f], fieldPath = [...path, 'fields', f, 'name'];
      if (!field.name || !wellFormed(field.name) || field.name.includes('\0') || field.name.includes('.') || field.name.startsWith('$')) {
        throw new DocumentRenderError('invalid_identifier', fieldPath);
      }
      const outputName = mappedName(field.name);
      if (rawNames.has(field.name) || outputNames.has(outputName)) throw new DocumentRenderError('duplicate_identifier', fieldPath);
      rawNames.add(field.name); outputNames.add(outputName);
    }
  }
  const byEntity = new Map<string, DocumentCollection[]>();
  for (const collection of collections) byEntity.set(collection.entityId, [...(byEntity.get(collection.entityId) ?? []), collection]);
  for (let c = 0; c < collections.length; c++) {
    const collection = collections[c], mappedName = fieldMapping(collection);
    for (let f = 0; f < collection.fields.length; f++) {
      const field = collection.fields[f], path = ['collections', c, 'fields', f];
      // MongoDB cannot store array-valued _id. Otherwise representable legacy
      // custom identities remain exportable; ObjectId-only EDITING is R7.
      if (mappedName(field.name) === '_id' && field.type === 'array') throw new DocumentRenderError('invalid_schema', [...path, 'type']);
      const relation = field.relation;
      if (!relation) continue;
      if (!relation.targetEntityId || !wellFormed(relation.targetEntityId)) throw new DocumentRenderError('invalid_reference', [...path, 'relation', 'targetEntityId']);
      if (relation.kind === 'embed') {
        if (field.type !== 'object' && field.type !== 'array') throw new DocumentRenderError('invalid_reference', [...path, 'relation']);
        // Canonical entity uniqueness needs the R7 editing snapshot. An embed
        // need not have an emitted collection and has no nested shape model.
        continue;
      }
      const targets = byEntity.get(relation.targetEntityId);
      if ((field.type !== 'objectId' && field.type !== 'array') || targets?.length !== 1) {
        throw new DocumentRenderError('invalid_reference', [...path, 'relation']);
      }
      const identity = documentIdentityField(targets[0]);
      if (identity && identity.type !== 'objectId') throw new DocumentRenderError('invalid_reference', [...path, 'relation']);
    }
  }
  for (let c = 0; c < collections.length; c++) for (let f = 0; f < collections[c].fields.length; f++) {
    const field = collections[c].fields[f], path = ['collections', c, 'fields', f, 'enumValues'];
    if (field.type !== 'enum') {
      if (field.enumValues !== null) throw new DocumentRenderError('invalid_enum', path);
      continue;
    }
    if (!field.enumValues?.length) throw new DocumentRenderError('invalid_enum', path);
    const seen = new Set<string>();
    for (let v = 0; v < field.enumValues.length; v++) {
      const value = field.enumValues[v];
      if (!wellFormed(value) || value.includes('\0')) throw new DocumentRenderError('unrepresentable_literal', [...path, v]);
      if (seen.has(value)) throw new DocumentRenderError('invalid_enum', [...path, v]);
      seen.add(value);
    }
  }
}

// Logical type -> MongoDB bsonType. Only one target here (unlike
// relationalRender.ts's three dialects), so this is a straight mapping
// rather than a Record<Dialect, ...>.
const BSON_TYPE: Record<DocumentLogicalType, string> = {
  objectId: 'objectId',
  string: 'string',
  integer: 'int',
  bigint: 'long',
  decimal: 'decimal',
  boolean: 'bool',
  datetime: 'date',
  date: 'date',
  object: 'object',
  array: 'array',
  enum: 'string',
};

type JsonSchemaProperty = Record<string, unknown>;

function fieldToPropertySchema(field: DocumentField): JsonSchemaProperty {
  const property: JsonSchemaProperty = { bsonType: BSON_TYPE[field.type] };

  if (field.type === 'enum') {
    property.enum = field.enumValues;
  }

  if (field.relation) {
    // The validator only constrains bsonType, not the full shape of an
    // embedded document or the collection a reference points into —
    // same "no item-level detail" simplification used for array fields
    // in the API contract renderer, kept here as a comment instead of
    // enforced structure, so the generated validator doesn't have to
    // duplicate every related entity's full field list inline.
    property.description =
      field.relation.kind === 'embed'
        ? `Embeds ${field.relation.targetEntityId} (${field.type === 'array' ? 'array of embedded documents' : 'single embedded document'}) — shape not enforced here.`
        : `References ${field.relation.targetEntityId}'s _id (${field.type === 'array' ? 'array of ObjectIds' : 'single ObjectId'}).`;

    if (field.relation.kind === 'reference' && field.type === 'array') {
      property.items = { bsonType: 'objectId' };
    }
  }

  return property;
}

export function collectionToValidator(collection: DocumentCollection): JsonSchemaProperty {
  const mappedName = fieldMapping(collection);
  // A literal __proto__ is an own data property, never a prototype setter.
  const properties: Record<string, JsonSchemaProperty> = Object.create(null);
  const required: string[] = [];

  for (const field of collection.fields) {
    const key = mappedName(field.name);
    properties[key] = fieldToPropertySchema(field);
    if (field.required) required.push(key);
  }

  return {
    bsonType: 'object',
    ...(required.length > 0 ? { required } : {}),
    properties,
  };
}

export function renderDocumentSchema(collections: DocumentCollection[]): string {
  validateDocumentExport(collections);
  const statements = collections.map((collection) => {
    const validator = { $jsonSchema: collectionToValidator(collection) };
    // JSON text inside a JSON string: executing the exported script calls
    // JSON.parse, not an object initializer with __proto__ setter semantics.
    const stringLiteral = (value: string) => JSON.stringify(value).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    return `db.createCollection(${stringLiteral(collection.collectionName)}, {\n  validator: JSON.parse(${stringLiteral(JSON.stringify(validator))})\n});`;
  });

  return statements.join('\n\n');
}
