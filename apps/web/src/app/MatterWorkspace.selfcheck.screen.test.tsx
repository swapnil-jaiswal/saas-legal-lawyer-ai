// FX2 points 2 and 3, through the REAL workspace and the real panels.
//
// 2. With Indian Kanoon not set up, only what needs the service goes: the search box and the results. The list of
//    authorities, its open and remove buttons, the box that adds a judgment by its address and the plain notice all
//    stay, on a 375 px screen too.
// 3. On the Export screen, where the file really opens, the checks say when a citation was checked by the advocate and
//    not by the app. Before this, no screen ever passed `selfChecked` to the download checks, so the one line the piece
//    promised for the download was dead code.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import type { AuthorityEntry } from '@arzi/core/citations';
import { sanitizeSelfChecks, selfCheckFingerprint, recordSelfCheck as makeSelfCheckRecord,
  type SelfCheckEntry } from '@arzi/core/selfCheck';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';

const AT = NOW;
const CITE = ['(2031)', '4', 'ZQX', '912'].join(' ');
const LINE = 'Some citations were checked by you, not by the app. The court paper does not say so.';
const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: ['Zorvan', 'Quillfeather'].join(' '), aliases: [], description: '' },
  { id: 'p2', role: 'respondent', order: 2, name: ['Mirel', 'Tandakar'].join(' '), aliases: [], description: '' },
];
const PARAGRAPH = `Relied on ${CITE} for the first point.`;

const entry = (): AuthorityEntry => ({
  authority: { id: 'a1', ikDocId: 'made-up-doc', title: 'Zq Made-up decision', citation: CITE, court: 'Zq Court',
    date: null, fetchedAt: AT },
  source: 'link', addedAt: AT, identity: 'found', passages: [],
});

/** A draft of a petition: one paragraph with a plain citation, and one authority in the list. */
const matter = (over: Partial<MatterBodyV1> = {}): MatterBodyV1 => ({
  ...emptyMatter(), parties, authorities: [entry()],
  sections: { grounds: { sectionId: 'grounds', status: 'approved', currentRev: 1, staleBecause: null,
    revisions: [{ rev: 1, createdAt: AT, paragraphs: [{ id: 'g1', text: PARAGRAPH, factIds: [], basis: 'records' }],
      instruction: null, model: null, promptVersion: null }] } },
  ...over,
});

/** The advocate's own check, taken over the text as it stands, so the record is current. */
const currentSelfCheck = async (): Promise<NonNullable<MatterBodyV1['selfChecks']>[number]> => {
  const start = PARAGRAPH.indexOf(CITE);
  const occurrenceId = 'g1:plain:0';
  const fingerprint = await selfCheckFingerprint({ key: occurrenceId, paragraphId: 'g1', citation: CITE,
    start, end: start + CITE.length }, PARAGRAPH);
  const PAGE: SelfCheckEntry = { where: 'book', reference: 'page 12, para 4', checkedOn: '2026-12-01', affirmed: true };
  return sanitizeSelfChecks([makeSelfCheckRecord(PAGE, fingerprint, AT)])[0]!;
};

const relay = () => vi.fn(async () => new Response(JSON.stringify({ error: { code: 'internal', message: 'generic' } }),
  { status: 500, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;

let idn = 0;
const mount = (body: MatterBodyV1, ikConnected?: boolean) =>
  render(
    <MatterWorkspace
      draftId="d1"
      store={fakeStore([record({ id: 'd1', title: 'Invented petition', docType: 'petition' },
        body as unknown as Record<string, unknown>)]).store}
      deviceId={DEVICE}
      templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.com"
      getIdToken={() => 'fake-id-token'}
      accountKey="sub-0001"
      fetchImpl={relay()}
      now={() => NOW}
      newId={() => `id-${String(++idn)}`}
      onRelayCall={() => undefined}
      onClose={() => undefined}
      {...(ikConnected === undefined ? {} : { ikConnected })}
    />,
  );

/** Let the workspace finish what it started: the hook hashes the paragraphs before it hands a place over. */
const until = async (check: () => boolean): Promise<void> => {
  for (let at = 0; at < 100; at += 1) {
    if (check()) return;
    await act(async () => { await vi.advanceTimersByTimeAsync(20); });
  }
  throw new Error('the screen never reached the state this test waits for');
};

const openTab = async (name: string): Promise<void> => {
  fireEvent.click(screen.getByRole('tab', { name }));
  await act(async () => { await vi.advanceTimersByTimeAsync(20); });
};

/** The one control that says which file the Export screen is about. */
const chooseDocument = async (value: string): Promise<void> => {
  fireEvent.change(screen.getByRole('combobox', { name: 'Document' }), { target: { value } });
  await act(async () => { await vi.advanceTimersByTimeAsync(20); });
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('point 2: the authorities panel without Indian Kanoon', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  });

  it('keeps the list, its buttons, the box that adds by address and the notice, and takes only the search away', async () => {
    mount(matter(), false);
    await act(async () => { await vi.advanceTimersByTimeAsync(20); });
    await openTab('Authorities');

    // The plain notice, in its place above the list.
    expect(screen.getByText('Search of Indian Kanoon is not connected yet.')).toBeInTheDocument();
    // Only the search and its results are gone.
    expect(screen.queryByRole('searchbox', { name: 'Search Indian Kanoon' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Search' })).toBeNull();
    // The list is there, with the authority the draft holds.
    expect(screen.getByText('Zq Made-up decision')).toBeInTheDocument();
    // Adding by address, opening and removing all stay: each is a local action that costs nothing.
    expect(screen.getByRole('button', { name: 'Add link' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument();
  });

  it('removing the only authority still works with no service at all, and clears the list', async () => {
    mount(matter(), false);
    await act(async () => { await vi.advanceTimersByTimeAsync(20); });
    await openTab('Authorities');
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(20); });
    expect(screen.queryByText('Zq Made-up decision')).toBeNull();
  });

  it('sets no fixed width, so a 375 px screen never scrolls sideways', async () => {
    mount(matter(), false);
    await act(async () => { await vi.advanceTimersByTimeAsync(20); });
    await openTab('Authorities');
    // The panel and everything it keeps are styled to fit the width they are given: no pixel width anywhere.
    const panel = screen.getByText('Zq Made-up decision').closest('div');
    const nodes = [panel, ...Array.from(document.querySelectorAll('section, ul, li, div, input, button'))]
      .filter((node): node is HTMLElement => node instanceof HTMLElement)
      .filter((node) => node.closest('[id^="panel-authorities"]') !== null || node.id.startsWith('panel-authorities'));
    expect(nodes.length).toBeGreaterThan(0);
    for (const node of nodes) {
      expect(node.style.width).not.toMatch(/^\d+px$/);
      expect(node.style.minWidth === '' || node.style.minWidth === '0' || node.style.minWidth === '0px'
        || node.style.minWidth.endsWith('%')).toBe(true);
    }
  });
});

describe('point 5: the checklist counts the citations of the file on the screen', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  });

  /** The one line, read from the text of the panel: it never prints a name, only the count. */
  const countLine = (): string | null => screen.queryByText(/citations? checked by you, not by the app/)?.textContent ?? null;

  it('does not count a citation that stands only in the other document', async () => {
    // The citation, and the advocate's check of it, stand in the stay application alone.
    const STAY_TEXT = `Relied on ${CITE} for the stay.`;
    const start = STAY_TEXT.indexOf(CITE);
    const occurrenceId = 's1:plain:0';
    const fingerprint = await selfCheckFingerprint({ key: occurrenceId, paragraphId: 's1', citation: CITE,
      start, end: start + CITE.length }, STAY_TEXT);
    const PAGE: SelfCheckEntry = { where: 'book', reference: 'page 3, para 2', checkedOn: '2026-12-01', affirmed: true };
    const body = matter({ selfChecks: sanitizeSelfChecks([makeSelfCheckRecord(PAGE, fingerprint, AT)]),
      sections: {
        stay_application: { sectionId: 'stay_application', status: 'approved', currentRev: 1, staleBecause: null,
          revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
            paragraphs: [{ id: 's1', text: STAY_TEXT, factIds: [], basis: 'records' }] }] },
      } });
    mount(body, true);
    await act(async () => { await vi.advanceTimersByTimeAsync(20); });
    await openTab('Authorities');
    await openTab('Check and download');

    // The petition holds no such citation, so its checklist must not count one.
    expect(countLine()).toBeNull();
    // The stay application's own checklist counts the one it holds.
    await chooseDocument('stay');
    await until(() => countLine() !== null);
    expect(countLine()).toContain('1');
  });
});

describe('point 3: the export screen says who checked a citation', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  });

  it('says "checked by you, not by the app" on the Export screen of a file a self-check let through', async () => {
    const body = matter({ selfChecks: [await currentSelfCheck()] });
    mount(body, true);
    await act(async () => { await vi.advanceTimersByTimeAsync(20); });
    // The Authorities tab first, so the hook reads the citations of this draft as it does in use.
    await openTab('Authorities');
    await openTab('Check and download');

    await until(() => screen.queryByText(LINE) !== null);
    // Decision gs7: a self-checked citation whose support check did not pass is named by its kind, not by the
    // generic "Citations need work" sentence.
    const row = screen.getByText(/could not check whether the passage supports it/).closest('li');
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText(LINE)).toBeInTheDocument();
  });

  it('says nothing of it on a file no self-check let through', async () => {
    mount(matter(), true);
    await act(async () => { await vi.advanceTimersByTimeAsync(20); });
    await openTab('Authorities');
    await openTab('Check and download');
    // The citation still holds the file back, so the block is the only thing said about it.
    expect(screen.queryByText(LINE)).toBeNull();
  });
});
