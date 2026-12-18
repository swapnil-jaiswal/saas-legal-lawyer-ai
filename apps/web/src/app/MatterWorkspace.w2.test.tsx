// Piece W2: the Entry folds, the Add a party link, the Export order and its repair links, and Open the paragraph.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { MatterBodyV1, Paragraph, Party, SectionDraft, SectionId } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import type { HindiSoundTyping } from './useHindiSound';

const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: ['Zorvan', 'Quillfeather'].join(' '), aliases: [], description: '' },
  { id: 'p2', role: 'respondent', order: 2, name: ['Mirel', 'Tandakar'].join(' '), aliases: [], description: '' },
];
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({ ...emptyMatter(), parties, ...over });
const para = (id: string, text: string): Paragraph => ({ id, text, factIds: [], basis: 'records' });
const section = (sectionId: SectionId, paragraphs: Paragraph[]): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null, paragraphs }],
});
const exportable = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => matter({
  sections: {
    facts: section('facts', [para('f1', 'An invented fact of this draft.')]),
    grounds: section('grounds', [para('g1', 'An invented ground of this draft.')]),
  },
  ...over,
});
// A sworn paragraph with no basis blocks the download (sworn_basis), with the repair link to Sections.
const swornWithoutBasis = (sectionId: SectionId): SectionDraft => ({
  sectionId, status: 'approved', currentRev: 1, staleBecause: null,
  revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-p1`, text: 'An invented sworn paragraph.', factIds: [], basis: null }] }],
});

const foldButton = (prefix: RegExp): HTMLElement => {
  const found = screen.getAllByRole('button', { name: prefix })
    .find((element) => element.hasAttribute('aria-expanded'));
  if (found === undefined) throw new Error(`no fold button for ${String(prefix)}`);
  return found;
};

// One stable helper object outside render: the workspace never rebuilds it while the draft is open.
const HINDI: HindiSoundTyping = {
  on: false,
  setOn: () => undefined,
  onKeyDown: () => false,
  convertField: () => undefined,
  convertLastField: () => false,
};

const tick = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

const mount = (body: Record<string, unknown>, o: { hindi?: boolean } = {}) => {
  const s = fakeStore([record({ id: 'd1', title: 'Invented draft', docType: 'petition' }, body)]);
  const view = render(
    <MatterWorkspace
      draftId="d1"
      store={s.store}
      deviceId={DEVICE}
      templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com"
      getIdToken={() => 'fake-id-token'}
      accountKey="sub-0001"
      fetchImpl={vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch}
      now={() => NOW}
      newId={() => 'id-1'}
      onRelayCall={() => undefined}
      onClose={() => undefined}
      {...(o.hindi === true ? { hindiSound: HINDI } : {})}
    />,
  );
  return { ...s, view };
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('W2: Entry in folding groups', () => {
  it('opens the four empty groups and keeps the paste box always open, with the typing options fold', async () => {
    mount({}, { hindi: true });
    await tick(20);

    for (const name of [/^Case and court details/, /^Parties/, /^Import/, /^Facts and dates/]) {
      expect(foldButton(name).getAttribute('aria-expanded')).toBe('true');
    }
    expect(screen.getByText('Court and case number needed')).toBeTruthy();
    expect(screen.getAllByText('No parties yet').length).toBeGreaterThan(0);
    expect(screen.getByText('Nothing imported yet')).toBeTruthy();
    expect(screen.getByText('No facts or dates yet')).toBeTruthy();
    // The paste box and its main button are never folded.
    expect(screen.getByLabelText('Bare facts')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Review masked text' })).not.toBeNull();
    // The Hindi switch stays in sight and its help folds behind Typing options.
    expect(screen.getByRole('checkbox', { name: 'Type Hindi by sound' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Typing options' }).getAttribute('aria-expanded')).toBe('false');
  });

  it('closes the four groups when filled, shows one-line summaries and lets each be opened again', async () => {
    mount(matter({
      caseDetails: { court: 'Invented Court', caseNumber: 'W.P. 1/2026' },
      impugnedOrder: { text: 'An invented order.', date: null, authority: '', reference: '' },
      facts: [{ id: 'f1', text: 'An invented fact.', source: 'advocate', status: 'confirmed', quote: null, createdAt: NOW }],
      chronology: [{ id: 'c1', date: null, dateText: '3 March 2026', event: 'An invented event.', factIds: [], annexureId: null, quote: null, status: 'proposed' }],
    }));
    await tick(20);

    for (const name of [/^Case and court details/, /^Parties/, /^Import/, /^Facts and dates/]) {
      expect(foldButton(name).getAttribute('aria-expanded')).toBe('false');
    }
    expect(screen.getByText('Court and case number filled')).toBeTruthy();
    expect(screen.getByText('2 parties')).toBeTruthy();
    expect(screen.getByText('Order text or a paper is added')).toBeTruthy();
    expect(screen.getByText('1 facts, 1 dates')).toBeTruthy();
    // A closed group keeps its body out of the document.
    expect(screen.queryByRole('heading', { name: 'Party register' })).toBeNull();

    fireEvent.click(foldButton(/^Parties/));
    expect(foldButton(/^Parties/).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('heading', { name: 'Party register' })).toBeTruthy();
  });

  it('opens the parties fold and focuses the register Add button from the calm Add a party link', async () => {
    mount({});
    await tick(20);
    // Close the parties fold while the register is still empty.
    fireEvent.click(foldButton(/^Parties/));
    expect(foldButton(/^Parties/).getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(screen.getByRole('button', { name: 'Add a party' }));
    expect(foldButton(/^Parties/).getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement?.id).toBe('party-register-add');
  });
});

describe('W2: Export tab order, repair links and Return to checks', () => {
  it('reads document and paper, checks, Before filing, then Download, and follows a repair link to its tab', async () => {
    mount(matter({ sections: { affidavit: swornWithoutBasis('affidavit') } }));
    await tick(20);
    fireEvent.click(screen.getByRole('tab', { name: 'Export' }));
    await tick(20);

    const documentAndPaper = screen.getByRole('region', { name: 'Export' });
    const checks = screen.getByRole('region', { name: 'Before the file is written' });
    const checklist = screen.getByRole('region', { name: 'Before filing' });
    const download = screen.getByRole('button', { name: 'Download' });
    const before = (first: HTMLElement, second: HTMLElement): boolean =>
      (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(before(documentAndPaper, checks)).toBe(true);
    expect(before(checks, checklist)).toBe(true);
    expect(before(checklist, download)).toBe(true);
    expect((download as HTMLButtonElement).disabled).toBe(true);

    const sectionsRepair = screen.getByRole('button', { name: 'Fix this in Sections' });
    fireEvent.click(sectionsRepair);
    expect(screen.getByRole('tab', { name: 'Sections' }).getAttribute('aria-selected')).toBe('true');
  });

  it('shows a quiet Return to checks under a blocked Export that opens the Authorities tab, and none when allowed', async () => {
    mount(matter({ sections: { affidavit: swornWithoutBasis('affidavit') } }));
    await tick(20);
    fireEvent.click(screen.getByRole('tab', { name: 'Export' }));
    await tick(20);
    const back = screen.getByRole('button', { name: 'Return to checks' });
    expect(back.className).toContain('btn-quiet');
    fireEvent.click(back);
    expect(screen.getByRole('tab', { name: 'Authorities' }).getAttribute('aria-selected')).toBe('true');
    cleanup();

    mount(exportable());
    await tick(20);
    fireEvent.click(screen.getByRole('tab', { name: 'Export' }));
    await tick(20);
    expect(screen.queryByRole('button', { name: 'Return to checks' })).toBeNull();
    expect((screen.getByRole('button', { name: 'Download' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('keeps the checklist and the repair link on a document type screen as well', async () => {
    const s = fakeStore([record({ id: 'd1', title: 'Invented application', docType: 'misc_application' },
      matter({ docTypeId: 'misc_application',
        sections: { application_affidavit: swornWithoutBasis('application_affidavit' as SectionId) } }))]);
    render(
      <MatterWorkspace draftId="d1" store={s.store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
        relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
        fetchImpl={vi.fn(async () => new Response('{}', { status: 500 })) as unknown as typeof fetch}
        now={() => NOW} newId={() => 'id-1'} onRelayCall={() => undefined} onClose={() => undefined} />,
    );
    await tick(20);
    fireEvent.click(screen.getByRole('tab', { name: 'Export' }));
    await tick(20);
    const checks = screen.getByRole('heading', { name: 'Before the file is written' });
    const checklist = screen.getByRole('region', { name: 'Before filing' });
    const download = screen.getByRole('button', { name: 'Download' });
    expect((checks.compareDocumentPosition(checklist) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0).toBe(true);
    expect((checklist.compareDocumentPosition(download) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0).toBe(true);
    expect(screen.getByRole('button', { name: 'Fix this in Sections' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Return to checks' })).toBeTruthy();
  });
});

describe('W2: Open the paragraph from a contradiction', () => {
  it('opens the Sections tab on the paragraph\'s own document and focuses the paragraph', async () => {
    mount(matter({
      sections: {
        stay_application: section('stay_application', [para('p1', 'The order was passed on 3 March 2026.')]),
      },
    }));
    await tick(20);
    fireEvent.click(screen.getByRole('tab', { name: 'Questions' }));
    await tick(20);

    const list = screen.getByRole('list', { name: 'Contradictions' });
    const row = within(list).getAllByRole('listitem')[0]!;
    expect(row.textContent).toContain('3 March 2026');
    fireEvent.click(within(row).getByRole('button', { name: 'Open the paragraph' }));
    await tick(20);

    expect(screen.getByRole('tab', { name: 'Sections' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Stay application' }).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement?.id).toBe('paragraph-p1');
  });
});
