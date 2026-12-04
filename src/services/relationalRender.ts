import type { LogicalType, RelationalColumn, RelationalTable } from '../schema/relationalSchema.js';
import { codeUnitCompare, quoteSqlIdentifier as quoteIdentifier, relationalNamePlan, sqlTupleKey, validateRelationalNames } from './relationalNames.js';
import { RelationalEnumError, renderSqlEnumPredicate, validateSqlEnumColumns, validateSqlEnumDomain } from './relationalEnums.js';

export const RELATIONAL_DIALECTS = ['postgres', 'mysql', 'sqlite'] as const;
export type RelationalDialect = (typeof RELATIONAL_DIALECTS)[number];

// Logical type -> dialect SQL type. Enum columns are rendered as a
// plain string type plus a CHECK constraint in every dialect, rather
// than Postgres's native CREATE TYPE ... AS ENUM or MySQL's native
// ENUM(...) column type — one rendering path for all three, and it
// also sidesteps CREATE TYPE statement ordering entirely. Decimal
// precision/scale and string length aren't part of the logical type
// (the AI isn't asked for them), so sizes below are reasonable
// defaults, not generated values.
const TYPE_MAP: Record<RelationalDialect, Record<LogicalType, string>> = {
  postgres: {
    uuid: 'uuid',
    string: 'varchar(255)',
    text: 'text',
    integer: 'integer',
    bigint: 'bigint',
    decimal: 'numeric(12,2)',
    boolean: 'boolean',
    datetime: 'timestamptz',
    date: 'date',
    json: 'jsonb',
    enum: 'varchar(255)',
  },
  mysql: {
    uuid: 'char(36)',
    string: 'varchar(255)',
    text: 'text',
    integer: 'int',
    bigint: 'bigint',
    decimal: 'decimal(12,2)',
    boolean: 'boolean',
    datetime: 'datetime',
    date: 'date',
    json: 'json',
    enum: 'varchar(255)',
  },
  sqlite: {
    // SQLite has storage classes, not fixed column types — these are
    // the type affinities that make it store/compare values sanely.
    uuid: 'text',
    string: 'text',
    text: 'text',
    integer: 'integer',
    bigint: 'integer',
    decimal: 'numeric',
    boolean: 'integer',
    datetime: 'text',
    date: 'text',
    json: 'text',
    enum: 'text',
  },
};

function renderColumnDefinition(column: RelationalColumn, dialect: RelationalDialect, checkName?: string): string {
  const parts = [quoteIdentifier(column.name, dialect), TYPE_MAP[dialect][column.type]];
  if (dialect === 'mysql' && column.type === 'enum') {
    parts.push('CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin');
  }

  // A primary-key column is NOT NULL by definition — enforced here
  // regardless of the stored `nullable` value, in case the AI's output
  // disagreed with itself.
  if (!column.nullable || column.primaryKey) {
    parts.push('NOT NULL');
  }

  if (column.type === 'enum') {
    parts.push(`CONSTRAINT ${quoteIdentifier(checkName!, dialect)} CHECK (${renderSqlEnumPredicate(column.name, column.enumValues!, dialect)})`);
  }

  return parts.join(' ');
}

export class RelationalRelationshipError extends Error {
  constructor(readonly code: 'invalid_reference' | 'unsupported_composite_reference' | 'unsupported_key_type',
    readonly path: readonly (string | number)[]) {
    super('The relational schema contains an unsupported foreign-key declaration.');
    this.name = 'RelationalRelationshipError';
  }
}
const scalarKeyTypes = new Set<LogicalType>(['uuid', 'string', 'integer', 'bigint', 'decimal', 'boolean', 'datetime', 'date', 'enum']);

// Relationship compatibility only: no editing lifecycle, key-capacity guarantee
// or inference from extension metadata. References precede standalone enums in
// the frozen preflight order; incompatible reference domains keep their error.
function validateReferences(tables: readonly RelationalTable[]): void {
  const targets = new Map(tables.map(table => [table.tableName, {
    columns: new Map(table.columns.map(column => [column.name, column])),
    primary: table.columns.filter(column => column.primaryKey),
  }]));
  const enumDomain = (column: RelationalColumn): Set<string> | null => {
    try { return new Set(validateSqlEnumDomain(column.enumValues)); }
    catch (error) { if (error instanceof RelationalEnumError) return null; throw error; }
  };
  for (let t = 0; t < tables.length; t++) {
    const table = tables[t];
    for (let c = 0; c < table.columns.length; c++) {
      const column = table.columns[c], ref = column.references;
      if (!ref) continue;
      const path = ['tables', t, 'columns', c, 'references'];
      const target = targets.get(ref.table), targetColumn = target?.columns.get(ref.column);
      if (!target || !targetColumn || (ref.table === table.tableName && ref.column === column.name)) {
        throw new RelationalRelationshipError('invalid_reference', path);
      }
      if (target.primary.length > 1) throw new RelationalRelationshipError('unsupported_composite_reference', path);
      if (target.primary.length !== 1 || target.primary[0].name !== ref.column || column.type !== targetColumn.type) {
        throw new RelationalRelationshipError('invalid_reference', path);
      }
      if (!scalarKeyTypes.has(column.type)) throw new RelationalRelationshipError('unsupported_key_type', path);
      if (column.type === 'enum') {
        const sourceDomain = enumDomain(column), targetDomain = enumDomain(targetColumn);
        if (!sourceDomain || !targetDomain || sourceDomain.size !== targetDomain.size
          || [...sourceDomain].some(value => !targetDomain.has(value))) throw new RelationalRelationshipError('invalid_reference', path);
      }
    }
  }
}

// Cross-table dependencies determine component creation order. Valid same-table
// references remain inline and never create multitable graph cycles.
function dependencyEdges(tables: RelationalTable[]): Map<string, Set<string>> {
  const names = new Set(tables.map((t) => t.tableName));
  const edges = new Map<string, Set<string>>(tables.map((t) => [t.tableName, new Set<string>()]));
  for (const table of tables) {
    for (const column of table.columns) {
      const ref = column.references?.table;
      if (ref && ref !== table.tableName && names.has(ref)) {
        edges.get(table.tableName)!.add(ref);
      }
    }
  }
  return edges;
}

// Tarjan's SCC algorithm. A strongly-connected component with more than
// one table is a genuine reference cycle. This matters because a naive
// "topological sort, whatever's left over is cyclic" approach (an
// earlier version of this function) incorrectly also flags tables that
// merely depend on something inside a cycle — e.g. an `orders` table
// that only points at `users` would get swept in by that approach even
// though `orders` itself isn't part of any cycle. SCCs identify exactly
// the tables genuinely involved in a cycle, and nothing else.
function stronglyConnectedComponents(edges: Map<string, Set<string>>): string[][] {
  let index = 0;
  const indices = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const components: string[][] = [];

  function strongConnect(v: string) {
    indices.set(v, index);
    lowlink.set(v, index);
    index += 1;
    stack.push(v);
    onStack.add(v);

    for (const w of edges.get(v) ?? []) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(w)!));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const component: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        component.push(w);
      } while (w !== v);
      components.push(component);
    }
  }

  for (const v of edges.keys()) {
    if (!indices.has(v)) strongConnect(v);
  }

  return components;
}

// Topologically order the SCC condensation graph, not a union of cyclic tables.
// The returned tuples defer only non-self edges inside the SAME multitable SCC.
function resolveCreateOrder(
  tables: RelationalTable[]
): { ordered: RelationalTable[]; deferredReferences: Set<string> } {
  const byName = new Map(tables.map((t) => [t.tableName, t]));
  const edges = dependencyEdges(tables);

  const components = stronglyConnectedComponents(edges).map(component => component.sort(codeUnitCompare));
  const membership = new Map<string, number>();
  components.forEach((component, id) => component.forEach(name => membership.set(name, id)));
  const dependencies = components.map(() => new Set<number>());
  const dependents = components.map(() => new Set<number>());
  for (const [name, refs] of edges) {
    const source = membership.get(name)!;
    for (const ref of refs) {
      const target = membership.get(ref)!;
      if (source !== target) { dependencies[source].add(target); dependents[target].add(source); }
    }
  }
  const byComponentName = (a: number, b: number) => codeUnitCompare(components[a][0], components[b][0]);
  const queue = components.map((_, id) => id).filter(id => dependencies[id].size === 0).sort(byComponentName);
  const ordered: RelationalTable[] = [];
  while (queue.length > 0) {
    const id = queue.shift()!;
    ordered.push(...components[id].map(name => byName.get(name)!));
    for (const dependent of dependents[id]) {
      dependencies[dependent].delete(id);
      if (dependencies[dependent].size === 0) queue.push(dependent);
    }
    queue.sort(byComponentName);
  }
  if (ordered.length !== tables.length) throw new Error('Incomplete internal SQL component ordering.');
  const deferredReferences = new Set<string>();
  for (const table of tables) for (const column of table.columns) {
    const ref = column.references?.table;
    if (ref && ref !== table.tableName && membership.get(ref) === membership.get(table.tableName)) {
      deferredReferences.add(sqlTupleKey([table.tableName, column.name]));
    }
  }
  return { ordered, deferredReferences };
}

function foreignKeyClause(table: RelationalTable, column: RelationalColumn, dialect: RelationalDialect,
  name: ReturnType<typeof relationalNamePlan>): string {
  const ref = column.references!;
  return `CONSTRAINT ${quoteIdentifier(name(['fk', table.tableName, column.name, ref.table, ref.column]), dialect)} FOREIGN KEY (${quoteIdentifier(column.name, dialect)}) REFERENCES ${quoteIdentifier(ref.table, dialect)} (${quoteIdentifier(ref.column, dialect)})`;
}

function renderCreateTable(
  table: RelationalTable,
  dialect: RelationalDialect,
  // PostgreSQL/MySQL cycle-internal FKs are emitted in the trailing ALTER phase.
  deferredReferences: Set<string>,
  name: ReturnType<typeof relationalNamePlan>
): string {
  const lines = table.columns.map((c) => '  ' + renderColumnDefinition(c, dialect,
    c.type === 'enum' ? name(['ck_enum', table.tableName, c.name, c.enumValues!]) : undefined));

  const primaryKeyColumns = table.columns.filter((c) => c.primaryKey).map((c) => c.name);
  if (primaryKeyColumns.length > 0) {
    const cols = primaryKeyColumns.map((name) => quoteIdentifier(name, dialect)).join(', ');
    const symbol = dialect === 'mysql' ? '' : `CONSTRAINT ${quoteIdentifier(name(['pk', table.tableName, primaryKeyColumns]), dialect)} `;
    lines.push(`  ${symbol}PRIMARY KEY (${cols})`);
  }

  for (const column of table.columns) {
    if (!column.references) continue;
    if (dialect === 'mysql' && primaryKeyColumns[0] !== column.name) {
      lines.push(`  INDEX ${quoteIdentifier(name(['ix_fk', table.tableName, column.name]), dialect)} (${quoteIdentifier(column.name, dialect)})`);
    }
    if (dialect !== 'sqlite' && deferredReferences.has(sqlTupleKey([table.tableName, column.name]))) continue;
    lines.push('  ' + foreignKeyClause(table, column, dialect, name));
  }

  // Explicit frozen MySQL profile: ordinary text inherits this collation too.
  // No database/session configuration or stored schema values are changed.
  const options = dialect === 'mysql'
    ? ' ENGINE=InnoDB ROW_FORMAT=DYNAMIC DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_bin' : '';
  return `CREATE TABLE ${quoteIdentifier(table.tableName, dialect)} (\n${lines.join(',\n')}\n)${options};`;
}

export function renderRelationalSchema(tables: RelationalTable[], dialect: RelationalDialect): string {
  validateRelationalNames(tables);
  validateReferences(tables);
  validateSqlEnumColumns(tables);
  const name = relationalNamePlan(tables);
  // Stable export traversal; never reorder canonical columns/PK members or mutate input.
  const traversal = [...tables].sort((a, b) => codeUnitCompare(a.tableName, b.tableName));
  const { ordered, deferredReferences } = resolveCreateOrder(traversal);
  const statements = ordered.map((table) => renderCreateTable(table, dialect, deferredReferences, name));
  if (dialect !== 'sqlite') for (const table of ordered) for (const column of table.columns) {
    if (column.references && deferredReferences.has(sqlTupleKey([table.tableName, column.name]))) {
      statements.push(`ALTER TABLE ${quoteIdentifier(table.tableName, dialect)} ADD ${foreignKeyClause(table, column, dialect, name)};`);
    }
  }
  return statements.join('\n\n');
}
