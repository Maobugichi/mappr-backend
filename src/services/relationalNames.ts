import { createHash } from 'node:crypto';
import type { RelationalTable } from '../schema/relationalSchema.js';
import { MYSQL_IDENTIFIER_DATA, MYSQL_IDENTIFIER_PROVENANCE } from './reference/mysql-8.4.0-identifiers.js';

// Pure R1 helpers. No admission policy, HTTP error mapping or database access.
export type SqlNameCode = 'invalid_identifier' | 'duplicate_identifier' | 'invalid_reference' | 'constraint_name_exhausted';
export class RelationalNameError extends Error {
  constructor(readonly code: SqlNameCode, readonly path: readonly (string | number)[] = []) {
    super('The relational schema does not satisfy the frozen SQL naming profile.');
    this.name = 'RelationalNameError';
  }
}
const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
if (sha256(JSON.stringify(MYSQL_IDENTIFIER_DATA)) !== MYSQL_IDENTIFIER_PROVENANCE.dataSha256) {
  throw new Error('Pinned SQL naming reference checksum mismatch.');
}
const lower = new Map(MYSQL_IDENTIFIER_DATA.lower);
const filenameCodes = new Map(MYSQL_IDENTIFIER_DATA.filenames);
export { MYSQL_IDENTIFIER_PROVENANCE };

export const codeUnitCompare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
export const sqlTupleKey = (tuple: readonly unknown[]) => JSON.stringify(tuple);
export const asciiNameKey = (name: string) => Array.from(name, c => {
  const n = c.codePointAt(0)!;
  return n >= 65 && n <= 90 ? String.fromCharCode(n + 32) : c;
}).join('');

function assertIdentifierText(name: string, path: readonly (string | number)[] = []): void {
  if (typeof name !== 'string' || name.length === 0 || Buffer.byteLength(name, 'utf8') > 63
    || /[\u0009-\u000d\u0020]$/.test(name)) throw new RelationalNameError('invalid_identifier', path);
  for (const c of name) {
    const n = c.codePointAt(0)!;
    if (n === 0 || n > 0xffff || (n >= 0xd800 && n <= 0xdfff)) throw new RelationalNameError('invalid_identifier', path);
  }
}

export function mysqlNameKey(name: string): string {
  assertIdentifierText(name);
  // One mapping per original scalar; never locale casing, sorting weights or NFC.
  return Array.from(name, c => String.fromCharCode(lower.get(c.charCodeAt(0)) ?? c.charCodeAt(0))).join('');
}

export function mysqlEncodedFilename(name: string): string {
  assertIdentifierText(name);
  let encoded = '';
  for (const c of name) {
    const point = c.charCodeAt(0), code = filenameCodes.get(point);
    if (/^[A-Za-z0-9_]$/.test(c)) encoded += c;
    else if (code !== undefined) encoded += '@' + String.fromCharCode(Math.floor(code / 80) + 0x30, code % 80 + 0x30);
    else encoded += '@' + point.toString(16).padStart(4, '0');
  }
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(asciiNameKey(encoded))) encoded += '@@@';
  return encoded;
}

export function validateSqlIdentifier(name: string, scope: 'table' | 'column', path: readonly (string | number)[] = []): void {
  assertIdentifierText(name, path);
  if (scope === 'table' && (asciiNameKey(name).startsWith('sqlite_')
    || Buffer.byteLength(mysqlEncodedFilename(name), 'ascii') + 4 > 255)) throw new RelationalNameError('invalid_identifier', path);
}

export function quoteSqlIdentifier(name: string, dialect: 'postgres' | 'mysql' | 'sqlite'): string {
  // All callers validate scope beforehand; escaping is deliberately not normalization.
  return dialect === 'mysql' ? '`' + name.replace(/`/g, '``') + '`' : '"' + name.replace(/"/g, '""') + '"';
}

export function validateRelationalNames(tables: readonly RelationalTable[]): void {
  const tableKeys = new Set<string>(), tableAscii = new Set<string>();
  const byName = new Map<string, Set<string>>();
  for (let t = 0; t < tables.length; t++) {
    const table = tables[t], path = ['tables', t, 'tableName'];
    validateSqlIdentifier(table.tableName, 'table', path);
    const key = mysqlNameKey(table.tableName), ascii = asciiNameKey(table.tableName);
    if (tableKeys.has(key) || tableAscii.has(ascii)) throw new RelationalNameError('duplicate_identifier', path);
    tableKeys.add(key); tableAscii.add(ascii);
    const columnKeys = new Set<string>(), columnAscii = new Set<string>(), names = new Set<string>();
    for (let c = 0; c < table.columns.length; c++) {
      const column = table.columns[c], columnPath = ['tables', t, 'columns', c, 'name'];
      validateSqlIdentifier(column.name, 'column', columnPath);
      const columnKey = mysqlNameKey(column.name), asciiKey = asciiNameKey(column.name);
      if (columnKeys.has(columnKey) || columnAscii.has(asciiKey)) throw new RelationalNameError('duplicate_identifier', columnPath);
      columnKeys.add(columnKey); columnAscii.add(asciiKey); names.add(column.name);
    }
    byName.set(table.tableName, names);
  }
  for (let t = 0; t < tables.length; t++) {
    for (let c = 0; c < tables[t].columns.length; c++) {
      const reference = tables[t].columns[c].references;
      if (!reference) continue;
      const path = ['tables', t, 'columns', c, 'references'];
      validateSqlIdentifier(reference.table, 'table', [...path, 'table']);
      validateSqlIdentifier(reference.column, 'column', [...path, 'column']);
      if (!byName.get(reference.table)?.has(reference.column)) throw new RelationalNameError('invalid_reference', path);
    }
  }
}

export type ConstraintTuple = readonly ['pk', string, readonly string[]]
  | readonly ['fk', string, string, string, string]
  | readonly ['ck_enum', string, string, readonly string[]]
  | readonly ['ix_fk', string, string];
const prefixes = { pk: 'mappr_pk_', fk: 'mappr_fk_', ck_enum: 'mappr_ck_', ix_fk: 'mappr_ix_' } as const;

// Exposed as a pure helper for forced-collision regression tests, not an HTTP input.
export function constraintSymbol(tuple: ConstraintTuple, digest = sha256, suffix = 0n): string {
  const hash = digest(sqlTupleKey(tuple));
  if (!/^[a-f0-9]{64}$/.test(hash) || suffix < 0n) throw new Error('Invalid internal constraint allocator input.');
  const name = prefixes[tuple[0]] + hash.slice(0, 24) + (suffix === 0n ? '' : '_' + suffix.toString(36));
  if (Buffer.byteLength(name, 'ascii') > 63) throw new RelationalNameError('constraint_name_exhausted');
  return name;
}

export function allocateConstraintNames(tuples: readonly ConstraintTuple[], tableNames: readonly string[], digest = sha256): Map<string, string> {
  const reserved = new Set(tableNames.map(mysqlNameKey));
  const reservedAscii = new Set(tableNames.map(asciiNameKey));
  const unique = new Map(tuples.map(tuple => [sqlTupleKey(tuple), tuple]));
  const allocated = new Map<string, string>();
  for (const identity of [...unique.keys()].sort(codeUnitCompare)) {
    const tuple = unique.get(identity)!;
    let suffix = 0n, candidate = constraintSymbol(tuple, digest, suffix);
    while (reserved.has(mysqlNameKey(candidate)) || reservedAscii.has(asciiNameKey(candidate))) {
      candidate = constraintSymbol(tuple, digest, ++suffix);
    }
    reserved.add(mysqlNameKey(candidate)); reservedAscii.add(asciiNameKey(candidate));
    allocated.set(identity, candidate);
  }
  return allocated;
}

export function relationalNamePlan(tables: readonly RelationalTable[]) {
  const tuples: ConstraintTuple[] = [];
  for (const table of tables) {
    const primary = table.columns.filter(c => c.primaryKey).map(c => c.name);
    if (primary.length) tuples.push(['pk', table.tableName, primary]);
    for (const column of table.columns) {
      if (column.type === 'enum' && column.enumValues?.length) tuples.push(['ck_enum', table.tableName, column.name, column.enumValues]);
      if (column.references) {
        tuples.push(['fk', table.tableName, column.name, column.references.table, column.references.column]);
        if (primary[0] !== column.name) tuples.push(['ix_fk', table.tableName, column.name]);
      }
    }
  }
  const names = allocateConstraintNames(tuples, tables.map(t => t.tableName));
  return (tuple: ConstraintTuple): string => {
    const name = names.get(sqlTupleKey(tuple));
    if (!name) throw new Error('Missing internal SQL name allocation.');
    return name;
  };
}
