import { isDeepStrictEqual } from 'node:util';

// Scoped to generated DB schemas. No global pg parser/Express serializer change.
// RawJSON is a validated JSON primitive, not executable text or an ordinary DTO
// string. structuredClone strips its brand, so schema clones must use this path.
const json = JSON as typeof JSON & {
  rawJSON(text: string): unknown;
  isRawJSON(value: unknown): value is { rawJSON: string };
};
export function parseSchemaJson(text: string): any {
  if (typeof text !== 'string' || typeof json.rawJSON !== 'function' || typeof json.isRawJSON !== 'function') {
    throw new Error('Exact schema JSON evidence is unavailable');
  }
  return JSON.parse(text, (_key, value, context?: { source?: string }) => {
    if (typeof value !== 'number') return value;
    if (!context?.source) throw new Error('Exact schema JSON runtime is unavailable');
    return JSON.stringify(value) === context.source ? value : json.rawJSON(context.source);
  });
}
export const cloneSchemaJson = <T>(value: T): T => value === undefined ? value : parseSchemaJson(JSON.stringify(value));

// Decoded data is only a driver consistency check. Authority comes from text;
// equality of rounded decoded values alone never creates exact evidence.
export function schemaJsonEvidence(text: unknown, decoded: unknown): any {
  if (typeof text !== 'string' || !isDeepStrictEqual(JSON.parse(text), decoded)) {
    throw new Error('Exact schema JSON evidence is inconsistent');
  }
  return parseSchemaJson(text);
}

function numberKey(value: unknown): string | undefined {
  const token = typeof value === 'number' ? (Number.isFinite(value) ? JSON.stringify(value) : '')
    : json.isRawJSON(value) ? value.rawJSON : undefined;
  if (token === undefined) return undefined;
  const parts = /^(-?)(0|[1-9][0-9]*)(?:\.([0-9]+))?(?:[eE]([+-]?[0-9]+))?$/.exec(token);
  if (!parts) throw new Error('Invalid exact schema JSON number');
  let digits = (parts[2]! + (parts[3] ?? '')).replace(/^0+/, '');
  if (!digits) return '0';
  const zeros = digits.length - digits.replace(/0+$/, '').length;
  digits = digits.slice(0, digits.length - zeros);
  // BigInt is PRIVATE exponent arithmetic only; it never enters a DTO or JSON.
  const exponent = BigInt(parts[4] ?? '0') - BigInt((parts[3] ?? '').length) + BigInt(zeros);
  return `${parts[1]}${digits}e${exponent}`;
}
export function schemaJsonEqual(a: unknown, b: unknown): boolean {
  const an = numberKey(a), bn = numberKey(b);
  if (an !== undefined || bn !== undefined) return an !== undefined && bn !== undefined && an === bn;
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const ak = Object.keys(a).sort(), bk = Object.keys(b).sort();
  return isDeepStrictEqual(ak, bk) && ak.every(key => schemaJsonEqual((a as any)[key], (b as any)[key]));
}

export function exactSchemaRecord(row: { payload_text: string; record: Record<string, any> }) {
  return schemaJsonEvidence(row.payload_text, row.record) as Record<string, any>;
}
