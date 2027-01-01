// Piece W2: the Entry folds, the Add a party link, the Export order and its repair links, and Open the paragraph.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { MatterBodyV1, Paragraph, Party, SectionDraft, SectionId } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DETAIL_LABELS } from '@arzi/core/printedTexts';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { forgetWaitingImport } from './useImport';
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

// Waits for the workspace state the test needs, flushing the pending store read and React updates without moving the
// fake clock.
const waitForState = async (ready: () => boolean): Promise<void> => {
  for (let attempt = 0; attempt < 100 && !ready(); attempt += 1) {
    await act(async () => { await Promise.resolve(); });
  }
  if (!ready()) throw new Error('the workspace did not reach the expected state');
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
  // A waiting import is kept by draft id outside the component: the test draft id is reused, so it is cleared here.
  forgetWaitingImport('d1');
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('W2: the Brief in steps', () => {
  it('opens every step fold and keeps the paste box in sight, with the typing options fold closed', async () => {
    mount({}, { hindi: true });
    await waitForState(() => screen.queryByLabelText('Bare facts') !== null);

    // On the narrow layout the eight steps of Brief are stacked folds, all open at first.
    for (const name of [/^Overview/, /^The order and the facts/, /^Parties/, /^Questions about the case/,
      /^Court and counsel/, /^Annexures/, /^Check facts and dates/, /^Hearing diary/]) {
      expect(foldButton(name).getAttribute('aria-expanded')).toBe('true');
    }
    expect(screen.getByLabelText('Bare facts')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Check what will be sent' })).not.toBeNull();
    expect(screen.getByRole('heading', { name: 'Party register' })).toBeTruthy();
    expect(screen.getByText('No parties yet')).toBeTruthy();
    // The Hindi switches sit in one quiet line, "Typing in Hindi", under the order box; for an English draft it is
    // closed at first, and its opening shows the switch, its help still behind "How it works" (final design check,
    // item 6: once one quiet line under the order box, its hint and example behind the disclosure).
    const typing = screen.getByRole('button', { name: 'Typing in Hindi' });
    expect(typing.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('checkbox', { name: 'Type Hindi with English letters' })).toBeNull();
    fireEvent.click(typing);
    const hindi = screen.getByRole('checkbox', { name: 'Type Hindi with English letters' });
    expect(hindi).toBeTruthy();
    expect(screen.getByRole('button', { name: 'How it works' }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByText(/Type a Hindi word in English letters/)).not.toBeVisible();
    // Review 24, Sol 3: the quiet line is the very next block under the order field, before the bare facts.
    const orderBox = screen.getByLabelText('Impugned order');
    const factsBox = screen.getByLabelText('Bare facts');
    const toggle = typing.closest('section') as HTMLElement;
    const orderField = orderBox.closest('div') as HTMLElement;
    expect(orderField.nextElementSibling).toContainElement(toggle);
    expect(orderField.nextElementSibling?.nextElementSibling).toContainElement(factsBox);
    // "Summarise a document" stands in the same column as "Check what will be sent" (item 8).
    const check = screen.getByRole('button', { name: 'Check what will be sent' });
    const read = screen.getByRole('button', { name: 'Summarise a document' });
    expect(read.parentElement).toBe(check.parentElement);
    expect((check.parentElement as HTMLElement).style.gap).toBe('8px');
    const before = (first: HTMLElement, second: HTMLElement): boolean =>
      (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(before(toggle, factsBox)).toBe(true);
    expect(before(factsBox, check)).toBe(true);
    expect(before(toggle, check)).toBe(true);
    expect(before(toggle, read)).toBe(true);
  });

  it('closes a step fold and opens it again, keeping its body mounted while closed', async () => {
    mount({});
    await tick(20);

    fireEvent.click(foldButton(/^Parties/));
    expect(foldButton(/^Parties/).getAttribute('aria-expanded')).toBe('false');
    // A closed step keeps its body hidden, not unmounted.
    expect(screen.queryByRole('heading', { name: 'Party register' })).toBeNull();
    expect(document.getElementById('step-parties')).toHaveAttribute('hidden');

    fireEvent.click(foldButton(/^Parties/));
    expect(foldButton(/^Parties/).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('heading', { name: 'Party register' })).toBeTruthy();
  });

  it('moves to the parties step and focuses the register Add button from the calm Add a party link', async () => {
    mount({});
    await tick(20);

    fireEvent.click(screen.getByRole('button', { name: 'Add a party' }));
    await tick(20);
    expect(document.activeElement?.id).toBe('party-register-add');
  });

  it('keeps typed import text while its step is closed and shows an import that waits', async () => {
    mount({});
    await tick(20);
    // The Import panel sits under "Upload the order" in the order box of the order step.
    fireEvent.click(screen.getByRole('button', { name: 'Upload the order' }));
    fireEvent.change(screen.getByLabelText('Paste text'), { target: { value: 'An invented order pasted, not yet imported.' } });
    // Fold the order step away: the box stays mounted with its words.
    fireEvent.click(foldButton(/^The order and the facts/));
    expect(foldButton(/^The order and the facts/).getAttribute('aria-expanded')).toBe('false');
    expect(document.getElementById('step-order')).toHaveAttribute('hidden');
    expect((screen.getByLabelText('Paste text') as HTMLTextAreaElement).value).toBe('An invented order pasted, not yet imported.');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Import pasted text', hidden: true }));
    });
    await tick(50);
    // The import that waits opens its step by itself (an import question is never hidden behind a closed fold), so
    // it is in sight with its Keep and Discard without a second press on the fold.
    expect(foldButton(/^The order and the facts/).getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById('step-order')).not.toHaveAttribute('hidden');
    expect(screen.getByRole('button', { name: 'Keep imported text' })).toBeVisible();
    // Drop it again so the pending text of this test is not left on the draft for the next one.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Discard imported text' }));
    });
    await tick(50);
  });

  it("shows the case details in the groups the screen marks as needed and later", async () => {
    mount(matter({ caseDetails: { court: 'Invented Court', caseNumber: 'W.P. 1/2026' } }));
    await tick(20);
    // Court and case number alone do not fill what is needed for the file: bench and the advocate's name still show as fields.
    expect(screen.getByText('Needed for the file')).toBeTruthy();
    expect(screen.getByText('Will appear blank in Word')).toBeTruthy();
    cleanup();
    const allDetails = { ...Object.fromEntries(DETAIL_LABELS.map(({ field, label }) => [field, `Invented ${label}`])),
      applicationNumber: 'Invented application' };
    mount(matter({ caseDetails: allDetails }));
    await tick(20);
    expect(screen.queryByText('Needed for the file')).toBeNull();
    expect(screen.queryByText('Will appear blank in Word')).toBeNull();
  });
});

describe('W2: Export tab order, repair links and Return to checks', () => {
  it('reads Download, then document and paper, checks and Before filing, and follows a repair link to its tab', async () => {
    mount(matter({ sections: { affidavit: swornWithoutBasis('affidavit') } }));
    await tick(20);
    fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    await tick(20);

    const download = screen.getByRole('button', { name: 'Download Word file' });
    const picker = screen.getByRole('combobox', { name: 'Document' });
    const more = foldButton(/^More checks and settings$/);
    const before = (first: HTMLElement, second: HTMLElement): boolean =>
      (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    // The shorter screen: Download comes first, then the document picker, then the one fold; the fold, closed at
    // first, holds the checks, the settings and the Before filing checklist.
    expect(before(download, picker)).toBe(true);
    expect(before(picker, more)).toBe(true);
    expect((download as HTMLButtonElement).disabled).toBe(true);
    expect(more).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(more);
    const checklist = screen.getByRole('region', { name: 'Before filing' });
    expect(before(more, checklist)).toBe(true);

    // The unsworn affidavit blocks twice (sworn_basis and verification_missing) and both name the Draft screen as
    // their repair, so one link stands on each of those two rows in the verdict above.
    const sectionsRepairs = screen.getAllByRole('button', { name: 'Repair in Draft' });
    expect(sectionsRepairs.length).toBeGreaterThan(0);
    fireEvent.click(sectionsRepairs[0]!);
    expect(screen.getByRole('tab', { name: 'Draft' }).getAttribute('aria-selected')).toBe('true');
  });

  it('shows no Return to checks on Export itself, even while the file is blocked', async () => {
    mount(matter({ sections: { affidavit: swornWithoutBasis('affidavit') } }));
    await tick(20);
    fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    await tick(20);
    // The block is named in the red verdict above; the row link stands in the checks fold.
    expect(screen.getAllByRole('button', { name: 'Repair in Draft' }).length).toBeGreaterThan(0);
    fireEvent.click(foldButton(/^More checks and settings$/));
    expect(screen.getByRole('heading', { name: 'Before the file is written' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Return to checks' })).toBeNull();
    cleanup();

    mount(exportable());
    await tick(20);
    fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    await tick(20);
    expect(screen.queryByRole('button', { name: 'Return to checks' })).toBeNull();
    // The verdict offers "Download anyway" while open points stand, and it is enabled: no hard block holds the paper.
    const download = (screen.queryByRole('button', { name: 'Download Word file' })
      ?? screen.getByRole('button', { name: 'Download anyway' })) as HTMLButtonElement;
    expect(download.disabled).toBe(false);
  });

  it('shows a quiet Return to checks at the top of the tab a repair link opened, and brings the advocate back to the checks heading', async () => {
    mount(matter({ sections: { affidavit: swornWithoutBasis('affidavit') } }));
    await tick(20);
    // Moving to Sections by hand is no repair: no way back is offered.
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    await tick(20);
    expect(screen.queryByRole('button', { name: 'Return to checks' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    await tick(20);

    // The repair button of the red verdict is in sight with the checks fold still closed.
    expect(foldButton(/^More checks and settings$/)).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(screen.getAllByRole('button', { name: 'Repair in Draft' })[0]!);
    await tick(20);
    expect(screen.getByRole('tab', { name: 'Draft' }).getAttribute('aria-selected')).toBe('true');
    const back = screen.getByRole('button', { name: 'Return to checks' });
    expect(back.className).toContain('btn-quiet');
    // It stands at the top of the destination tab, before that tab's own screen.
    const panel = document.getElementById('panel-draft') as HTMLElement;
    expect(back.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(back);
    await tick(20);
    // Back on Export, the checks fold is opened and the keyboard stands on its button, so the checks are read.
    expect(screen.getByRole('tab', { name: 'Check and download' }).getAttribute('aria-selected')).toBe('true');
    const heading = screen.getByRole('heading', { name: 'Before the file is written' });
    const checks = heading.closest('section.fold')?.querySelector('button.fold__button');
    expect(checks).toBeInstanceOf(HTMLElement);
    expect(checks).toHaveAttribute('aria-expanded', 'true');
    expect(document.activeElement).toBe(checks);
    expect(heading).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Return to checks' })).toBeNull();
    // The way back is spent: another tab shows none until another repair link is followed.
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    await tick(20);
    expect(screen.queryByRole('button', { name: 'Return to checks' })).toBeNull();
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
    fireEvent.click(screen.getByRole('tab', { name: 'Check and download' }));
    await tick(20);
    const checks = screen.getByRole('heading', { name: 'Before the file is written' });
    const checklist = screen.getByRole('region', { name: 'Before filing' });
    const download = screen.getByRole('button', { name: 'Download Word file' });
    expect((checks.compareDocumentPosition(checklist) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0).toBe(true);
    expect((checklist.compareDocumentPosition(download) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0).toBe(true);
    expect(screen.getAllByRole('button', { name: 'Fix this in Draft' }).length).toBeGreaterThan(0);
    // No way back on Export; it appears on the tab the repair link opens, here Sections.
    expect(screen.queryByRole('button', { name: 'Return to checks' })).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Fix this in Draft' })[0]!);
    await tick(20);
    expect(screen.getByRole('tab', { name: 'Draft' }).getAttribute('aria-selected')).toBe('true');
    const back = screen.getByRole('button', { name: 'Return to checks' });
    expect(back.className).toContain('btn-quiet');
    fireEvent.click(back);
    await tick(20);
    expect(screen.getByRole('tab', { name: 'Check and download' }).getAttribute('aria-selected')).toBe('true');
    const heading = document.getElementById('doctype-checks-heading') as HTMLElement;
    expect(document.activeElement).toBe(heading);
    expect(screen.queryByRole('button', { name: 'Return to checks' })).toBeNull();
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
    fireEvent.click(screen.getByRole('tab', { name: 'Draft' }));
    await tick(20);
    // Questions live in a panel of Draft now: open it to read the contradictions.
    fireEvent.click(screen.getByRole('button', { name: /^Questions \(/ }));
    await tick(20);

    const list = screen.getByRole('list', { name: 'Contradictions' });
    const row = within(list).getAllByRole('listitem')[0]!;
    expect(row.textContent).toContain('3 March 2026');
    fireEvent.click(within(row).getByRole('button', { name: 'Open the paragraph' }));
    await tick(20);

    expect(screen.getByRole('tab', { name: 'Draft' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Stay application' }).getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement?.id).toBe('paragraph-p1');
  });
});
