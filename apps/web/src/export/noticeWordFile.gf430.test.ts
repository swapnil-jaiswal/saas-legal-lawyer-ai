// The real Word file of a new section 138 and a new section 106 notice, built from a model reply that names the
// sides in the notice's own words: the right words are printed, petitioner and respondent are not. Invented data only.
import { describe, expect, it } from 'vitest';
import { buildCaseDocument } from '@arzi/core/buildDocument';
import { buildMaskMapFromParties, unmaskDeep } from '@arzi/core/masking';
import { canonicalPartyMarks, settlePartyMarks } from '@arzi/core/partyMarks';
import { buildPart } from '@arzi/core/parts';
import { buildIndexPlan } from '@arzi/core/indexPlan';
import { resolveExportRefs } from '@arzi/core/exportRefs';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import type { ModelRequest } from '@arzi/core/api';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { buildDocRequest } from '../app/useDrafting';
import { buildOutgoing } from '../drafting/outgoing';
import { withRequestHidden } from '../drafting/docAnswerNames';
import { buildDocxParts } from './docxXml';
import { writeDocx } from './docxPackage';
import { readZipEntry, writeZipStore } from './zip';

const NOW = '2031-03-01T10:00:00.000Z';
const AT = '2031-01-01T00:00:00.000Z';
const SENDER = 'Zorvan Quillfeather';
const RECEIVER = 'Mirel Tandakar';

const bodyDraft = (text: string): SectionDraft => ({ sectionId: 'notice_body', status: 'approved', currentRev: 1,
  staleBecause: null, revisions: [{ rev: 1, createdAt: AT,
    paragraphs: [{ id: 'b1', text, factIds: [], basis: null }], instruction: null, model: null, promptVersion: null }] });

const matterOf = (docTypeId: string, body: string): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: '',
  stay: { sought: false, interimRelief: '' }, docTypeId, draftLanguage: 'en',
  caseDetails: { advocateName: 'Invented Advocate' },
  parties: [
    { id: 'pa', role: 'petitioner', order: 1, name: SENDER, aliases: [], description: '' },
    { id: 'ra', role: 'respondent', order: 2, name: RECEIVER, aliases: [], description: '' },
  ],
  facts: [{ id: 'f1', text: 'The cheque was issued against an invented debt.', source: 'advocate', status: 'confirmed',
    quote: null, createdAt: AT }],
  chronology: [], annexures: [], interview: [],
  sections: {
    notice_subject: { sectionId: 'notice_subject', status: 'approved', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 's1', text: 'Notice of an invented demand.', factIds: [], basis: null }] }] },
    notice_body: bodyDraft(body),
  },
  questions: [], earlierProceedingRefs: [], authorities: [], confirmations: [], paperLayout: 2,
  docAnswers: { cheque_amount: '1,25,000', filed_under: 'Section 138 of the Negotiable Instruments Act' },
} as unknown as MatterBodyV1);

/** The draft text as it stands after the model's reply comes back and the masked names are put back. */
const textFromReply = (m: MatterBodyV1, docTypeId: string, reply: string): string => {
  const definition = ALL_DEFINITIONS.find((d) => d.id === docTypeId)!;
  const request = buildDocRequest({ matter: m, matterId: 'd1', docType: docTypeId, sectionId: 'notice_body',
    instruction: null, requestId: 'r-1', passageText: () => null });
  const map = withRequestHidden(buildMaskMapFromParties(m.parties), definition, m, request);
  const built = buildOutgoing('model', request as unknown as ModelRequest, map);
  if (!built.ok) throw new Error(`refused: ${built.code}`);
  const parsed = { id: 'b1', text: canonicalPartyMarks(reply, map), factIds: [] as string[] };
  const unmasked = unmaskDeep([parsed], map).map((p) => ({ ...p, text: settlePartyMarks(p.text, map) }));
  return unmasked[0]?.text ?? '';
};

const documentText = async (m: MatterBodyV1, docTypeId: string): Promise<string> => {
  const t = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
  const parts = buildDocxParts(buildCaseDocument({ matter: m, document: docTypeId, template: t,
    usedFallback: false, unconfirmed: [], paperSize: 'A4', title: 'Invented notice', labels: new Map(),
    values: { advocateName: 'Invented Advocate', advocateEnrolment: null, place: null, date: null, caseNumber: null,
      deponent: null }, now: NOW, newId: () => 'b-1' },
  { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan }), t);
  const bytes = writeDocx(parts, { zip: writeZipStore });
  const raw = await readZipEntry(bytes, 'word/document.xml', async () => { throw new Error('stored entry'); });
  if (raw === null) throw new Error('no document.xml');
  return new TextDecoder().decode(raw);
};

describe('the real Word file of a new notice built from a reply', () => {
  it('prints the right words and never petitioner or respondent in a section 138 notice', async () => {
    const m = matterOf('notice_ni_138', 'Draft.');
    const text = textFromReply(m, 'notice_ni_138',
      'my client [[PARTY_1]] asks the drawer [[PARTY_2]] to pay the cheque amount within fifteen days.');
    expect(text).toContain(`my client ${SENDER}`);
    expect(text).toContain(`the drawer ${RECEIVER}`);
    const xml = await documentText(matterOf('notice_ni_138', text), 'notice_ni_138');
    expect(xml).toContain(SENDER);
    expect(xml).toContain('my client');
    expect(xml).toContain('the drawer');
    expect(xml).not.toMatch(/petitioner|respondent/i);
  });

  it('prints the right words and never petitioner or respondent in a section 106 notice', async () => {
    const m = matterOf('notice_tpa_106', 'Draft.');
    const text = textFromReply(m, 'notice_tpa_106',
      'my client [[PARTY_1]] asks the addressee [[PARTY_2]] to hand over the invented premises within fifteen days.');
    expect(text).toContain(`my client ${SENDER}`);
    expect(text).toContain(`the addressee ${RECEIVER}`);
    const xml = await documentText(matterOf('notice_tpa_106', text), 'notice_tpa_106');
    expect(xml).toContain(SENDER);
    expect(xml).toContain('my client');
    expect(xml).toContain('the addressee');
    expect(xml).not.toMatch(/petitioner|respondent/i);
  });
});
