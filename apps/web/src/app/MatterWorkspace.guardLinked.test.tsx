// The name guard is handed on only for a linked paper with the register on. A paper with no case or with the switch
// off must send exactly what 1c58e15f sent for dictation, support check, reading, search and drafting. Rendered
// through the real workspace and the real outbound builders. Invented names only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { contextText, sha256Hex } from '@arzi/core/checks';
import { caseRecordOf, personOf } from '@arzi/core/caseFixtures';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import type { CaseNameChoices } from '@arzi/core/nameChoices';
import type { NameChoicesPort } from '../drafting/nameChoicesPort';
import type { OpenCaseHost } from './caseHost/useCaseHost';
import { emitPiece, flush, resetSpeech } from '../features/dictation/barTestKit';

vi.mock('../features/dictation/browserRecorder', async () => (await import('../features/dictation/barTestState')).browserRecorderModule());

const VISIBLE = ['Zorvan', 'Quillfeather'].join(' ');
const HIDDEN = ['Mirel', 'Tandakar'].join(' ');
const parties: Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: VISIBLE, aliases: [], description: 'a teacher' },
  { id: 'p2', role: 'respondent', order: 2, name: HIDDEN, aliases: [], description: 'the employer' },
];
const DOC_TEXT = 'First paragraph of the invented judgment.\n\nA dismissal without notice is void.\n\nLast paragraph.';
const PASSAGE = 'A dismissal without notice is void.';
const start = DOC_TEXT.indexOf(PASSAGE);
const PARA = 'The order is void for want of notice. {{cite:a1#ps1}}';
const docMeta = { docId: '4242', title: 'Invented Board v. Invented Clerk', court: 'Invented High Court', date: '2001-01-01', citations: ['(2001) 1 INV 1'] };
const attribution = { text: 'Source attribution', url: 'https://example.com/source' };
const permissions = { allowModelTransfer: true, allowSessionCache: true };
const usage = { model: 'm-test', promptVersion: 'v-test', inputTokens: 10, outputTokens: 10, costMicroUsd: 1 };
const drafts = { used: 1, limit: 10, remaining: 9 };
const errorBody = (code: string) => ({ error: { code, message: 'generic', retryable: true } });

type Call = { url: string; body: string };
const fakeFetch = (calls: Call[]) => (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  const body = typeof init?.body === 'string' ? init.body : '';
  calls.push({ url, body });
  const json = (() => {
    if (url.endsWith('/v1/ik/search')) return { attribution, costMicroUsd: 1, permissions, hits: [] };
    if (url.endsWith('/v1/ik/meta')) return { attribution, costMicroUsd: 1, permissions, found: true, meta: docMeta };
    if (url.endsWith('/v1/ik/doc')) return { attribution, costMicroUsd: 1, permissions, found: true, meta: docMeta, text: DOC_TEXT };
    if (url.endsWith('/v1/ik/fragment')) return { attribution, costMicroUsd: 1, permissions, found: true, fragments: [PASSAGE] };
    if (url.endsWith('/v1/dictate')) return { text: 'dictated words', secondsLeftToday: 280 };
    if (url.endsWith('/v1/model')) {
      const req = (body === '' ? {} : JSON.parse(body)) as { requestId: string; task?: string };
      if (req.task === 'support_check') {
        return { task: 'support_check', requestId: req.requestId, truncated: false, usage, drafts, output: { verdict: 'supports', reason: 'matches' } };
      }
      return { task: 'draft', requestId: req.requestId, truncated: false, usage, drafts,
        output: { paragraphs: [{ id: 'new-1', text: 'A new paragraph.', factIds: ['f1'] }], questions: [] } };
    }
    return errorBody('not_found');
  })();
  const status = url.endsWith('/v1/me') ? 500 : 200;
  return new Response(JSON.stringify(json), { status, headers: { 'content-type': 'application/json' } });
}) as unknown as typeof fetch;

const authMatter = async (): Promise<MatterBodyV1> => {
  const passageHash = await sha256Hex(contextText(PASSAGE));
  return {
    ...emptyMatter(), parties,
    bareFacts: `Notice to ${VISIBLE} was served.`,
    facts: [{ id: 'f1', text: 'Notice to Zorvan Quillfeather was served.', source: 'bare_facts', status: 'confirmed',
      quote: null, createdAt: NOW }],
    authorities: [{
      authority: { id: 'a1', ikDocId: '4242', title: docMeta.title, citation: '(2001) 1 INV 1', court: docMeta.court, date: '2001-01-01', fetchedAt: NOW },
      source: 'search', addedAt: NOW, passages: [{ id: 'ps1', start, end: start + PASSAGE.length, sha256: passageHash }],
    }],
    sections: { grounds: { sectionId: 'grounds', status: 'drafted', currentRev: 1, staleBecause: null,
      revisions: [{ rev: 1, createdAt: NOW, instruction: null, model: null, promptVersion: null,
        paragraphs: [{ id: 'g1', text: PARA, factIds: [], basis: null }] }] } },
  } as unknown as MatterBodyV1;
};

const tokenFor = (sub: string): string => {
  const payload = btoa(JSON.stringify({ sub })).replace(/\+/g, '-').replace(/\//g, '_');
  return `made-up.${payload}.signature`;
};

type Config = 'noCase' | 'switchOff' | 'switchOn' | 'firstPaper' | 'rootPaper';

const memoryPort = (): NameChoicesPort => {
  let held: CaseNameChoices | null = null;
  return { ready: true, storageRefused: false, get item() { return held; }, async save(change) { held = change(held); } };
};

type HeldRecord = OpenCaseHost['state']['record'];
const mount = (config: Config, matter: MatterBodyV1, calls: Call[], o: { record?: HeldRecord; caseId?: string | null; host?: Partial<OpenCaseHost> } = {}) => {
  const on = config === 'switchOn' || config === 'firstPaper' || config === 'rootPaper';
  // rootPaper: other papers of the case were made from it, and it holds nothing of the case itself.
  // The paper a case began with holds its state in the case and no link.
  const linked = config === 'noCase' || config === 'rootPaper' ? {} : config === 'firstPaper' ? { caseRegister: { version: 1, state: 'in', links: [] } } : { caseLink: { root: 'c1', sourceDraftId: 'c1' }, caseRegister: { version: 1, state: 'in', links: [] } };
  const body = { ...matter, ...linked } as unknown as Record<string, unknown>;
  const { store, rows } = fakeStore([record({ id: 'd1', title: 'Invented petition' }, body)]);
  const hostWith = (held: HeldRecord): OpenCaseHost | undefined => (on ? {
    t: (key) => key,
    today: '2031-03-02', deviceId: 'dev-a', now: () => NOW, newId: () => 'id-1', caseId: o.caseId !== undefined ? o.caseId : (config === 'rootPaper' ? 'd1' : 'c1'),
    state: { record: held, papers: [], lastSyncedAt: null,
      busy: false, error: null, change: async () => false },
    reload: vi.fn(), openPaper: vi.fn(),
    withStore: async () => { throw new Error('not used'); },
    readDrafts: async () => [], writeDraft: async () => false, filed: false, ...o.host,
  } : undefined);
  const names = memoryPort();
  const tree = (host: OpenCaseHost | undefined) => (
    <MatterWorkspace
      draftId="d1"
      store={store}
      deviceId={DEVICE}
      templates={[DEFAULT_TEMPLATE]}
      relayBaseUrl="https://relay.example.test"
      getIdToken={() => tokenFor('sub-0001')}
      accountKey="sub-0001"
      dictation={{ enabled: true, secondsLeftToday: 300 }}
      fetchImpl={fakeFetch(calls)}
      now={() => NOW}
      newId={() => 'id-1'}
      onRelayCall={() => undefined}
      onClose={() => undefined}
      {...(host === undefined ? {} : { caseHost: host })}
      {...(config === 'firstPaper' || config === 'rootPaper' ? { nameChoices: names } : {})}
      caseRegisterOn={on}
    />);
  const view = render(tree(hostWith(o.record === undefined
    ? caseRecordOf({ id: 'c1', people: [personOf('person-1', HIDDEN)] }) : o.record)));
  return { storedBody: () => rows.get('d1')!.body as Record<string, unknown>,
    showRecord: (held: HeldRecord) => { view.rerender(tree(hostWith(held))); } };
};

beforeEach(() => {
  resetSpeech();
  window.localStorage.clear();
  window.localStorage.setItem('arzi.dictation.notice', 'seen');
  vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue('00000000-0000-4000-8000-000000000001' as ReturnType<typeof crypto.randomUUID>);
});
afterEach(() => { cleanup(); resetSpeech(); vi.restoreAllMocks(); });

describe('a paper with no case, or with the switch off, sends what 1c58e15f sent', () => {
  for (const config of ['noCase', 'switchOff', 'switchOn'] as const) {
    it(`dictation goes out (${config})`, async () => {
      const calls: Call[] = [];
      mount(config, await authMatter(), calls);
      await screen.findAllByRole('heading', { level: 1 });
      const facts = screen.getByLabelText('Bare facts') as HTMLTextAreaElement;
      await waitFor(() => { fireEvent.focus(facts); expect(screen.getByText('Dictate into Bare facts')).toBeTruthy(); });
      await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Dictate' })); await flush(); });
      await emitPiece();
      const stop = screen.queryByRole('button', { name: 'Stop' });
      if (stop !== null) await act(async () => { fireEvent.click(stop); await flush(); });
      const sent = calls.filter((call) => call.url.includes('/v1/dictate'));
      expect(sent).toHaveLength(1);
      expect(JSON.parse(sent[0]!.body)).toEqual({
        audio: 'AQIDBA==', mime: 'audio/webm;codecs=opus', language: 'en', durationMs: 4000,
        pieceId: '00000000-0000-4000-8000-000000000001',
      });
    }, 30000);

    it(`support check goes out (${config})`, async () => {
      const calls: Call[] = [];
      mount(config, await authMatter(), calls);
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
        fireEvent.click(screen.getByRole('tab', { name: 'Authorities' }));
        await new Promise((r) => setTimeout(r, 300));
      });
      await waitFor(() => expect(screen.getByText(/^Overall: Found$/)).toBeTruthy(), { timeout: 10000 });
      const press = screen.getByRole('button', { name: 'Check support' }) as HTMLButtonElement;
      await waitFor(() => expect(press.disabled).toBe(false), { timeout: 10000 });
      await act(async () => {
        fireEvent.click(press);
        await new Promise((r) => setTimeout(r, 500));
      });
      const sent = calls.filter((call) => call.url.endsWith('/v1/model') && JSON.parse(call.body).task === 'support_check');
      expect(sent).toHaveLength(1);
      expect(JSON.parse(sent[0]!.body)).toEqual({
        task: 'support_check', matterId: 'd1', requestId: 'check-2026-12-12T10:00:00.000Z-0',
        proposition: 'The order is void for want of notice.', passage: PASSAGE,
      });
      expect(sent[0]!.body).not.toContain('Mirel');
      expect(sent[0]!.body).not.toContain('Tandakar');
    }, 30000);

    it(`search goes out unchanged (${config})`, async () => {
      const calls: Call[] = [];
      mount(config, await authMatter(), calls);
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
        fireEvent.click(screen.getByRole('tab', { name: 'Authorities' }));
        await new Promise((r) => setTimeout(r, 300));
      });
      await act(async () => {
        fireEvent.change(screen.getByLabelText('Search Indian Kanoon'), { target: { value: 'dismissal without notice' } });
        fireEvent.click(screen.getByRole('button', { name: 'Search' }));
        await new Promise((r) => setTimeout(r, 100));
      });
      const sent = calls.filter((call) => call.url.endsWith('/v1/ik/search'));
      expect(sent).toHaveLength(1);
      expect(JSON.parse(sent[0]!.body)).toEqual({ query: 'dismissal without notice', page: 0 });
    }, 30000);

    it(`drafting goes out unchanged (${config})`, async () => {
      const calls: Call[] = [];
      mount(config, await authMatter(), calls);
      await waitFor(() => expect(screen.getByLabelText('Bare facts')).toBeTruthy(), { timeout: 5000 });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' }));
      });
      expect(screen.getByRole('dialog')).toBeTruthy();
      await act(async () => {
        fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
        await new Promise((r) => setTimeout(r, 150));
      });
      const sent = calls.filter((call) => call.url.endsWith('/v1/model') && JSON.parse(call.body).task === 'extract');
      expect(sent).toHaveLength(1);
      // One field added since 1c58e15f: today's date in India (1109c87c), the app's own day and no word of the paper.
      expect(JSON.parse(sent[0]!.body)).toEqual({
        task: 'extract', matterId: 'd1', requestId: 'id-1', maskedText: 'Notice to [[PARTY_1]] was served.',
        today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) as unknown as string,
      });
      expect(sent[0]!.body).not.toContain('Zorvan');
    }, 30000);

    it(`reading goes out unchanged (${config})`, async () => {
      const calls: Call[] = [];
      mount(config, await authMatter(), calls);
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Summarise a document' }));
        await new Promise((r) => setTimeout(r, 20));
      });
      const file = new File(['Notice to Zorvan Quillfeather was served.'], 'notice.txt', { type: 'text/plain' });
      await userEvent.upload(screen.getByLabelText('Document to read'), file);
      await userEvent.click(await screen.findByRole('button', { name: 'See what will be sent' }));
      await act(async () => {
        fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
        await new Promise((r) => setTimeout(r, 150));
      });
      const sent = calls.filter((call) => call.url.endsWith('/v1/reading'));
      expect(sent).toHaveLength(1);
      expect(JSON.parse(sent[0]!.body)).toEqual({
        task: 'reading_summary', docId: 'id-1', requestId: 'id-1', part: { index: 0, count: 1 },
        pages: [{ ref: 'para', n: 1, text: 'Notice to [[PARTY_1]] was served.' }],
      });
      expect(sent[0]!.body).not.toContain('Zorvan');
    }, 30000);
  }
});

const extractsOf = (calls: Call[]) => calls.filter((call) => call.url.endsWith('/v1/model')
  && JSON.parse(call.body).task === 'extract');

describe('the paper a case began with', () => {
  it('hides the people of the case as every other paper of it does', async () => {
    const calls: Call[] = [];
    const matter = { ...(await authMatter()), parties: [parties[0]!],
      bareFacts: `Notice to ${VISIBLE} was served by ${HIDDEN}.` } as MatterBodyV1;
    mount('firstPaper', matter, calls);
    await waitFor(() => expect(screen.getByLabelText('Bare facts')).toBeTruthy(), { timeout: 5000 });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' })); });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
      await new Promise((r) => setTimeout(r, 150));
    });
    expect(extractsOf(calls)).toHaveLength(1);
    expect(extractsOf(calls)[0]!.body).not.toMatch(/Mirel|Tandakar/);
  }, 30000);

  it.each(['firstPaper', 'rootPaper'] as const)('asks about a single word first, then opens the preview again and sends only on the press (%s)', async (config) => {
    const calls: Call[] = [];
    const matter = { ...(await authMatter()), parties: [parties[0]!],
      bareFacts: `Notice to ${VISIBLE} was served. Tandakar signed it.` } as MatterBodyV1;
    mount(config, matter, calls);
    await waitFor(() => expect(screen.getByLabelText('Bare facts')).toBeTruthy(), { timeout: 5000 });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' })); });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(extractsOf(calls)).toHaveLength(0);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Hide in this case: Tandakar' }));
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(extractsOf(calls)).toHaveLength(0);
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
      await new Promise((r) => setTimeout(r, 150));
    });
    expect(extractsOf(calls)).toHaveLength(1);
    expect(extractsOf(calls)[0]!.body).not.toContain('Tandakar');
  }, 30000);

  const pressExtract = async (): Promise<void> => {
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Check what will be sent' })); });
    const send = screen.queryByRole('button', { name: 'Confirm and send' });
    if (send === null) return;
    await act(async () => { fireEvent.click(send); await new Promise((r) => setTimeout(r, 150)); });
  };

  it('papers made from one another with no case stay as they are, also when edited before the register is read', async () => {
    const calls: Call[] = [];
    const matter = { ...(await authMatter()), parties: [parties[0]!] } as MatterBodyV1;
    const view = mount('rootPaper', matter, calls, { record: null });
    const facts = await screen.findByLabelText('Bare facts');
    await act(async () => {
      fireEvent.change(facts, { target: { value: 'New words typed.' } });
      fireEvent.blur(facts);
      await new Promise((r) => setTimeout(r, 1500));
    });
    expect(view.storedBody().bareFacts).toBe('New words typed.');
    expect(view.storedBody().caseRegister).toBeUndefined();
    await act(async () => { view.showRecord('missing'); });
    await pressExtract();
    expect(extractsOf(calls)).toHaveLength(1);
  }, 30000);

  it.each([['no state', {} as { caseRegister?: unknown }], ['a state of a newer version', { caseRegister: { version: 2, state: 'in', links: [] } }]] satisfies [string, { caseRegister?: unknown }][])(
    'a paper of the case that held %s drafts a section at the first press, with its hidden words already on it', async (_what, extra) => {
    const calls: Call[] = [];
    const word = { id: 'h1', role: 'other_person', order: 2, name: HIDDEN, aliases: [], description: '', hidden: true } as unknown as Party;
    const base = await authMatter();
    const matter = { ...base, parties: [parties[0]!, word], facts: [{ ...base.facts[0]!, text: `${HIDDEN} signed the notice.` }], ...extra } as unknown as MatterBodyV1;
    const view = mount('rootPaper', matter, calls);
    await screen.findByLabelText('Bare facts');
    await act(async () => { fireEvent.click(screen.getByRole('tab', { name: 'Draft' })); await new Promise((r) => setTimeout(r, 100)); });
    await act(async () => { fireEvent.click(screen.getAllByRole('button', { name: /^Draft this section / })[0]!); await new Promise((r) => setTimeout(r, 200)); });
    const send = screen.getAllByRole('button', { name: 'Confirm and send' })[0]! as HTMLButtonElement;
    expect(send.disabled).toBe(false);
    await act(async () => { fireEvent.click(send); await new Promise((r) => setTimeout(r, 200)); });
    const sent = calls.filter((call) => call.url.endsWith('/v1/model'));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.body).not.toMatch(/Mirel|Tandakar/);
    await waitFor(() => { expect(view.storedBody().caseRegister).toEqual(extra.caseRegister ?? { version: 1, state: 'in', links: [] }); }, { timeout: 5000 });
  }, 30000);

  it.each([
    ['a link that is no link', { caseLink: null }],
    ['a damaged link', { caseLink: { root: 'd1' } }],
    ['a state of a newer version', { caseRegister: { version: 2, state: 'in', links: [] } }],
  ])('asks first when the paper of the case holds %s', async (_what, extra) => {
    const calls: Call[] = [];
    const matter = { ...(await authMatter()), parties: [parties[0]!], bareFacts: 'Tandakar signed it.', ...extra } as unknown as MatterBodyV1;
    mount('rootPaper', matter, calls);
    await screen.findByLabelText('Bare facts');
    await pressExtract();
    expect(extractsOf(calls)).toHaveLength(0);
  }, 30000);

  it('writes nothing into a paper that is only opened', async () => {
    const view = mount('rootPaper', { ...(await authMatter()), parties: [parties[0]!] } as MatterBodyV1, []);
    await screen.findByLabelText('Bare facts');
    await act(async () => { await new Promise((r) => setTimeout(r, 1500)); });
    expect(view.storedBody().caseRegister).toBeUndefined();
  }, 30000);

  it('sends nothing while it is not known whether the paper stands in a case', async () => {
    const calls: Call[] = [];
    mount('rootPaper', { ...(await authMatter()), parties: [parties[0]!], bareFacts: 'Tandakar signed it.' } as MatterBodyV1,
      calls, { record: null, caseId: 'unread' });
    await screen.findByLabelText('Bare facts');
    await pressExtract();
    expect(extractsOf(calls)).toHaveLength(0);
  }, 30000);

  it('the copy that took the place of a deleted first paper asks as that paper did', async () => {
    const calls: Call[] = [];
    mount('rootPaper', { ...(await authMatter()), parties: [parties[0]!], bareFacts: 'Tandakar signed it.' } as MatterBodyV1,
      calls, { caseId: 'c1', host: { rootId: 'c1' } });
    await screen.findByLabelText('Bare facts');
    await pressExtract();
    expect(extractsOf(calls)).toHaveLength(0);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Hide in this case: Tandakar' }));
      await new Promise((r) => setTimeout(r, 50));
    });
    await act(async () => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Confirm and send' })[0]!);
      await new Promise((r) => setTimeout(r, 150));
    });
    expect(extractsOf(calls)).toHaveLength(1);
    expect(extractsOf(calls)[0]!.body).not.toContain('Tandakar');
  }, 30000);

  it.each([['a live case', 0], ['no case yet', 1]] as const)('a second copy of the first paper, with %s, sends %i', async (_what, count) => {
    const calls: Call[] = [];
    mount('rootPaper', { ...(await authMatter()), parties: [parties[0]!], bareFacts: 'Tandakar signed it.' } as MatterBodyV1, calls,
      { caseId: null, record: null, host: { copy: true, copiedCase: { record: count === 1 ? 'missing' : caseRecordOf({ id: 'c1', people: [personOf('person-1', HIDDEN)] }) } } });
    await screen.findByLabelText('Bare facts');
    await pressExtract();
    expect(extractsOf(calls)).toHaveLength(count);
  }, 30000);

  it.each([
    ['the copy', { caseId: null, host: { copy: true, copiedCase: { record: 'missing' } } }],
    ['the copy that took its place', { caseId: 'c1', record: 'missing', host: { rootId: 'c1' } }],
  ] as const)('%s of a paper that is in a case waits for a case record that is not here yet', async (_what, o) => {
    const calls: Call[] = [];
    mount('rootPaper', { ...(await authMatter()), parties: [parties[0]!], bareFacts: 'Tandakar signed it.' } as MatterBodyV1, calls,
      { ...o, host: { ...o.host, saysInCase: true } });
    await screen.findByLabelText('Bare facts');
    await pressExtract();
    expect(extractsOf(calls)).toHaveLength(0);
  }, 30000);
});
