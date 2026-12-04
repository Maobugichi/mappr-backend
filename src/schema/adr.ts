import { z } from 'zod';
import { Type } from '@google/genai';
import type { MapprSystem } from './mapprSystem.js';

// What an ADR is explaining. tech_stack grounds against a
// techStack[].category (TechStackItemSchema has no id field, so
// category is the best available natural key). architecture_node and
// architecture_edge ground against real architecture.nodes[].id and a
// real {from,to} pair respectively.
const SUBJECT_TYPES = ['tech_stack', 'architecture_node', 'architecture_edge'] as const;
export type AdrSubjectType = (typeof SUBJECT_TYPES)[number];

// No optional or nullable fields anywhere in this schema — unlike the
// relational/document schemas, there was nothing here that needed to
// express "no value" (an ADR with no alternatives is just an empty
// array, not a missing field), so none of that complexity applies.
const AlternativeSchema = z.object({
  option: z.string(),
  reasonRejected: z.string(),
});

export const AdrSchema = z.object({
  subjectType: z.enum(SUBJECT_TYPES),
  // For tech_stack: the techStack item's category. For
  // architecture_node: the node's id. For architecture_edge: formatted
  // as "fromId:toId" matching a real edge.
  subjectId: z.string(),
  title: z.string(),
  context: z.string(),
  decision: z.string(),
  alternatives: z.array(AlternativeSchema),
  consequences: z.array(z.string()),
});

export const GeneratedAdrSchema = z.object({
  adrs: z.array(AdrSchema),
});

export type Adr = z.infer<typeof AdrSchema>;
export type GeneratedAdr = z.infer<typeof GeneratedAdrSchema>;

// Keyed by a hash of techStack + architecture (see adr.ts's
// techArchHash), not by map version — an iteration that only touches
// dataModel or features shouldn't invalidate ADRs that have nothing to
// do with either of those.
export const AdrSetRecordSchema = z.object({
  mapId: z.string(),
  techArchHash: z.string(),
  adrs: z.array(AdrSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type AdrSetRecord = z.infer<typeof AdrSetRecordSchema>;

export type AdrSources = Pick<MapprSystem, 'techStack' | 'architecture'>;
export const UNKNOWN_STACK_RATIONALE = 'No supporting rationale is recorded in the canonical Tech Stack.';
export const UNKNOWN_ARCHITECTURE_RATIONALE = 'No supporting rationale is recorded in the canonical Architecture.';

// These are source facts, not AI-inferred reasons or approval records. Keep the
// existing subject identities and literal source strings; never repair ambiguity.
export function adrSourceFacts(source: AdrSources, type: AdrSubjectType, id: string) {
  if (type === 'tech_stack') {
    const matches = source.techStack.filter(item => item.category === id);
    if (matches.length !== 1) return undefined;
    const item = matches[0];
    return { decision: item.choice, context: item.rationale.trim() ? item.rationale : UNKNOWN_STACK_RATIONALE };
  }
  if (type === 'architecture_node') {
    const matches = source.architecture.nodes.filter(item => item.id === id);
    if (matches.length !== 1) return undefined;
    const item = matches[0];
    return { decision: `${item.label} (${item.type}): ${item.description}`, context: UNKNOWN_ARCHITECTURE_RATIONALE };
  }
  const matches = source.architecture.edges.filter(item => `${item.from}:${item.to}` === id);
  if (matches.length !== 1) return undefined;
  const item = matches[0];
  if ([item.from, item.to].some(key => source.architecture.nodes.filter(node => node.id === key).length !== 1)) return undefined;
  return { decision: `${item.from} -> ${item.to}${item.label == null ? '' : `: ${item.label}`}`, context: UNKNOWN_ARCHITECTURE_RATIONALE };
}

// Not a truth detector: these patterns reject explicit unsupported history and
// approval formulations. Source-fact equality and empty alternatives do the
// stronger grounding work; generated implications remain labelled as suggestions.
const unsupportedHistory = /\bstatus\s*:\s*(?:accepted|approved|rejected|superseded)\b|\b(?:decision|choice|proposal|record|ADR)\b[^.!?\n]*\b(?:is|has been)\s+(?:accepted|approved|ratified|superseded)\b|\b(?:human|user|team|board|committee|stakeholders?|architects?|developers?|we|they)\b[^.!?\n]*\b(?:accepted|approved|ratified|rejected|considered|evaluated|agreed|decided|voted|selected|chose|signed\s+off)\b|\b(?:accepted|approved|ratified|rejected|considered|evaluated|selected|chosen|signed\s+off)\s+by\b|\b(?:was|were|has been|had been|previously|historically|formally|officially)\s+(?:accepted|approved|ratified|rejected|considered|evaluated|superseded)\b/iu;
const explanation = z.string().refine(value => value.trim().length > 0, 'An explanation must not be blank.');
const generatedText = explanation.refine(value => !/\b(?:accepted|approved|ratified|superseded)\b/iu.test(value)
  && !unsupportedHistory.test(value), 'Unsupported approval or historical reasoning assertion.');

// New generation only. The permissive legacy read schemas above stay unchanged.
// No new wire fields: reasonRejected remains readable but new generations cannot
// invent entries for a history of alternatives that the inputs do not contain.
export function createAdrGenerationSchema(source: AdrSources) {
  return z.strictObject({ adrs: z.array(AdrSchema.strict().extend({
    subjectId: explanation,
    title: generatedText,
    context: explanation,
    decision: explanation,
    alternatives: z.array(AlternativeSchema.strict()).max(0, 'No historical rejection evidence is supplied.'),
    consequences: z.array(generatedText.refine(value => value.startsWith('Potential: ') && value.slice('Potential: '.length).trim().length > 0,
      'Use the Potential: prefix followed by a nonblank suggested implication.')),
  })) }).superRefine((value, ctx) => {
    const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });
    const categories = source.techStack.map(item => item.category);
    if (categories.some(category => !category.trim()) || new Set(categories).size !== categories.length) {
      issue(['adrs'], 'Canonical technology subjects are ambiguous.');
    }
    const seen = new Set<string>(), covered = new Set<string>();
    value.adrs.forEach((adr, index) => {
      const key = JSON.stringify([adr.subjectType, adr.subjectId]);
      if (seen.has(key)) issue(['adrs', index], 'Duplicate ADR subject.');
      seen.add(key);
      const facts = adrSourceFacts(source, adr.subjectType, adr.subjectId);
      if (!facts) { issue(['adrs', index], 'Unknown or ambiguous canonical subject.'); return; }
      if (adr.decision !== facts.decision || adr.context !== facts.context) {
        issue(['adrs', index], 'Decision and context must retain the supplied canonical source facts exactly.');
      }
      if (adr.subjectType === 'tech_stack') covered.add(adr.subjectId);
    });
    if (categories.some(category => !covered.has(category))) issue(['adrs'], 'Every canonical technology category requires one explanation.');
  });
}

const geminiAlternativeSchema = {
  type: Type.OBJECT,
  properties: {
    option: { type: Type.STRING },
    reasonRejected: { type: Type.STRING },
  },
  required: ['option', 'reasonRejected'],
};

export const geminiAdrResponseSchema = {
  type: Type.OBJECT,
  properties: {
    adrs: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          subjectType: { type: Type.STRING, enum: [...SUBJECT_TYPES] },
          subjectId: { type: Type.STRING },
          title: { type: Type.STRING },
          context: { type: Type.STRING },
          decision: { type: Type.STRING },
          alternatives: { type: Type.ARRAY, items: geminiAlternativeSchema },
          consequences: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['subjectType', 'subjectId', 'title', 'context', 'decision', 'alternatives', 'consequences'],
      },
    },
  },
  required: ['adrs'],
};
