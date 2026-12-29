// The line that leads into a drafted section, the deponent's "state as under:" and the prayer's "may be pleased to:",
// stays on the page of the first paragraph it introduces, so it is never left with its heading at the foot of a page.
// Every name and fact below is invented.
import { describe, expect, it } from 'vitest';
import { buildDocxParts } from './docxXml';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { buildCaseDocument } from '@arzi/core/buildDocument';
import { buildPart } from '@arzi/core/parts';
import { buildIndexPlan } from '@arzi/core/indexPlan';
import { resolveExportRefs } from '@arzi/core/exportRefs';
import { paragraphLabels } from '@arzi/core/paragraphLabels';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import { emptyMatter } from '@arzi/core/matterOps';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { MatterBodyV1, SectionDraft, SectionId } from '@arzi/core/matter';

const NOW = '2031-04-05T09:00:00.000Z';

function bodyOf(documentId: string, language: 'en' | 'hi'): string {
  const definition = ALL_DEFINITIONS.find((one) => one.id === documentId);
  if (definition === undefined) throw new Error(documentId);
  const sections: Partial<Record<SectionId, SectionDraft>> = {};
  for (const section of definition.sections) {
    sections[section.key] = { sectionId: section.key, status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs: [
        { id: `${section.key}-p1`, text: `Invented ${section.key} paragraph.`, factIds: [], basis: 'personal_knowledge' },
      ] }] };
  }
  const matter: MatterBodyV1 = { ...emptyMatter(), docTypeId: definition.id, sections, draftLanguage: language };
  const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
  let n = 0;
  const doc = buildCaseDocument({
    matter, document: definition.id, template, usedFallback: false, unconfirmed: [], paperSize: template.paper.defaultSize,
    title: 'Invented filing', now: NOW, labels: paragraphLabels(matter, definition.id, template.numbering),
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
  return buildDocxParts(doc, template).get('word/document.xml') as string;
}

const paragraphs = (xml: string): { text: string; keepNext: boolean }[] =>
  Array.from(new DOMParser().parseFromString(xml, 'application/xml').getElementsByTagName('w:p')).map((p) => ({
    text: Array.from(p.getElementsByTagName('w:t')).map((t) => t.textContent ?? '').join(''),
    keepNext: p.getElementsByTagName('w:keepNext').length > 0,
  }));

describe('the line that leads into a drafted section', () => {
  for (const language of ['en', 'hi'] as const) {
    for (const [documentId, ending] of [
      ['misc_application', 'state as under:'],
      ['criminal_application', 'state as under:'],
      ['counter_affidavit', 'state as under:'],
      ['first_appeal', 'may be pleased to:'],
    ] as const) {
      it(`is kept with the paragraph after it: ${documentId}, ${language}`, () => {
        const leads = paragraphs(bodyOf(documentId, language)).filter((p) => p.text.endsWith(ending));
        expect(leads.length).toBeGreaterThan(0);
        expect(leads.map((p) => p.keepNext)).toEqual(leads.map(() => true));
      });
    }
  }
});
