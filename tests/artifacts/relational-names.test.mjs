import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { renderRelationalSchema } from '../../src/services/relationalRender.ts';
import {
  allocateConstraintNames, asciiNameKey, constraintSymbol, mysqlEncodedFilename, mysqlNameKey,
  quoteSqlIdentifier, relationalNamePlan, RelationalNameError, sqlTupleKey,
  validateRelationalNames, validateSqlIdentifier, MYSQL_IDENTIFIER_PROVENANCE,
} from '../../src/services/relationalNames.ts';
import { MYSQL_IDENTIFIER_DATA } from '../../src/services/reference/mysql-8.4.0-identifiers.ts';
import { extractIdentifierReference, SOURCE_SHA256 } from '../../scripts/extract-mysql-identifier-reference.mjs';

const fixture = JSON.parse(readFileSync(new URL('../fixtures/relational-r1.json', import.meta.url), 'utf8'));
const hash = value => createHash('sha256').update(value, 'utf8').digest('hex');
const code = expected => error => error instanceof RelationalNameError && error.code === expected;
const col = (name = 'id', extra = {}) => ({ name, type: 'uuid', nullable: false, primaryKey: true, references: null, enumValues: null, ...extra });
const table = (tableName, columns = [col()], entityId = tableName) => ({ tableName, columns, entityId });
const fixedDigest = () => 'a'.repeat(64);
const dialects = ['postgres', 'mysql', 'sqlite'];

test('pinned reference source and full extracted data checksums are fixed, not runtime Unicode data', () => {
  assert.equal(MYSQL_IDENTIFIER_PROVENANCE.version, 'mysql-8.4.0');
  assert.equal(SOURCE_SHA256, '0804d0c588d2615b4ac451d32fb772d3726950327da460405310cd85c364d2f6');
  assert.equal(MYSQL_IDENTIFIER_PROVENANCE.sourceSha256, SOURCE_SHA256);
  assert.equal(hash(JSON.stringify(MYSQL_IDENTIFIER_DATA)), 'bbbeadc0b0e689c578d51c62caba5d4dad39ebd75751cef6a3f971720bd5ca9a');
  assert.equal(MYSQL_IDENTIFIER_PROVENANCE.dataSha256, hash(JSON.stringify(MYSQL_IDENTIFIER_DATA)));
  assert.equal(MYSQL_IDENTIFIER_DATA.lower.length, 696);
  assert.equal(MYSQL_IDENTIFIER_DATA.filenames.length, 1510);
  for (const entries of Object.values(MYSQL_IDENTIFIER_DATA)) {
    assert.equal(new Set(entries.map(([point]) => point)).size, entries.length);
    for (let i = 1; i < entries.length; i++) assert.ok(entries[i - 1][0] < entries[i][0]);
  }
  assert.throws(() => extractIdentifierReference(Buffer.from('different source')), /Unexpected MySQL reference bytes/);
});

for (const vector of fixture.caseVectors) test(`pinned comparison: ${JSON.stringify([vector.left, vector.right])}`, () => {
  assert.equal(mysqlNameKey(vector.left) === mysqlNameKey(vector.right), vector.collides);
  if (vector.left !== vector.right) {
    const tables = [table(vector.left), table(vector.right)];
    if (vector.collides) assert.throws(() => validateRelationalNames(tables), code('duplicate_identifier'));
    else assert.doesNotThrow(() => validateRelationalNames(tables));
  }
});

for (const vector of fixture.filenameVectors) test(`exact filename reference: ${JSON.stringify(vector.name)}`, () => {
  assert.equal(mysqlEncodedFilename(vector.name), vector.encoded);
});

test('name predicate follows UTF-8 bytes, BMP scalars and exact whitespace exclusions', () => {
  for (const name of ['select', 'a.b', 'a b', 'a"b', 'a`b', 'a\nb', 'a\u00a0', '中'.repeat(21), 'é'.repeat(31) + 'a']) {
    assert.doesNotThrow(() => validateSqlIdentifier(name, 'table'));
  }
  for (const name of ['', 'a'.repeat(64), 'é'.repeat(32), '😀', '\ud800', '\udfff', 'a\0b', ...['\t','\n','\v','\f','\r',' '].map(c => 'a' + c)]) {
    for (const scope of ['table', 'column']) assert.throws(() => validateSqlIdentifier(name, scope), code('invalid_identifier'));
  }
  assert.throws(() => validateSqlIdentifier('SQLiTe_internal', 'table'), code('invalid_identifier'));
  assert.doesNotThrow(() => validateSqlIdentifier('sqlite_internal', 'column'));
  assert.equal(asciiNameKey('É.AZ'), 'É.az');
});

test('encoded basename limits account for native expansion, not a broad-range approximation', () => {
  const boundary = '?'.repeat(50) + 'a';
  assert.equal(mysqlEncodedFilename(boundary).length + 4, 255);
  assert.doesNotThrow(() => validateSqlIdentifier(boundary, 'table'));
  assert.throws(() => validateSqlIdentifier(boundary + 'b', 'table'), code('invalid_identifier'));
  assert.throws(() => validateSqlIdentifier('?'.repeat(63), 'table'), code('invalid_identifier'));
  assert.doesNotThrow(() => validateSqlIdentifier('?'.repeat(63), 'column'));
  assert.doesNotThrow(() => validateSqlIdentifier('a'.repeat(63), 'table'));
  assert.equal(mysqlEncodedFilename('\u24b0'), '@24b0'); // zero slot inside a listed range
  assert.equal(mysqlEncodedFilename('×'), '@00d7'); // another lookup hole
});

test('duplicates are scoped correctly; SQL policy never constrains opaque entityId keys', () => {
  for (const names of [['same','same'], ['Users','users']]) {
    assert.throws(() => validateRelationalNames(names.map(n => table(n))), code('duplicate_identifier'));
    assert.throws(() => validateRelationalNames([table('users', names.map(n => col(n)))]), code('duplicate_identifier'));
  }
  assert.doesNotThrow(() => validateRelationalNames([table('a', [col()], '😀'.repeat(200)), table('b', [col()], 'opaque.join')]));
  const source = readFileSync(new URL('../../src/services/relationalNames.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\.(?:toLowerCase|toLocaleLowerCase|localeCompare|normalize)\s*\(|Intl\.Collator/);
});

for (const dialect of dialects) test(`${dialect}: embedded delimiters, punctuation and injection-looking names stay literal`, () => {
  const parent = 'p."`; -- DROP TABLE x', field = 'key."`', child = 'c."`';
  const data = [table(parent, [col(field)]), table(child, [col(), col('ref."`', { primaryKey: false, references: { table: parent, column: field } })])];
  const before = structuredClone(data), sql = renderRelationalSchema(data, dialect);
  const q = name => dialect === 'mysql' ? '`' + name.replaceAll('`', '``') + '`' : '"' + name.replaceAll('"', '""') + '"';
  assert.equal(quoteSqlIdentifier(field, dialect), q(field));
  assert.ok(sql.includes(`CREATE TABLE ${q(parent)}`));
  assert.ok(sql.includes(`REFERENCES ${q(parent)} (${q(field)})`));
  assert.ok(sql.includes(`FOREIGN KEY (${q('ref."`')})`));
  assert.deepEqual(data, before);
});

test('reference binding uses exact raw names and never case-folds or parses dot qualifiers', () => {
  const parent = table('A.B', [col('C.D')]), child = table('child', [col('fk', { references: { table: 'A.B', column: 'C.D' } })]);
  assert.doesNotThrow(() => validateRelationalNames([child, parent]));
  for (const reference of [{table:'a.b',column:'C.D'}, {table:'A.B',column:'c.d'}, {table:'A',column:'B.C.D'}]) {
    assert.throws(() => validateRelationalNames([parent, table('child', [col('fk', {references:reference})])]), code('invalid_reference'));
  }
});

test('all symbols hash exact JSON tuples, ordered PK members and ordered enum labels', () => {
  for (const [prefix, tuple] of [
    ['pk', ['pk','a.b',['c','d']]], ['fk',['fk','a','b.c','d','e']],
    ['ck',['ck_enum','a','status',['z','a']]], ['ix',['ix_fk','a','b']],
  ]) assert.equal(constraintSymbol(tuple), `mappr_${prefix}_` + hash(JSON.stringify(tuple)).slice(0,24));
  assert.notEqual(constraintSymbol(['pk','a',['b','c']]), constraintSymbol(['pk','a',['c','b']]));
  assert.notEqual(constraintSymbol(['fk','a.b','c','x','id']), constraintSymbol(['fk','a','b.c','x','id']));
  assert.notEqual(constraintSymbol(['pk','a_b',['c']]), constraintSymbol(['pk','a',['b_c']]));
});

test('forced digest collisions resolve in stable tuple order with base-36 suffixes', () => {
  const tuples = Array.from({length:40}, (_, i) => ['pk', 't' + String(i).padStart(2,'0'), ['id']]);
  const forward = allocateConstraintNames(tuples, [], fixedDigest), reverse = allocateConstraintNames([...tuples].reverse(), [], fixedDigest);
  assert.deepEqual([...forward], [...reverse]);
  assert.equal(new Set(forward.values()).size, 40);
  assert.equal(forward.get(sqlTupleKey(tuples[0])), 'mappr_pk_' + 'a'.repeat(24));
  assert.equal(forward.get(sqlTupleKey(tuples[36])), 'mappr_pk_' + 'a'.repeat(24) + '_10');
  assert.ok([...forward.values()].every(n => Buffer.byteLength(n) <= 63));
});

test('allocator reserves table names and the shared generated/index namespace case-insensitively', () => {
  for (const tuple of [['pk','t',['id']], ['fk','t','f','p','id'], ['ck_enum','t','f',['a']], ['ix_fk','t','f']]) {
    const base = constraintSymbol(tuple, fixedDigest), reserved = base.replace(/[a-z]/g, c => String.fromCharCode(c.charCodeAt(0) - 32));
    const names = allocateConstraintNames([tuple], [reserved, base + '_1'], fixedDigest);
    assert.equal(names.get(sqlTupleKey(tuple)), base + '_2');
  }
  const tuple = ['pk','parent',['id']], occupied = constraintSymbol(tuple);
  const data = [table('parent'), table(occupied, [])], name = relationalNamePlan(data)(tuple);
  assert.equal(name, occupied + '_1');
  assert.ok(renderRelationalSchema(data, 'postgres').includes(`CONSTRAINT "${name}" PRIMARY KEY`));
});

test('the generated-symbol bound fails closed without truncation', () => {
  const tuple = ['pk','t',['id']];
  assert.equal(constraintSymbol(tuple, fixedDigest, 36n ** 28n).length, 63);
  assert.throws(() => constraintSymbol(tuple, fixedDigest, 36n ** 29n), code('constraint_name_exhausted'));
});

for (const dialect of dialects) test(`${dialect}: normal generated-join shape, named constraints, preserved enum semantics and deterministic traversal`, () => {
  const data = structuredClone(fixture.tables), original = structuredClone(data);
  data[0].columns[1].privateExtension = { arrays: [2,1], value: 'unchanged' };
  const before = structuredClone(data), sql = renderRelationalSchema(data, dialect), names = relationalNamePlan(data);
  const q = value => quoteSqlIdentifier(value, dialect);
  assert.equal(sql, renderRelationalSchema([...data].reverse(), dialect));
  assert.deepEqual(data, before);
  assert.deepEqual(original, fixture.tables);
  assert.equal((sql.match(/CREATE TABLE /g) ?? []).length, 3);
  assert.equal((sql.match(/PRIMARY KEY /g) ?? []).length, 3);
  assert.equal((sql.match(/FOREIGN KEY /g) ?? []).length, 2);
  assert.equal((sql.match(/ CHECK /g) ?? []).length, 1);
  assert.ok(sql.includes(`PRIMARY KEY (${q('user_id')}, ${q('project_id')})`));
  const operands = ['active',"it's pending"].map(value => {
    const hex = Buffer.from(value,'utf8').toString('hex');
    return dialect === 'postgres' ? `pg_catalog.decode('${hex}','hex')` : `X'${hex}'`;
  });
  const columnBytes = dialect === 'postgres' ? `pg_catalog.convert_to(${q('status')},'UTF8')`
    : `CAST(${q('status')} AS ${dialect === 'mysql' ? 'BINARY' : 'BLOB'})`;
  assert.ok(sql.includes(`CONSTRAINT ${q(names(['ck_enum','users','status',['active',"it's pending"]]))} CHECK (${columnBytes} IN (${operands.join(', ')}))`));
  const index = names(['ix_fk','users_projects','project_id']);
  if (dialect === 'mysql') {
    assert.ok(sql.includes(`INDEX ${q(index)} (${q('project_id')})`));
    assert.equal((sql.match(/  INDEX /g) ?? []).length, 1);
    assert.doesNotMatch(sql, /CONSTRAINT `mappr_pk_/); // native PRIMARY
  } else {
    assert.doesNotMatch(sql, /  INDEX /);
    assert.ok(sql.includes(`CONSTRAINT ${q(names(['pk','users_projects',['user_id','project_id']]))} PRIMARY KEY`));
  }
  assert.equal(renderRelationalSchema([], dialect), '');
});

test('R1 tuple keys retain dotted-name identity after R2 preserves cyclic relationships', () => {
  const data = [table('a.b',[col(),col('c',{primaryKey:false,references:{table:'x',column:'id'}})]),
    table('x',[col(),col('peer',{primaryKey:false,references:{table:'a.b',column:'id'}})]),
    table('a',[col(),col('b.c',{primaryKey:false,references:{table:'x',column:'id'}})])];
  const sql = renderRelationalSchema(data, 'postgres');
  assert.ok(sql.includes('FOREIGN KEY ("b.c") REFERENCES "x" ("id")'));
  assert.equal((sql.match(/FOREIGN KEY /g) ?? []).length, 3);
  assert.equal((sql.match(/ALTER TABLE /g) ?? []).length, 2);
  assert.doesNotMatch(sql, /omitted|-- NOTE/);
});

test('cyclic CREATE and ALTER statements keep newline-containing identifiers inside their quoted names', () => {
  const name = 'a\nDROP TABLE x;--', data = [table(name,[col(),col('peer',{primaryKey:false,references:{table:'b',column:'id'}})]),
    table('b',[col(),col('peer',{primaryKey:false,references:{table:name,column:'id'}})])];
  const sql = renderRelationalSchema(data, 'postgres');
  assert.doesNotMatch(sql, /-- NOTE:/);
  assert.ok(sql.includes('CREATE TABLE ' + quoteSqlIdentifier(name,'postgres')));
  assert.ok(sql.includes('ALTER TABLE ' + quoteSqlIdentifier(name,'postgres') + ' ADD CONSTRAINT '));
  assert.equal((sql.match(/FOREIGN KEY /g) ?? []).length, 2);
});
