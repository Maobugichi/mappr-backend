import type { Adr } from '../schema/adr.js';
import { adrSourceFacts, type AdrSources } from '../schema/adr.js';

// ADRs are always Markdown — unlike the other three AI-backed schema
// features, there's no second target or dialect here to parameterize
// over, so this renderer takes no format argument.

const quote = (text: string) => text.split(/\r\n|\r|\n/).map(line => `> ${line}`).join('\n');
function renderAdr(adr: Adr, index: number, source?: AdrSources): string {
  const lines = [`## ${index + 1}. ${adr.title.replace(/[\r\n]/g, ' ')}`, '', '**Document type:** Generated architectural explanation',
    'No human approval or decision supersession is established by this document.', ''];
  const facts = source && adrSourceFacts(source, adr.subjectType, adr.subjectId);
  if (facts) lines.push('### Canonical source facts', '', quote(facts.decision), '',
    '### Source rationale', '', quote(facts.context), '');
  else lines.push('Canonical source rationale is unavailable in this rendering context; none is inferred from stored prose.', '');

  lines.push('### Generated context (unverified interpretation)', '', quote(adr.context), '');
  lines.push('### Generated description of the recorded choice', '', quote(adr.decision), '');

  if (adr.alternatives.length > 0) {
    lines.push('### Unverified legacy alternatives', '', 'Stored claims below are not evidence that anyone considered or rejected these options.', '');
    for (const alt of adr.alternatives) {
      lines.push(quote(`Option: ${alt.option}\nStored explanation: ${alt.reasonRejected}`), '');
    }
    lines.push('');
  }

  if (adr.consequences.length > 0) {
    lines.push('### Possible implications (AI-generated, not verified outcomes)', '');
    for (const consequence of adr.consequences) {
      lines.push(quote(consequence), '');
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function renderAdrs(adrs: Adr[], productName: string, source?: AdrSources): string {
  const techStackAdrs = adrs.filter((a) => a.subjectType === 'tech_stack');
  const architectureAdrs = adrs.filter((a) => a.subjectType !== 'tech_stack');

  const sections: string[] = [`# Architecture Decision Records — ${productName}`, '',
    'AI-generated explanations of canonical Architecture and Tech Stack. Saved output is not evidence of human approval or historical deliberation.', ''];

  if (techStackAdrs.length > 0) {
    sections.push('# Tech Stack Decisions', '');
    techStackAdrs.forEach((adr, i) => sections.push(renderAdr(adr, i, source)));
  }

  if (architectureAdrs.length > 0) {
    sections.push('# Architecture Decisions', '');
    architectureAdrs.forEach((adr, i) => sections.push(renderAdr(adr, i, source)));
  }

  return sections.join('\n');
}
