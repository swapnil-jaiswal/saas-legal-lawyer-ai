// The outgoing body in readable form (decision 6.10). The body is built by the core builder from an invented matter
// that holds a real-looking name, then masked exactly as the app masks it before sending. The screen must show the
// masked tokens, never the name, and the exact json must sit behind its fold.
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { buildSectionRequest } from '@arzi/core/sections';
import type { MatterBodyV1, Paragraph, SectionDraft } from '@arzi/core/matter';
import type { AuthorityEntry } from '@arzi/core/citations';
import { buildMaskMapFromParties, maskDeep } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';
import { buildDocRequest } from '../../app/useDrafting';
import { buildOutgoing } from '../../drafting/outgoing';
import { withRequestHidden } from '../../drafting/docAnswerNames';
import { definitionFor } from '@arzi/core/buildDocument';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import { V1_DOC_TYPES } from '@arzi/core/apiNext';
import { translate } from '@arzi/core/i18n';
import { screenDate } from '@arzi/core/screenDate';
import { docQuestionName, docTypeName } from '../doctype/docTypeName';
import { englishLeft, renderHindi } from '../../i18n/testing';
import { SentContent, TECHNICAL_KEYS } from './SentContent';

const NOW = '2030-02-01T10:00:00Z';
const NAME = 'Zorvan Quillfeather';
const PASSAGE = 'The Board held that notice must be given before dismissal.';
const cite = (year: number, volume: number, reporter: string, page: number): string =>
  `(${year}) ${volume} ${reporter} ${page}`;
const entry: AuthorityEntry = {
  source: 'search', addedAt: NOW, identity: 'found',
  authority: { id: 'a1', ikDocId: '101', title: 'Invented Board v. Invented Clerk', citation: cite(2031, 4, 'ZQX', 912),
    court: 'SC', date: null, fetchedAt: NOW },
  passages: [{ id: 's1', start: 0, end: 5, sha256: 'a'.repeat(64) }],
};
const para: Paragraph = { id: 'p1', text: 'Earlier drafted words.', factIds: ['f1'], basis: null };
const drafted: SectionDraft = {
  sectionId: 'facts', status: 'drafted', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, paragraphs: [para], instruction: null, model: null, promptVersion: null }],
};
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  kind: 'matter', version: 1, entryMode: 'full_form', impugnedOrder: null, bareFacts: '', reliefSought: 'quash the order',
  stay: { sought: false, interimRelief: '' },
  parties: [{ id: 'pa', role: 'petitioner', order: 1, name: NAME, aliases: [], description: 'teacher' }],
  facts: [{ id: 'f1', text: `${NAME} paid the fee on 3 March 2030.`, source: 'advocate', status: 'confirmed', quote: null,
    createdAt: NOW }],
  chronology: [{ id: 'c1', date: '2030-03-03', dateText: '03.03.2030', event: `Fee paid by ${NAME}`, factIds: ['f1'],
    annexureId: null, quote: null, status: 'confirmed' }],
  annexures: [], interview: [], sections: {}, questions: [], earlierProceedingRefs: [], authorities: [entry], confirmations: [],
  ...over,
});
const passageText = (authorityId: string, passageId: string): string | null =>
  (authorityId === 'a1' && passageId === 's1' ? PASSAGE : null);
const mapOf = (m: MatterBodyV1): MaskMap => buildMaskMapFromParties(m.parties);
/** The registered parties, as the workspace hands them to the send sheet: hidden words left out. */
const partiesOf = (m: MatterBodyV1) => m.parties.filter((party) => party.hidden !== true);

/** The masked body as the app sends it for a fresh draft of the facts. */
const maskedDraft = (m: MatterBodyV1 = matter()): string => {
  const request = buildSectionRequest({ m, matterId: 'mat-1', sectionId: 'facts', instruction: null, requestId: 'req-1', passageText });
  return JSON.stringify(maskDeep(request, mapOf(m)));
};
/** The masked body of a revision, with the advocate's instruction. */
const maskedRevise = (instruction = 'Make it shorter.', m: MatterBodyV1 = matter({ sections: { facts: drafted } })): string => {
  const request = buildSectionRequest({ m, matterId: 'mat-1', sectionId: 'facts', instruction, requestId: 'req-2', passageText });
  return JSON.stringify(maskDeep(request, mapOf(m)));
};

describe('SentContent', () => {
  it('shows the masked facts under their heading and never the real name', () => {
    const json = maskedDraft();
    const { container } = render(<SentContent json={json} parties={partiesOf(matter())} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Section to prepare' })).toBeInTheDocument();
    expect(screen.getByText('Facts')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Facts being sent' })).toBeInTheDocument();
    // The party token is drawn in the readable view as its role chip ("Petitioner 1"), with a brass outline.
    const chips = container.querySelectorAll('[data-token="[[PARTY_1]]"]');
    expect(chips).toHaveLength(3);
    for (const chip of chips) {
      expect(chip.textContent).toBe('Petitioner 1');
      expect(chip.getAttribute('style')).toContain('1px solid var(--brass)');
    }
    const lines = [...container.querySelectorAll('.sent-content__part li')].map((li) => li.textContent);
    expect(lines).toContain('Petitioner 1 paid the fee on 3 March 2030.');
    expect(lines).toContain('03.03.2030 — Fee paid by Petitioner 1');
    expect(screen.getByRole('heading', { level: 3, name: 'Quoted passages' })).toBeInTheDocument();
    expect(screen.getByText(PASSAGE)).toBeInTheDocument();
    expect(screen.getByText('Invented Board v. Invented Clerk, (2031) 4 ZQX 912')).toBeInTheDocument();
    // A fresh draft carries no instruction: that heading is left out.
    expect(screen.queryByRole('heading', { name: 'Your instructions' })).toBeNull();
    // Nothing unmasked: neither in what is read nor in the json handed in.
    expect(container.textContent).not.toContain('Zorvan');
    expect(container.textContent).not.toContain('Quillfeather');
    expect(json).not.toContain('Zorvan');
  });

  it('names each party token by its role and number: two petitioners and one respondent', () => {
    const two = matter({
      parties: [
        { id: 'pa', role: 'petitioner', order: 1, name: NAME, aliases: [], description: 'teacher' },
        { id: 'pb', role: 'respondent', order: 2, name: 'Invented Board', aliases: [], description: 'board' },
        { id: 'pc', role: 'petitioner', order: 3, name: 'Invented Trust', aliases: [], description: 'trust' },
      ],
    });
    const request = buildSectionRequest({ m: two, matterId: 'mat-4', sectionId: 'facts', instruction: null,
      requestId: 'req-4', passageText });
    const json = JSON.stringify(maskDeep(request, mapOf(two)));
    const { container } = render(<SentContent json={json} parties={partiesOf(two)} />);
    const partiesPart = screen.getByRole('heading', { level: 3, name: 'Parties as described' }).parentElement as HTMLElement;
    expect(partiesPart.textContent).toContain('Petitioner 1 — teacher');
    expect(partiesPart.textContent).toContain('Respondent 1 — board');
    expect(partiesPart.textContent).toContain('Petitioner 2 — trust');
    // The readable view is at 18 px on 28 px lines; the exact body behind the fold still holds the raw token.
    const line = container.querySelector('.sent-content__part li') as HTMLElement;
    expect(line).toHaveStyle({ fontSize: '18px', lineHeight: '28px' });
    fireEvent.click(screen.getByRole('button', { name: 'View exact technical text' }));
    expect(screen.getByLabelText('Body to be sent').textContent).toContain('[[PARTY_1]]');
    expect(container.textContent).not.toContain('Zorvan');
  });

  it('shows the instruction of a revision in its own part', () => {
    const json = maskedRevise('Make it shorter.');
    render(<SentContent json={json} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Your instructions' })).toBeInTheDocument();
    expect(screen.getByText('Make it shorter.')).toBeInTheDocument();
  });

  it('leaves out every heading whose part the body does not carry', () => {
    const bare = matter({ facts: [], chronology: [], authorities: [] });
    const json = maskedDraft(bare);
    render(<SentContent json={json} />);
    expect(screen.getByRole('heading', { name: 'Section to prepare' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Facts being sent' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Your instructions' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Quoted passages' })).toBeNull();
  });

  it('keeps the exact body behind its fold and opens it on a press', () => {
    const json = maskedRevise();
    render(<SentContent json={json} />);
    const toggle = screen.getByRole('button', { name: 'View exact technical text' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    const pre = screen.getByLabelText('Body to be sent');
    expect(pre.tagName).toBe('PRE');
    expect(pre.textContent).toBe(json);
    expect(pre.style.fontSize).toBe('var(--small-text, 13px)');
    expect(pre).toHaveStyle({ maxHeight: '240px', overflow: 'auto' });
    // A second press closes it again.
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('shows only the open technical fold for a body that cannot be read', () => {
    const bad = '{not json at all';
    render(<SentContent json={bad} />);
    expect(screen.getAllByRole('heading')).toHaveLength(1);
    const toggle = screen.getByRole('button', { name: 'View exact technical text' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Body to be sent').textContent).toBe(bad);
  });

  it('reads its headings in Hindi and keeps the masked data unchanged', () => {
    const json = maskedRevise();
    const { container } = renderHindi(<SentContent json={json} parties={partiesOf(matter())} />);
    expect(screen.getByRole('heading', { name: 'तैयार किया जाने वाला खंड' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'भेजे जाने वाले तथ्य' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'आपके निर्देश' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'उद्धृत अंश' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'पूरा तकनीकी पाठ देखें' })).toBeInTheDocument();
    // The readable view names the token in Hindi role words; the raw token stays in the exact text behind the fold.
    const hindiLines = [...container.querySelectorAll('.sent-content__part li')].map((li) => li.textContent);
    expect(hindiLines).toContain('याचिकाकर्ता 1 paid the fee on 3 March 2030.');
    const body = JSON.parse(json) as {
      matter: { facts: { text: string }[]; chronology: { dateText: string; event: string }[];
        parties: { name: string; description: string }[]; reliefSought: string };
      current: { paragraphs: { text: string }[] };
      instruction: string;
      authorities: { title: string; citation: string; passages: { text: string }[] }[];
    };
    const data = [
      json,
      ...body.matter.facts.map((fact) => fact.text),
      ...body.matter.chronology.map((one) => `${one.dateText} — ${one.event}`),
      body.instruction,
      ...body.matter.parties.map((one) => `${one.name} — ${one.description}`),
      // The same data words beside the chip that replaced the token: the chip itself is Hindi role words.
      'paid the fee on 3 March 2030.', '03.03.2030 — Fee paid by', '— teacher',
      body.matter.reliefSought,
      ...body.current.paragraphs.map((one) => one.text),
      ...body.authorities.flatMap((one) => [`${one.title}, ${one.citation}`, ...one.passages.map((p) => p.text)]),
    ];
    expect(englishLeft(container, data)).toEqual([]);
  });

  it('shows every word of a full revision body in the readable view, under human headings', () => {
    const grounds: SectionDraft = {
      sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'g1', text: `Because ${NAME} was never heard.`, factIds: ['f1'], basis: null }] }],
    };
    const full = matter({
      parties: [
        { id: 'pa', role: 'petitioner', order: 1, name: NAME, aliases: [], description: 'teacher at the village school' },
        { id: 'pb', role: 'respondent', order: 2, name: 'Invented Board', aliases: [], description: 'the school board' },
      ],
      interview: [{ key: 'urgency', answer: 'A witness, Corvel Ashbury, saw the notice torn.', notApplicable: false,
        answeredAt: NOW }],
      impugnedOrder: { text: 'The services of the teacher are ended.', date: '2030-01-05', authority: 'District officer',
        reference: 'ref 9' },
      reliefSought: 'quash the order of dismissal',
      stay: { sought: true, interimRelief: 'stay the dismissal till the hearing' },
      questions: [{ id: 'q1', origin: 'model', sectionId: 'grounds', text: 'Was a notice given?', factKey: null,
        status: 'answered', answer: 'No notice was ever given.', createdAt: NOW, answeredAt: NOW }],
      annexures: [{ id: 'an1', label: 'P-1', description: 'Copy of the dismissal order', date: null, attached: true,
        scanned: false }],
      sections: { facts: drafted, grounds },
    });
    const request = buildSectionRequest({ m: full, matterId: 'mat-3', sectionId: 'grounds', instruction: 'Add the witness.',
      requestId: 'req-3', passageText });
    const json = JSON.stringify(maskDeep(request, mapOf(full)));
    const { container } = render(<SentContent json={json} parties={partiesOf(full)} />);
    // The readable view is every part above the technical fold; the fold stays closed. Each party token is read back
    // as the raw token it stands for, so the check covers every string the body carries and the chips drawn for it.
    const readable = [...container.querySelectorAll('.sent-content__part')].map((part) => {
      const copy = part.cloneNode(true) as HTMLElement;
      for (const chip of [...copy.querySelectorAll('[data-token]')]) {
        chip.replaceWith(chip.getAttribute('data-token') ?? '');
      }
      return copy.textContent ?? '';
    }).join('\n');
    const strings: { key: string; text: string }[] = [];
    const walk = (value: unknown, key: string): void => {
      if (typeof value === 'string') strings.push({ key, text: value });
      else if (Array.isArray(value)) value.forEach((item) => walk(item, key));
      else if (typeof value === 'object' && value !== null) {
        for (const [name, item] of Object.entries(value)) walk(item, name);
      }
    };
    walk(JSON.parse(json), '');
    // Every kind of part is there to be walked.
    for (const key of ['description', 'answer', 'question', 'text', 'reliefSought', 'interimRelief', 'instruction',
      'event', 'dateText', 'label', 'authority', 'title', 'citation']) {
      expect(strings.some((item) => item.key === key && item.text.trim() !== '')).toBe(true);
    }
    // The request's own day is shown in words, the same way the date line shows it; every other string stays as sent.
    const todayIso = (JSON.parse(json) as { today?: string }).today ?? '';
    expect(readable).toContain(screenDate(todayIso, 'en'));
    const missing = strings
      .filter((item) => !TECHNICAL_KEYS.has(item.key) && item.text.trim() !== '')
      .filter((item) => item.key !== 'today')
      .filter((item) => !readable.includes(item.text.trim()))
      .map((item) => `${item.key}: ${item.text}`);
    expect(missing).toEqual([]);
    // The keys left to the technical text name records and choices only, and that text still holds them.
    for (const item of strings.filter((one) => TECHNICAL_KEYS.has(one.key))) expect(json).toContain(item.text);
    for (const heading of ['Parties as described', 'Your interview answers', 'Answers to questions', 'Order under challenge',
      'Relief sought', 'Interim relief', 'Annexures', 'Current text of this section', 'Other section, for context: Facts',
      'Your instructions', 'Facts being sent', 'Quoted passages']) {
      expect(screen.getByRole('heading', { level: 3, name: heading })).toBeInTheDocument();
    }
    expect(screen.getByText('A witness, Corvel Ashbury, saw the notice torn.')).toBeInTheDocument();
    // The same token is a readable chip in the readable view and the raw marker only in the exact text.
    expect(container.querySelector('[data-token="[[PARTY_1]]"]')?.textContent).toBe('Petitioner 1');
    const readableLines = [...container.querySelectorAll('.sent-content__part li, .sent-content__part p')]
      .map((line) => line.textContent ?? '');
    expect(readableLines).toContain('Because Petitioner 1 was never heard.');
    expect(container.textContent).not.toContain('Zorvan');
    expect(screen.getByRole('button', { name: 'View exact technical text' })).toHaveAttribute('aria-expanded', 'false');
  });

  // The chips follow the masker's numbering (buildMaskMapFromParties), never the order of the body's party rows: the
  // body lists hidden words among the parties and carries no relatives and no chosen-role flag.
  const chipsOf = (container: HTMLElement): Record<string, string> => Object.fromEntries(
    [...container.querySelectorAll('[data-token]')].map((chip) => [chip.getAttribute('data-token') ?? '', chip.textContent ?? '']));
  const factLines = (container: HTMLElement): string[] => {
    const part = screen.getByRole('heading', { level: 3, name: 'Facts being sent' }).parentElement as HTMLElement;
    expect(container.contains(part)).toBe(true);
    return [...part.querySelectorAll('li')].map((li) => li.textContent ?? '');
  };

  it('shows a hidden word stored between parties as a hidden name not in Parties and names every party by the masked number', () => {
    const m = matter({
      parties: [
        { id: 'pa', role: 'petitioner', order: 1, name: NAME, aliases: [], description: 'teacher' },
        { id: 'hw', role: 'other_person', order: 2, name: 'Vellmora', aliases: [], description: '', hidden: true },
        { id: 'pb', role: 'respondent', order: 3, name: 'Tarnel Brixwood', aliases: [], description: 'officer' },
        { id: 'pc', role: 'respondent', order: 4, name: 'Ossian Velkmarsh', aliases: [], description: 'clerk' },
      ],
      facts: [{ id: 'f1', text: `${NAME} met Tarnel Brixwood and Ossian Velkmarsh at Vellmora.`, source: 'advocate',
        status: 'confirmed', quote: null, createdAt: NOW }],
      chronology: [],
    });
    const json = maskedDraft(m);
    // The masker numbers the real parties first and the hidden word last.
    expect(json).toContain('[[PARTY_1]] met [[PARTY_2]] and [[PARTY_3]] at [[PARTY_4]].');
    const { container } = render(<SentContent json={json} parties={partiesOf(m)} />);
    expect(chipsOf(container)).toEqual({
      '[[PARTY_1]]': 'Petitioner 1', '[[PARTY_2]]': 'Respondent 1', '[[PARTY_3]]': 'Respondent 2',
    });
    expect(factLines(container)).toContain('Petitioner 1 met Respondent 1 and Respondent 2 at Hidden name 4 (not in Parties).');
    expect(container.querySelector('[data-token="[[PARTY_4]]"]')).toBeNull();
    expect(container.textContent).not.toContain('Other person');
    expect(container.textContent).not.toContain('Vellmora');
  });

  it('gives a party whose role is not chosen no chip and does not count it among the role numbers', () => {
    const m = matter({
      parties: [
        { id: 'pa', role: 'petitioner', order: 1, name: NAME, aliases: [], description: 'teacher', roleChosen: false },
        { id: 'pb', role: 'petitioner', order: 2, name: 'Tarnel Brixwood', aliases: [], description: 'officer' },
      ],
      facts: [{ id: 'f1', text: `${NAME} wrote to Tarnel Brixwood.`, source: 'advocate', status: 'confirmed', quote: null,
        createdAt: NOW }],
      chronology: [],
    });
    const json = maskedDraft(m);
    expect(json).toContain('[[PARTY_1]] wrote to [[PARTY_2]].');
    const { container } = render(<SentContent json={json} parties={partiesOf(m)} />);
    expect(chipsOf(container)).toEqual({ '[[PARTY_2]]': 'Petitioner 1' });
    expect(factLines(container)).toContain('Hidden name 1 (Petitioner) wrote to Petitioner 1.');
  });

  it('never gives a relative named inside a party entry the label of a party', () => {
    const m = matter({
      parties: [
        { id: 'pa', role: 'petitioner', order: 1, name: `${NAME} S/o Balmir Qoshelle`, aliases: [], description: 'teacher' },
        { id: 'pb', role: 'respondent', order: 2, name: 'Tarnel Brixwood', aliases: [], description: 'officer' },
      ],
      facts: [{ id: 'f1', text: `Balmir Qoshelle saw Tarnel Brixwood.`, source: 'advocate', status: 'confirmed',
        quote: null, createdAt: NOW }],
      chronology: [],
    });
    const json = maskedDraft(m);
    // The relative takes the number after the parties.
    expect(json).toContain('[[PARTY_3]] saw [[PARTY_2]].');
    const { container } = render(<SentContent json={json} parties={partiesOf(m)} />);
    expect(chipsOf(container)['[[PARTY_3]]']).toBeUndefined();
    expect(chipsOf(container)['[[PARTY_2]]']).toBe('Respondent 1');
    expect(factLines(container)).toContain('Hidden name 3 (not in Parties) saw Respondent 1.');
    expect(container.textContent).not.toContain('Qoshelle');
  });

  it('reads a party mark in another case and with Devanagari digits as a hidden name, never raw code', () => {
    const m = matter();
    const json = maskedDraft(m).split('[[PARTY_1]]').join('[[ party_१ ]]');
    const { container } = render(<SentContent json={json} parties={partiesOf(m)} />);
    expect(factLines(container)).toContain('Hidden name 1 (Petitioner) paid the fee on 3 March 2030.');
    expect(chipsOf(container)).toEqual({});
  });

  it('draws no chip at all when no register is handed in', () => {
    const { container } = render(<SentContent json={maskedDraft()} />);
    expect(container.querySelector('[data-token]')).toBeNull();
    expect(factLines(container)).toContain('Hidden name 1 (not in Parties) paid the fee on 3 March 2030.');
  });

  it('puts words the body carries without a heading of their own under "Also sent"', () => {
    const json = JSON.stringify({ sectionId: 'facts', id: 'x1', note: { words: 'An odd line the body carries.' } });
    render(<SentContent json={json} />);
    const heading = screen.getByRole('heading', { level: 3, name: 'Also sent' });
    expect(heading.parentElement?.textContent).toContain('An odd line the body carries.');
    expect(heading.parentElement?.textContent).not.toContain('x1');
  });

  it('names a section added by a document type definition by its title in English', () => {
    const json = JSON.stringify({
      sectionId: 'para_wise_reply',
      context: [{ sectionId: 'para_wise_reply', paragraphs: [{ text: 'Invented context paragraph.' }] }],
    });
    render(<SentContent json={json} />);
    expect(screen.getByText('Para-wise reply to the writ petition')).toBeInTheDocument();
    expect(screen.queryByText('para_wise_reply')).toBeNull();
    expect(screen.getByRole('heading', { level: 3,
      name: 'Other section, for context: Para-wise reply to the writ petition' })).toBeInTheDocument();
  });

  it('reads a paragraph reference in context as the printed label, or the neutral words, never the list position', () => {
    const json = JSON.stringify({
      sectionId: 'grounds',
      context: [{ sectionId: 'grounds', paragraphs: [
        { id: 'g1', text: 'A ground lettered on the paper.' },
        { id: 'g2', text: 'See {{para:g1}} for the reason.' },
      ] }],
    });
    const plain = render(<SentContent json={json} />);
    expect(plain.container.textContent).toContain('See an earlier paragraph for the reason.');
    expect(plain.container.textContent).not.toContain('paragraph 1');
    plain.unmount();
    const labelled = render(<SentContent json={json} contextLabels={new Map([['g1', 'A']])} />);
    expect(labelled.container.textContent).toContain('See paragraph A for the reason.');
    expect(labelled.container.textContent).not.toContain('paragraph 1');
  });

  it('names a section added by a document type definition by its title in Hindi', () => {
    const json = JSON.stringify({
      sectionId: 'para_wise_reply',
      context: [{ sectionId: 'para_wise_reply', paragraphs: [{ text: 'Invented context paragraph.' }] }],
    });
    renderHindi(<SentContent json={json} />);
    expect(screen.getByText('रिट याचिका का पैरा-वार उत्तर')).toBeInTheDocument();
    expect(screen.queryByText('para_wise_reply')).toBeNull();
    expect(screen.getByRole('heading', { level: 3,
      name: 'संदर्भ के लिए अन्य खंड: रिट याचिका का पैरा-वार उत्तर' })).toBeInTheDocument();
  });

  it('names the reply of a replication and of a rejoinder in each paper’s own words', () => {
    const body = (docType: string, sectionId: string, context: string): string => JSON.stringify({
      docType, sectionId,
      current: { paragraphs: [{ text: 'Invented paragraph.' }] },
      context: [{ sectionId: context, paragraphs: [{ text: 'Invented context paragraph.' }] }],
    });
    const replication = render(<SentContent json={body('replication', 'reply', 'verification')} />);
    expect(screen.getByText('Reply to the written statement')).toBeInTheDocument();
    expect(screen.queryByText('Reply to the replication')).toBeNull();
    replication.unmount();
    const verification = render(<SentContent json={body('replication', 'verification', 'reply')} />);
    expect(screen.getByRole('heading', { level: 3,
      name: 'Other section, for context: Reply to the written statement' })).toBeInTheDocument();
    verification.unmount();
    const rejoinder = render(<SentContent json={body('rejoinder', 'reply', 'rejoinder_affidavit')} />);
    expect(screen.getByText('Reply to the replication')).toBeInTheDocument();
    rejoinder.unmount();
    renderHindi(<SentContent json={body('replication', 'reply', 'verification')} />);
    expect(screen.getByText('लिखित कथन का उत्तर')).toBeInTheDocument();
    expect(screen.queryByText('प्रत्युत्तर का उत्तर')).toBeNull();
  });

  it('reads the new headings in Hindi', () => {
    const json = JSON.stringify({ matter: { reliefSought: 'quash', stay: { sought: true, interimRelief: 'stay' } },
      extra: 'more' });
    renderHindi(<SentContent json={json} />);
    expect(screen.getByRole('heading', { name: 'माँगी गई राहत' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'अंतरिम राहत' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'यह भी भेजा जाएगा' })).toBeInTheDocument();
  });

  it('shows every document-type question in the language the question box shows, all 19 types', () => {
    const hiT = (key: string): string => translate('hi', key);
    const enT = (key: string): string => translate('en', key);
    for (const definition of ALL_DEFINITIONS) {
      const answers = definition.questions.map((question) => ({
        question: question.label,
        answer: question.kind === 'yes_no' ? 'Yes' : 'Invented typed answer',
      }));
      const json = JSON.stringify({ task: 'draft_section', docType: definition.id, matter: { answers } });
      const hindi = renderHindi(<SentContent json={json} />);
      const shownHindi = hindi.container.textContent ?? '';
      for (const question of definition.questions) {
        const label = docQuestionName(definition.id, question, hiT);
        const answer = question.kind === 'yes_no' ? hiT('doctype.answer.yes') : 'Invented typed answer';
        expect(shownHindi, `${definition.id}.${question.key} in Hindi`).toContain(`${label} — ${answer}`);
      }
      expect(hindi.container.textContent).not.toContain('Invented question');
      hindi.unmount();
      const english = render(<SentContent json={json} />);
      const shownEnglish = english.container.textContent ?? '';
      for (const question of definition.questions) {
        const label = docQuestionName(definition.id, question, enT);
        const answer = question.kind === 'yes_no' ? 'Yes' : 'Invented typed answer';
        expect(shownEnglish, `${definition.id}.${question.key} in English`).toContain(`${label} — ${answer}`);
      }
      english.unmount();
    }
  });

  it('shows the Hindi question and Yes/No word while keeping the answer as typed and the sent json English', () => {
    const hi = (key: string): string => translate('hi', key);
    const json = JSON.stringify({
      task: 'draft_section', docType: 'substitution_application',
      matter: {
        answers: [
          { question: 'Which party has died?', answer: 'Which party has died?' },
          { question: 'Is setting aside of abatement also sought?', answer: 'Yes' },
          { question: 'A question from an older draft', answer: 'An old stored answer' },
        ],
      },
    });
    renderHindi(<SentContent json={json} />);
    expect(screen.getByText(`${hi('doctype.question.deceased_party')} — Which party has died?`))
      .toBeInTheDocument();
    expect(screen.getByText(`${hi('doctype.question.setting_aside_abatement')} — ${hi('doctype.answer.yes')}`))
      .toBeInTheDocument();
    expect(screen.getByText('A question from an older draft — An old stored answer')).toBeInTheDocument();
    // The body that will be sent still holds the English question label and the stored Yes.
    expect(json).toContain('"question":"Which party has died?"');
    expect(json).toContain('"answer":"Yes"');
    expect(json).not.toContain(hi('doctype.question.deceased_party'));
  });

  it('keeps the outgoing body byte for byte the same on the English and Hindi screens', () => {
    // Decision: the screen language changes only the labels read aloud; the bytes built for sending never read it.
    // The body is made by the production path: the register's map, the names the answers hold hidden too, then the
    // outgoing builder, exactly as the send preview gets it.
    const hi = (key: string): string => translate('hi', key);
    const m = matter({
      docTypeId: 'substitution_application',
      docAnswers: { deceased_party: 'Shri Zendrik Vexmoor', setting_aside_abatement: true },
    });
    const buildBody = (): string => {
      const request = buildDocRequest({
        matter: m, matterId: 'mat-1', docType: 'substitution_application', sectionId: 'application',
        instruction: null, requestId: 'req-1', passageText,
      });
      const map = withRequestHidden(mapOf(m), definitionFor('substitution_application'), m, request);
      const built = buildOutgoing('model', request as never, map);
      if (!built.ok) throw new Error(`refused: ${built.code}`);
      return built.body.json;
    };
    const englishBody = buildBody();
    const english = render(<SentContent json={englishBody} parties={partiesOf(m)} docType="substitution_application" />);
    const shownEnglish = english.getByLabelText('Body to be sent').textContent;
    const englishScreen = english.container.textContent ?? '';
    english.unmount();
    const hindiBody = buildBody();
    const hindi = renderHindi(<SentContent json={hindiBody} parties={partiesOf(m)} docType="substitution_application" />);
    const shownHindi = hindi.getByLabelText(hi('sections.preview.body')).textContent;
    const hindiScreen = hindi.container.textContent ?? '';
    expect(hindiBody).toBe(englishBody);
    expect(shownHindi).toBe(shownEnglish);
    expect(shownHindi).toBe(englishBody);
    // The invented name the advocate typed into an answer, not in the register, never leaves in the request.
    for (const body of [englishBody, hindiBody]) {
      expect(body).not.toContain('Zendrik');
      expect(body).not.toContain('Vexmoor');
    }
    expect(englishScreen).not.toContain('Vexmoor');
    expect(hindiScreen).not.toContain('Vexmoor');
    expect(englishScreen).toContain('Which party has died? — ');
    expect(englishScreen).toContain('Is setting aside of abatement also sought? — Yes');
    expect(hindiScreen).toContain(`${hi('doctype.question.deceased_party')} — `);
    expect(hindiScreen).toContain(`${hi('doctype.question.setting_aside_abatement')} — ${hi('doctype.answer.yes')}`);
    expect(hindiScreen).not.toContain('Is setting aside of abatement also sought? — Yes');
  });

  it('shows the document type by its name in English and Hindi, never its raw id', () => {
    const json = JSON.stringify({ task: 'draft_section', docType: 'substitution_application',
      sectionId: 'application', matter: { answers: [{ question: 'Which party has died?', answer: 'Invented person' }] } });
    const english = render(<SentContent json={json} />);
    const alsoPart = english.container.querySelectorAll('.sent-content__part');
    const readableEnglish = [...alsoPart].map((part) => part.textContent ?? '').join('\n');
    expect(readableEnglish).toContain(`Document type: ${docTypeName('substitution_application', translate.bind(null, 'en'))}`);
    expect(readableEnglish).not.toContain('Document type: substitution_application');
    english.unmount();
    const hiT = (key: string): string => translate('hi', key);
    const hindi = renderHindi(<SentContent json={json} />);
    const readableHindi = [...hindi.container.querySelectorAll('.sent-content__part')]
      .map((part) => part.textContent ?? '').join('\n');
    expect(readableHindi).toContain(`${hiT('doctype.label')}: ${docTypeName('substitution_application', hiT)}`);
    expect(readableHindi).not.toContain('substitution_application');
    // The exact body behind the fold keeps the stored id.
    expect(json).toContain('"docType":"substitution_application"');
  });

  it('keeps the label on an unknown document type id and shows the id as it is', () => {
    const json = JSON.stringify({ task: 'draft_section', docType: 'future_invented_type', sectionId: 'application' });
    const english = render(<SentContent json={json} />);
    expect(english.getByText('Document type: future_invented_type')).toBeInTheDocument();
    english.unmount();
    const hiT = (key: string): string => translate('hi', key);
    renderHindi(<SentContent json={json} />);
    expect(screen.getByText(`${hiT('doctype.label')}: future_invented_type`)).toBeInTheDocument();
  });

  it('names the stay for a stay section drafted inside a writ petition, as shown here only and not sent', () => {
    for (const sectionId of ['stay_application', 'stay_affidavit']) {
      const json = JSON.stringify({ task: 'draft_section', matterId: 'mat-1', requestId: 'req-1', sectionId, matter: {} });
      const english = render(<SentContent json={json} docType="petition" />);
      const notSent = english.container.querySelector('.sent-content__not-sent')?.textContent ?? '';
      expect(notSent, sectionId).toContain(`Document type: ${docTypeName('stay', (key) => translate('en', key))}`);
      expect(notSent, sectionId).not.toContain(docTypeName('petition', (key) => translate('en', key)));
      expect(notSent, sectionId).toContain('shown here only, not sent');
      english.unmount();
      const hiT = (key: string): string => translate('hi', key);
      const hindi = renderHindi(<SentContent json={json} docType="petition" />);
      const notSentHi = hindi.container.querySelector('.sent-content__not-sent')?.textContent ?? '';
      expect(notSentHi, sectionId).toContain(`${hiT('doctype.label')}: ${docTypeName('stay', hiT)}`);
      expect(notSentHi, sectionId).not.toContain(docTypeName('petition', hiT));
      expect(notSentHi, sectionId).toContain(hiT('stagesix_sheet.type_not_sent'));
      hindi.unmount();
    }
    // A petition's own section keeps the petition's name.
    const facts = render(<SentContent json={JSON.stringify({ task: 'draft_section', sectionId: 'facts', matter: {} })} docType="petition" />);
    expect(facts.container.querySelector('.sent-content__not-sent')?.textContent ?? '')
      .toContain(`Document type: ${docTypeName('petition', (key) => translate('en', key))}`);
  });

  it('builds the byte-identical body for every document type and reads it the same in both languages', () => {
    const hiT = (key: string): string => translate('hi', key);
    for (const definition of ALL_DEFINITIONS) {
      const answers: Record<string, string | boolean> = {};
      for (const question of definition.questions ?? []) {
        answers[question.key] = question.kind === 'yes_no' ? true : 'Invented typed answer';
      }
      const m = matter({ docTypeId: definition.id, docAnswers: answers });
      const section = definition.sections[0];
      if (section === undefined) continue;
      const buildBody = (): string => JSON.stringify(maskDeep(
        V1_DOC_TYPES.includes(definition.id)
          ? buildSectionRequest({ m, matterId: 'mat-1', sectionId: section.key as never, instruction: null,
            requestId: 'req-1', passageText })
          : buildDocRequest({ matter: m, matterId: 'mat-1', docType: definition.id, sectionId: section.key,
            instruction: null, requestId: 'req-1', passageText }), mapOf(m)));
      const before = buildBody();
      // The send preview hands the workspace's type to the summary as a label: a petition or a stay, whose body
      // names no type, is named too, and the bytes stay the same.
      const english = render(<SentContent json={before} parties={partiesOf(m)} docType={definition.id} />);
      const shownEnglish = english.getByLabelText('Body to be sent').textContent;
      expect(shownEnglish, `${definition.id} English bytes`).toBe(before);
      expect(english.container.textContent ?? '', `${definition.id} type name in English`)
        .toContain(`Document type: ${docTypeName(definition.id, (key) => translate('en', key))}`);
      // The type is listed under "Also sent" only when the body itself sends it; otherwise it is marked as not sent.
      const typeLine = `Document type: ${docTypeName(definition.id, (key) => translate('en', key))}`;
      const sendsType = JSON.parse(before).docType !== undefined;
      const alsoHeading = english.queryByRole('heading', { level: 3, name: 'Also sent' });
      const alsoText = alsoHeading?.closest('section')?.textContent ?? '';
      const notSent = english.container.querySelector('.sent-content__not-sent')?.textContent ?? '';
      if (sendsType) {
        expect(alsoText, `${definition.id} sent type under Also sent`).toContain(typeLine);
        expect(notSent, `${definition.id} no not-sent line`).toBe('');
      } else {
        expect(alsoText, `${definition.id} unsent type not under Also sent`).not.toContain(typeLine);
        expect(notSent, `${definition.id} unsent type marked`).toContain(typeLine);
        expect(notSent, `${definition.id} unsent type marked`).toContain('shown here only, not sent');
      }
      english.unmount();
      const hindi = renderHindi(<SentContent json={before} parties={partiesOf(m)} docType={definition.id} />);
      const shownHindi = hindi.getByLabelText(hiT('sections.preview.body')).textContent;
      expect(shownHindi, `${definition.id} Hindi bytes`).toBe(before);
      expect(buildBody(), `${definition.id} rebuilt bytes`).toBe(before);
      expect(hindi.container.textContent ?? '', `${definition.id} type name in Hindi`)
        .toContain(`${hiT('doctype.label')}: ${docTypeName(definition.id, hiT)}`);
      hindi.unmount();
    }
  });
});
