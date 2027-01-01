// Table test: for every document type that is not a notice, both languages, one and two parties on each side, a
// first draft and a revision, with the Hindi-lines setting off and on: the side words read out of the built cause
// title must equal matter.paperSides of the real drafting request. Invented names and words only.
import { describe, expect, it } from 'vitest';
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import type { PartContext, PartValues } from '@arzi/core/export';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { definitionFor } from '@arzi/core/buildDocument';
import { buildPart, partyLabel } from '@arzi/core/parts';
import { causeTitleContextFor } from '@arzi/core/causeTitleContext';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import { buildDocRequest } from './useDrafting';

const AT = '2026-12-13T10:00:00.000Z';
const tpl = (): CourtTemplateV1 => structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
const VALUES: PartValues = { advocateName: 'Invented Advocate', advocateEnrolment: 'ENR-0-0', place: 'Invented Town',
  date: '2030-01-10', caseNumber: 'Invented Case 1', deponent: 'Zorvan Quillfeather' };
const party = (id: string, role: 'petitioner' | 'respondent', order: number, name: string) =>
  ({ id, role, order, name, aliases: [] as string[], description: '' });
const ONE = [party('pa', 'petitioner', 1, 'Zorvan Quillfeather'), party('ra', 'respondent', 2, 'Mirel Tandakar')];
const TWO = [party('pa', 'petitioner', 1, 'Zorvan Quillfeather'), party('pb', 'petitioner', 2, 'Tavish Kordal'),
  party('ra', 'respondent', 3, 'Mirel Tandakar'), party('rb', 'respondent', 4, 'Ilven Sorrel')];
const draft = (sectionId: string): SectionDraft => ({ sectionId, status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: AT, paragraphs: [{ id: 'p1', text: 'Invented paragraph text.', factIds: [],
    basis: 'records' }], instruction: null, model: null, promptVersion: null }] });

const matter = (id: string, lang: 'en' | 'hi', parties: typeof ONE | typeof TWO,
  stage: 0 | 1, sectionId: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, parties, facts: [], chronology: [], annexures: [], interview: [],
  sections: stage === 0 ? {} : { [sectionId]: draft(sectionId) }, questions: [], earlierProceedingRefs: [],
  authorities: [], confirmations: [], docTypeId: id as MatterBodyV1['docTypeId'], draftLanguage: lang,
  paperLayout: 2, applicationSides: 'applicant',
});

const sectionOf = (id: string): string => {
  const definition = ALL_DEFINITIONS.find((entry) => entry.id === id)!;
  return (definition.sections.find((section) => section.source === 'model') ?? definition.sections[0]!).key;
};

// The cause title lines the built document prints for this paper, with the Hindi-lines setting given.
const titleLines = (m: MatterBodyV1, hindiLines: boolean): string[] => {
  let n = 0;
  const ctx: PartContext = { matter: m, template: tpl(), labels: new Map(), values: VALUES, hindiLines,
    ...causeTitleContextFor(definitionFor(m.docTypeId as never)!, m) };
  const out: string[] = [];
  const textOf = (runs: readonly { text: string }[]): string => runs.map((r) => r.text).join('');
  const walk = (blocks: readonly { kind: string; runs?: readonly { text: string }[] }[]): void => {
    for (const b of blocks) {
      if ((b.kind === 'paragraph' || b.kind === 'heading') && Array.isArray(b.runs)) out.push(textOf(b.runs));
    }
  };
  walk(buildPart('cause_title', ctx, () => `id-${++n}`).blocks as never);
  return out;
};

const bare = (s: string): string => s.replace(/^[\s.\u2026]+/, '').replace(/\s+$/, '');

// Read the side word of each named side out of the title: the text before ': Name' of the first party of that side.
const titleWords = (lines: readonly string[], m: MatterBodyV1): { petitioner?: string; respondent?: string } => {
  const out: { petitioner?: string; respondent?: string } = {};
  const firstName = (role: 'petitioner' | 'respondent'): string =>
    (m.parties.find((p) => p.role === role)?.name ?? '');
  for (const role of ['petitioner', 'respondent'] as const) {
    const at = lines.findIndex((one) => one.includes(` ${firstName(role)}`)
      || one.includes(`: ${firstName(role)}`));
    if (at < 0) continue;
    const line = lines[at]!;
    // The two title shapes: 'Label: Name' on one line, or the numbered party block with the side label on the line
    // after the side's last party.
    const raw = line.includes(': ') && !/^\d+\./.test(line) ? line.slice(0, line.indexOf(': '))
      : lines.slice(at + 1).find((one) => !/^\d+\./.test(one)) ?? '';
    const named = m.parties.filter((p) => p.role === role);
    const last = bare(named[named.length - 1]?.name ?? '');
    const labelAt = line.includes(': ') ? at : lines.findIndex((one, k) => k >= at && one.includes(last)) + 1;
    const label = bare(line.includes(': ') ? line.slice(0, line.indexOf(': ')) : lines[labelAt] ?? raw);
    const count = named.length;
    out[role] = bare(partyLabel(label, count));
  }
  return out;
};

const types = ALL_DEFINITIONS.filter((d) => d.family !== 'notice');
// A title that prints the plain pair Petitioner and Respondent, in either language, one person or several.
const PLAIN_PAIR = /^(?:Petitioner|याचिकाकर्ता|याची)/;

describe('paperSides equals the side words the built cause title prints, for a paper with its own pair', () => {
  for (const def of types) {
    const id = def.id;
    const sectionId = sectionOf(id);
    for (const lang of ['en', 'hi'] as const) {
      for (const two of [false, true]) {
        for (const stage of [0, 1] as const) {
          for (const hindiLines of [false, true]) {
            const tag = `${id} ${lang} ${two ? 'two' : 'one'} ${stage === 0 ? 'first' : 'revision'} hindiLines=${String(hindiLines)}`;
            it(tag, () => {
              const m = matter(id, lang, two ? TWO : ONE, stage, sectionId);
              const env = import.meta.env as Record<string, string | undefined>;
              const before = env.VITE_HINDI_LINES;
              env.VITE_HINDI_LINES = hindiLines ? 'on' : undefined;
              let request: ReturnType<typeof buildDocRequest>;
              try {
                request = buildDocRequest({ matter: m, matterId: 'd1', docType: id, sectionId,
                  instruction: stage === 0 ? null : 'Shorter', requestId: 'r-1', passageText: () => null });
              } finally {
                env.VITE_HINDI_LINES = before;
              }
              const field = (request.matter as { paperSides?: unknown }).paperSides;
              const words = titleWords(titleLines(m, hindiLines), m);
              // Only a paper with its own pair carries the field; every other paper's request names no side words.
              if (PLAIN_PAIR.test(words.petitioner ?? '')) { expect(field, tag).toBeUndefined(); return; }
              expect(field, tag).toEqual({ petitioner: words.petitioner, respondent: words.respondent });
            });
          }
        }
      }
    }
  }
});
