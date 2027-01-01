// The court template is chosen when a paper whose printed text depends on it is created. Lucknow Bench is the
// default and writes no template id, so its drafts stay as they were. Delhi High Court travels as templateId
// 'delhi-hc' for the document. A notice, whose printed text is the same under either court, does not ask for a
// court. Every label comes from the English and Hindi catalogue.
import { describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { translate, UI_CATALOGUE } from '@arzi/core/i18n';
import { buildCaseDocument, definitionFor } from '@arzi/core/buildDocument';
import { buildPart } from '@arzi/core/parts';
import { buildIndexPlan } from '@arzi/core/indexPlan';
import { resolveExportRefs } from '@arzi/core/exportRefs';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { parseMatterBody } from '@arzi/core/matterOps';
import { COURT_TEMPLATE_DATA } from '@arzi/core/templateData';
import type { CourtTemplateId } from '@arzi/core/templateData';
import { emptyMatter } from '@arzi/core/matterOps';
import type { CourtTemplateV1 } from '@arzi/core/courtFormat';
import type { MatterBodyV1 } from '@arzi/core/matter';
import type { CaseDocument, DocBlock } from '@arzi/core/document';
import { buildDocxParts } from '../../export/docxXml';
import type { DocTypeChoice } from '../../contractNext';
import type { NewDraftFormProps } from '../../contract';
import { NewDraftForm } from './NewDraftForm';

const CHOICES: DocTypeChoice[] = [
  { id: 'petition', title: 'Writ petition', confirmed: true, family: 'petition' },
  { id: 'stay', title: 'Stay application', confirmed: true, family: 'application' },
  { id: 'misc_application', title: 'Miscellaneous application', confirmed: false, family: 'application' },
  { id: 'notice_tpa_106', title: 'Notice under section 106', confirmed: false, family: 'notice' },
];

const printedLines = (doc: CaseDocument): string[] => {
  const lines: string[] = [];
  for (const section of doc.sections) {
    for (const block of section.blocks as DocBlock[]) {
      if (block.kind === 'paragraph') lines.push(block.runs.map((run) => run.text).join(''));
      else if (block.kind === 'table') {
        for (const row of block.rows) for (const cell of row.cells) {
          if ('text' in cell.value) lines.push(cell.value.text);
        }
      }
    }
  }
  return lines;
};

const buildPaperLines = (id: string, template: CourtTemplateV1): string[] => {
  // A new draft of a paper with its own cause-title questions prints the typed answers, not the template's court
  // heading; seed them so the paper matches what the form builds.
  const questions = definitionFor(id)?.causeTitleQuestions;
  const matter: MatterBodyV1 = {
    ...emptyMatter(),
    docTypeId: id,
    paperLayout: 2,
    ...(questions === undefined ? {} : {
      docAnswers: { [questions.court]: 'Invented Court', [questions.suitNumber]: 'Invented suit 12 of 2026' },
    }),
    parties: [
      { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
      { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
    ],
  };
  let n = 0;
  const doc: CaseDocument = buildCaseDocument({
    matter, document: id, template, usedFallback: false, unconfirmed: [],
    paperSize: 'A4', title: 'Invented draft', labels: new Map(),
    values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
    now: '2031-04-05T09:00:00.000Z', newId: () => `id-${++n}`,
  }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
  return printedLines(doc);
};

describe('NewDraftForm and the court template', () => {
  it('offers the court choice for a writ petition, starting on Lucknow Bench', () => {
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} />);
    const group = screen.getByRole('group', { name: 'Court' });
    expect(within(group).getByRole('radio', { name: 'Lucknow Bench' })).toBeChecked();
    expect(within(group).getByRole('radio', { name: 'Delhi High Court' })).not.toBeChecked();
  });

  it('names the first question as the court format and says where the court name is typed', () => {
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} />);
    const group = screen.getByRole('group', { name: 'Court' });
    expect(within(group).getByText(/Court format/)).toBeInTheDocument();
    expect(within(group).getByText(/typed in Brief/)).toBeInTheDocument();
    expect(within(group).getByText(/Lucknow Bench is provisional/)).toBeInTheDocument();
  });

  it('hands the Delhi template id when chosen and leaves the default out', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented Delhi writ');
    await userEvent.click(screen.getByRole('radio', { name: 'Delhi High Court' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({
      title: 'Invented Delhi writ', paperSize: 'A4', docType: 'petition', draftLanguage: 'en', templateId: 'delhi-hc',
    });
  });

  it('omits templateId when Lucknow Bench is kept', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} />);
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented Lucknow writ');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({
      title: 'Invented Lucknow writ', paperSize: 'legal', docType: 'petition', draftLanguage: 'en',
    });
    expect(onCreate.mock.calls[0]?.[0]).not.toHaveProperty('templateId');
  });

  it('shows the court choice for a stay application and sends the chosen template id', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Delhi High Court' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Stay application only' }));
    expect(screen.getByRole('group', { name: 'Court' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Delhi High Court' })).toBeChecked();
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented stay');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({
      title: 'Invented stay', paperSize: 'A4', docType: 'stay', draftLanguage: 'en', templateId: 'delhi-hc',
    });
  });

  it('hides the court choice for a notice and sends no template id', async () => {
    const onCreate = vi.fn();
    render(<NewDraftForm onCreate={onCreate} docTypeChoices={CHOICES} defaultDocType="notice_tpa_106" />);
    expect(screen.queryByRole('group', { name: 'Court' })).not.toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: 'Case title' }), 'Invented notice');
    await userEvent.click(screen.getByRole('button', { name: 'Create and open draft' }));
    expect(onCreate).toHaveBeenCalledWith({
      title: 'Invented notice', paperSize: 'legal', docType: 'notice_tpa_106', draftLanguage: 'en',
    });
    expect(onCreate.mock.calls[0]?.[0]).not.toHaveProperty('templateId');
  });

  it('hides the court choice for a notice in Hindi too', () => {
    const hi = (key: string, params?: Record<string, string | number>): string => translate('hi', key, params);
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} defaultDocType="notice_tpa_106" t={hi} />);
    expect(screen.queryByRole('group', { name: 'न्यायालय' })).not.toBeInTheDocument();
  });

  it('shows the court choice exactly for every definition, trial papers included, whose printed text changes with the court', () => {
    const lucknow = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
    const delhi = structuredClone(COURT_TEMPLATE_DATA[1]) as CourtTemplateV1;
    const offered = ALL_DEFINITIONS;
    const unchanged: string[] = [];
    for (const definition of offered) {
      const differs = JSON.stringify(buildPaperLines(definition.id, lucknow))
        !== JSON.stringify(buildPaperLines(definition.id, delhi));
      if (!differs) unchanged.push(definition.id);
      render(
        <NewDraftForm onCreate={vi.fn()} docTypeChoices={[{
          id: definition.id, title: definition.title, confirmed: definition.confirmed, family: definition.family,
        }]} defaultDocType={definition.id} />,
      );
      const hasCourt = screen.queryByRole('group', { name: 'Court' }) !== null;
      expect(hasCourt, definition.id).toBe(differs);
      cleanup();
    }
    expect(unchanged).toEqual(expect.arrayContaining(['notice_tpa_106', 'notice_ni_138']));
    expect(unchanged).not.toContain('petition');
    expect(unchanged).not.toContain('stay');
  });

  it('keeps a stored templateId on an old notice draft untouched', () => {
    const parsed = parseMatterBody({ ...emptyMatter(), docTypeId: 'notice_tpa_106', templateId: 'delhi-hc' });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.matter.templateId).toBe('delhi-hc');
    const lucknow = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
    const delhi = structuredClone(COURT_TEMPLATE_DATA[1]) as CourtTemplateV1;
    expect(buildPaperLines('notice_tpa_106', delhi)).toEqual(buildPaperLines('notice_tpa_106', lucknow));
    expect(definitionFor('notice_tpa_106')).not.toBeNull();
  });

  it('types the template id as the known court template ids only', () => {
    type OnCreateInput = Parameters<NewDraftFormProps['onCreate']>[0];
    const shown: OnCreateInput = { title: 'Invented Delhi writ', paperSize: 'A4', templateId: 'delhi-hc' };
    const id: CourtTemplateId = 'delhi-hc';
    expect(shown.templateId).toBe(id);
    // @ts-expect-error an unknown template id is refused by the form contract
    const unknown: OnCreateInput = { title: 'Invented Delhi writ', paperSize: 'A4', templateId: 'delhi' };
    expect(unknown.templateId).toBe('delhi');
  });

  it('reads the court labels in Hindi when the catalogue is bound to Hindi', () => {
    const hi = (key: string, params?: Record<string, string | number>): string => translate('hi', key, params);
    render(<NewDraftForm onCreate={vi.fn()} docTypeChoices={CHOICES} t={hi} />);
    const group = screen.getByRole('group', { name: 'न्यायालय' });
    expect(within(group).getByRole('radio', { name: 'लखनऊ बेंच' })).toBeChecked();
    expect(within(group).getByRole('radio', { name: 'दिल्ली उच्च न्यायालय' })).toBeInTheDocument();
  });

  it('has real Hindi entries for every court label key', () => {
    const keys = ['stagesix_home.court.label', 'stagesix_home.court.lucknow', 'stagesix_home.court.delhi_hc'] as const;
    for (const key of keys) {
      const entry = UI_CATALOGUE[key];
      expect(entry, key).toBeDefined();
      if (entry === undefined) continue;
      expect(entry.hi, key).toMatch(/[\u0900-\u097F]/);
      expect(entry.hi, key).not.toBe(entry.en);
      expect(entry.hi, key).not.toBe(key);
      expect(translate('hi', key), key).not.toBe(translate('en', key));
      expect(translate('hi', key), key).not.toBe(key);
    }
    expect(translate('hi', 'stagesix_home.court.label')).toBe('न्यायालय');
    expect(translate('hi', 'stagesix_home.court.lucknow')).toBe('लखनऊ बेंच');
    expect(translate('hi', 'stagesix_home.court.delhi_hc')).toBe('दिल्ली उच्च न्यायालय');
  });

  it('keeps the built document text for a Lucknow Bench draft unchanged', () => {
    const template = structuredClone(COURT_TEMPLATE_DATA[0]) as CourtTemplateV1;
    const matter: MatterBodyV1 = {
      ...emptyMatter(),
      docTypeId: 'petition',
      parties: [
        { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
        { id: 'r1', role: 'respondent', order: 1, name: 'Mirel Tandakar', aliases: [], description: '' },
      ],
    };
    let n = 0;
    const doc: CaseDocument = buildCaseDocument({
      matter, document: 'petition', template, usedFallback: false, unconfirmed: [],
      paperSize: 'A4', title: 'Invented draft', labels: new Map(),
      values: { advocateName: null, advocateEnrolment: null, place: null, date: null, caseNumber: null, deponent: null },
      now: '2031-04-05T09:00:00.000Z', newId: () => `id-${++n}`,
    }, { refs: resolveExportRefs, part: buildPart, indexPlan: buildIndexPlan });
    const lines: string[] = [];
    for (const section of doc.sections) {
      for (const block of section.blocks as DocBlock[]) {
        if (block.kind === 'paragraph') lines.push(block.runs.map((run) => run.text).join(''));
        else if (block.kind === 'table') {
          for (const row of block.rows) for (const cell of row.cells) {
            if ('text' in cell.value) lines.push(cell.value.text);
          }
        }
      }
    }
    expect(lines).toEqual([
      'Sl. No.',
      'Particulars',
      'Page No.',
      '1',
      'MEMO OF PARTIES',
      '1. Zorvan Quillfeather',
      '…Petitioner(s)',
      'VERSUS',
      '1. Mirel Tandakar',
      '…Respondent(s)',
      '__________',
      '__________',
      '__________',
      '1. Zorvan Quillfeather',
      '…Petitioner(s)',
      'VERSUS',
      '1. Mirel Tandakar',
      '…Respondent(s)',
      '__________',
      '__________',
      '__________',
      'Place: __________',
      'Date: __________',
    ]);
    const xml = buildDocxParts(doc, template).get('word/document.xml') as string;
    for (const text of ['Zorvan Quillfeather', 'Mirel Tandakar', 'MEMO OF PARTIES']) expect(xml).toContain(text);
    expect(template.name).toBe('Lucknow Bench (provisional)');
  });
});
