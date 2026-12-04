import type { RelationalTable } from '../schema/relationalSchema.js';
import type { RelationalDialect } from './relationalRender.js';
import { quoteSqlIdentifier } from './relationalNames.js';

// Internal renderer errors only. Public typed export errors belong to R5.
export class RelationalEnumError extends Error {
  constructor(readonly code: 'invalid_schema' | 'invalid_enum' | 'unrepresentable_literal',
    readonly path: readonly (string | number)[]) {
    super('The relational schema contains an unsupported enum declaration.');
    this.name = 'RelationalEnumError';
  }
}

export function validateSqlEnumDomain(values: unknown, path: readonly (string | number)[] = []): readonly string[] {
  if (values === null || (Array.isArray(values) && values.length === 0)) {
    throw new RelationalEnumError('invalid_enum', path);
  }
  if (!Array.isArray(values)) throw new RelationalEnumError('invalid_schema', path);
  const seen = new Set<string>();
  for (let i = 0; i < values.length; i++) {
    const value: unknown = values[i], itemPath = [...path, i];
    if (typeof value !== 'string') throw new RelationalEnumError('invalid_schema', itemPath);
    let scalars = 0;
    for (const scalar of value) {
      const point = scalar.codePointAt(0)!;
      // for-of combines valid surrogate pairs but leaves lone surrogates intact.
      if (point === 0 || (point >= 0xd800 && point <= 0xdfff)) {
        throw new RelationalEnumError('unrepresentable_literal', itemPath);
      }
      scalars++;
    }
    if (scalars > 255 || seen.has(value)) throw new RelationalEnumError('invalid_enum', itemPath);
    seen.add(value);
  }
  return values;
}

export function validateSqlEnumColumns(tables: readonly RelationalTable[]): void {
  tables.forEach((table, t) => table.columns.forEach((column, c) => {
    const path = ['tables', t, 'columns', c, 'enumValues'];
    if (column.type === 'enum') validateSqlEnumDomain(column.enumValues, path);
    else if (column.enumValues !== null) {
      throw new RelationalEnumError(column.enumValues === undefined ? 'invalid_schema' : 'invalid_enum', path);
    }
  }));
}

// The exported text requires the frozen UTF-8 engine/client profile. Hex operands
// contain only validated UTF-8 bytes: no label becomes SQL source or inherits a
// collation. Storage remains text/varchar; NULL retains SQL CHECK UNKNOWN.
export function renderSqlEnumPredicate(columnName: string, values: readonly string[], dialect: RelationalDialect): string {
  const column = quoteSqlIdentifier(columnName, dialect);
  const labels = values.map(value => {
    const hex = Buffer.from(value, 'utf8').toString('hex');
    return dialect === 'postgres' ? `pg_catalog.decode('${hex}','hex')` : `X'${hex}'`;
  });
  const bytes = dialect === 'postgres' ? `pg_catalog.convert_to(${column},'UTF8')`
    : `CAST(${column} AS ${dialect === 'mysql' ? 'BINARY' : 'BLOB'})`;
  return `${bytes} IN (${labels.join(', ')})`;
}
