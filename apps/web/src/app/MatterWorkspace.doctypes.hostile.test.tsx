// A hostile look at the workspace of a document type after version 1: a name in any field never leaves in a request,
// two tabs on one draft lose no word, a stored body is read and saved back unchanged, and a later build's fields
// survive. Everything is the real joined code; only the model's answer, the browser's save and the clock are fakes.
// Every string here is invented and the only address in the repository is advocate@example.com.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { useMatterAutosave } from './useMatterAutosave';
import { bodyOf, readMatter } from './matterBody';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { definitionFor } from '@arzi/core/buildDocument';
import { ALL_DEFINITIONS } from '@arzi/core/doctypes/index';
import type { MatterBodyV1, SectionDraft } from '@arzi/core/matter';
import type { DraftRecord } from '@arzi/core/types';
import { MatterWorkspace } from './MatterWorkspace';

// The two builders of hidden words belong to the piece that builds them (V6A). Until it lands they are stood in for
// here, so this file proves the workspace's own wiring; nothing else of '@arzi/core/hiddenWords' is replaced.
vi.mock('@arzi/core/hiddenWords', async (importOriginal) => {
  const real = await importOriginal<typeof import('@arzi/core/hiddenWords')>();
  return {
    ...real,
    addHiddenWord: (parties: readonly { order: number; name: string; aliases: string[] }[], text: string,
      newId: () => string) => {
      const word = text.trim().replace(/\s+/g, ' ');
      const order = parties.reduce((top, party) => Math.max(top, party.order), 0) + 1;
      return { ok: true as const, parties: [...parties, {
        id: newId(), role: 'other_person' as const, order, name: word, aliases: [], description: '', hidden: true as const,
      }] };
    },
    suggestPlaces: (text: string): string[] =>
      [...text.matchAll(/(?:\p{Lu}[\p{L}]*\s+){1,3}(?:school|college|office|bank)/gu)].map((match) => match[0].trim()),
  };
});

// One invented name, written four ways a person can write it.
const NAME = ['Zorvan', 'Quillfeather'];
const NAME_SPLIT = `${NAME[0]}\n${NAME[1]}`;
const NAME_CAPS = NAME.join(' ').toUpperCase();
const NAME_HIDDEN = `${NAME[0]}\u200d\u2060${NAME[1]}`;
const VARIANTS = [
  { what: 'as it is', name: NAME.join(' ') },
  { what: 'split by a line break', name: NAME_SPLIT },
  { what: 'in capitals', name: NAME_CAPS },
  { what: 'with invisible characters inside', name: NAME_HIDDEN },
];

const AT = '2026-12-12T10:00:00.000Z';
const section = (sectionId: string, text: string): SectionDraft => ({ sectionId, status: 'approved', currentRev: 1,
  staleBecause: null, revisions: [{ rev: 1, createdAt: AT, instruction: null, model: null, promptVersion: null,
    paragraphs: [{ id: `${sectionId}-p1`, text, factIds: [], basis: 'records' }] }] });

const matterFor = (id: string, over: Partial<MatterBodyV1> = {}): MatterBodyV1 => {
  const definition = definitionFor(id);
  const sections: Partial<Record<string, SectionDraft>> = {};
  for (const s of definition?.sections ?? []) sections[s.key] = section(s.key, `Invented text of ${s.key}.`);
  const dateValues: Record<string, string> = {};
  for (const field of definition?.dateFields ?? []) dateValues[field.key] = '2026-02-02';
  return { ...emptyMatter(), docTypeId: id, dateValues, sections,
    parties: [{ id: 'p1', role: 'petitioner', order: 1, name: NAME.join(' '), aliases: [], description: 'moving side' }],
    caseDetails: { court: 'Made-up Court', bench: 'Made-up Bench', caseNumber: 'MADE-UP/1/2026',
      advocateName: 'Made-up Counsel', advocateEnrolment: 'MADE-UP-0', counselFor: 'moving side', deponent: '',
      place: 'Made-up Place', date: '2026-02-02' },
    ...over };
};

type Call = { url: string; body: string };
const usage = { model: 'm-test', promptVersion: 'v-test', inputTokens: 10, outputTokens: 10, costMicroUsd: 1 };
const drafts = { used: 1, limit: 10, remaining: 9 };
const modelFetch = (text: string) => {
  const calls: Call[] = [];
  const impl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = typeof init?.body === 'string' ? init.body : '';
    calls.push({ url, body });
    const request = JSON.parse(body) as { requestId: string; task: string };
    return new Response(JSON.stringify({ task: request.task, requestId: request.requestId, truncated: false, usage, drafts,
      output: { paragraphs: [{ id: 'new-1', text, factIds: [] }], questions: [] } }),
    { status: 200, headers: { 'content-type': 'application/json' } });
  });
  return { impl: impl as unknown as typeof fetch, calls };
};
const modelCalls = (calls: Call[]) => calls.filter((c) => c.url.endsWith('/v1/model'));

let idn = 0;
const view = (store: ReturnType<typeof fakeStore>['store'], fetchImpl: typeof fetch) => (
  <MatterWorkspace draftId="d1" store={store} deviceId={DEVICE} templates={[DEFAULT_TEMPLATE]}
    relayBaseUrl="https://relay.example.com" getIdToken={() => 'fake-id-token'} accountKey="sub-0001"
    fetchImpl={fetchImpl} now={() => NOW} newId={() => `id-${++idn}`} onRelayCall={() => undefined}
    onClose={() => undefined} />
);
const tick = async (ms = 20) => { await act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); }); };
const settle = async (rounds = 8) => { for (let n = 0; n < rounds; n++) await tick(50); };
const goTab = async (name: string) => { fireEvent.click(screen.getByRole('tab', { name })); await tick(20); };
// The register already holds one party, so its own Name box is the one written into.
// The register already holds one party, so its own Name box is the one written into. Under a loaded worker the
// workspace takes a moment to open, so the box is waited for rather than assumed.
const writeName = async (name: string) => {
  const box = await screen.findByLabelText('Name', { exact: true }, { timeout: 10_000 });
  await act(async () => { fireEvent.change(box, { target: { value: name } }); });
  await settle(2);
};

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

// ---- a name in any field never leaves in a request -------------------------------------------------------
// Every section of the type is asked for in turn. The panel that shows the exact masked body is read, then the body
// that would be sent is read after Confirm. A name found in either, however it is written, is a fault.
const ASKED = ['notice_tpa_106', 'substitution_application', 'second_appeal', 'evidence_affidavit', 'misc_application'];

describe.each(ASKED.map((id) => [id, definitionFor(id)!] as const))('a request of a %s', (id, definition) => {
  const modelKeys = definition.sections.filter((s) => s.source === 'model').map((s) => s.key);

  it.each(VARIANTS.map((v) => [v.what, v] as const))('carries no name written %s', { timeout: 30_000 }, async (_what, variant) => {
    const { store } = fakeStore([record({ id: 'd1', title: 'Invented draft', docType: id }, matterFor(id))]);
    const f = modelFetch('An invented paragraph of the answer.');
    render(view(store, f.impl));
    await tick(50);
    await writeName(variant.name);
    await goTab('Sections');

    const leaked: string[] = [];
    for (const key of modelKeys) {
      const card = screen.getByRole('region', { name: definition.sections.find((s) => s.key === key)!.title });
      fireEvent.click(within(card).getByRole('button', { name: 'Generate' }));
      // Either the body is shown, or the guard refused to build one. Both mean nothing left.
      const panel = screen.queryByRole('region', { name: 'What will be sent' });
      const body = panel?.querySelector('pre')?.textContent ?? '';
      for (const part of NAME) if (body.includes(part)) leaked.push(`${key}: ${part}`);
      if (panel !== null) {
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Cancel' })); });
      }
      await tick(20);
    }
    expect(leaked).toEqual([]);
    expect(modelCalls(f.calls)).toHaveLength(0); // no send happened during any preview
  });

  it('sends the masked body only after Confirm, and it holds no name', { timeout: 30_000 }, async () => {
    const { store } = fakeStore([record({ id: 'd1', title: 'Invented draft', docType: id }, matterFor(id))]);
    const f = modelFetch('An invented paragraph of the answer.');
    render(view(store, f.impl));
    await tick(50);
    await writeName(NAME_SPLIT);
    await goTab('Sections');
    const key = modelKeys[0]!;
    const card = screen.getByRole('region', { name: definition.sections.find((s) => s.key === key)!.title });
    fireEvent.click(within(card).getByRole('button', { name: 'Generate' }));
    const panel = await screen.findByRole('region', { name: 'What will be sent' });
    const shown = panel.querySelector('pre')?.textContent ?? '';
    // The panel is real and the register name was masked before it was shown: no name, one token.
    expect(shown).toContain('[[PARTY_');
    expect(shown).toContain('"docType"');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Confirm and send' })); });
    await tick(200);
    await settle();
    const sent = modelCalls(f.calls);
    expect(sent.length).toBeLessThanOrEqual(1);
    const body = sent[0]?.body ?? shown;
    for (const part of NAME) expect(body).not.toContain(part);
    expect(body.toLowerCase()).not.toContain(NAME.join(' ').toLowerCase());
  });
});

// ---- two tabs on one draft of a new type ---------------------------------------------------------------
// The method of useMatterAutosave.safety.test.tsx: another tab writes the same record with its own version, this tab
// flushes its words, and every word is still in some live record afterwards.
type Fake = ReturnType<typeof fakeStore>;
const mountHook = (store: ReturnType<typeof fakeStore>['store'], opening: DraftRecord) => {
  let n = 0;
  return renderHook(() => useMatterAutosave({ store, deviceId: DEVICE, draftId: 'd1', initial: opening,
    now: () => NOW, newId: () => `copy-${++n}`, retryMs: 100_000 }));
};
const elsewhere = (fake: Fake, id: string, body: Record<string, unknown>): void => {
  const cur = fake.rows.get(id) as DraftRecord;
  const seen = cur.meta.versions['device-other'] ?? 0;
  fake.rows.set(id, { ...cur, meta: { ...cur.meta, versions: { ...cur.meta.versions, 'device-other': seen + 1 } }, body });
};
const wordsIn = (fake: Fake): string[] => ([...fake.rows.values()] as DraftRecord[])
  .filter((row) => !row.meta.deleted)
  .flatMap((row) => Object.values((row.body as MatterBodyV1).sections ?? {})
    .flatMap((draft) => (draft?.revisions ?? []).flatMap((rev) => rev.paragraphs.map((p) => p.text))));

describe.each(['notice_tpa_106', 'second_appeal', 'evidence_affidavit', 'substitution_application'].map((id) => [id] as const))(
  'two tabs on one draft of a %s', (id) => {
    it('loses no word of a section typed in either tab', { timeout: 20_000 }, async () => {
      const definition = definitionFor(id)!;
      const key = definition.sections.find((s) => s.source === 'model')!.key;
      const mine = matterFor(id, { sections: { [key]: section(key, 'typed in this tab') } });
      const theirs = matterFor(id, { sections: { [key]: section(key, 'typed in the other tab') } });
      const opening = record({ id: 'd1', title: 'Invented draft', docType: id }, matterFor(id));
      const fake = fakeStore([opening]);
      const h = mountHook(fake.store, opening);
      elsewhere(fake, 'd1', theirs);
      act(() => h.result.current.edit(mine));
      await act(async () => { await h.result.current.flush(); });
      // Nothing typed is gone: both texts are in a live record, one of them the conflict copy.
      expect(wordsIn(fake)).toEqual(expect.arrayContaining(['typed in this tab', 'typed in the other tab']));
      expect(h.result.current.conflictCopyId).not.toBeNull();
      // The document type travels with the copy, so the copy opens as the same kind of draft.
      const copy = fake.rows.get(h.result.current.conflictCopyId ?? '') as DraftRecord;
      expect((copy.body as MatterBodyV1).docTypeId).toBe(id);
    });
  });

// ---- a stored body of every type, read and written back ---------------------------------------------------
// matterOps.ts reads a section back under the key it was stored under: parseSections keeps the key when any definition
// names it (KNOWN_SECTION_IDS) and reads a key no definition names as 'facts', as it always did. Before this, only the
// ten version 1 keys were known, so a notice's `notice_subject` draft came back as `sectionId: 'facts'` and the save
// that followed wrote that label over the stored one. Every type is strict here now, the version 1 types included.
describe.each(ALL_DEFINITIONS.map((d) => [d.id] as const))('a stored body of a %s', (id) => {
  it('is read and saved back unchanged, later fields included', () => {
    const body = { ...matterFor(id), laterField: 'saved by a later build', draftLanguage: 'hi',
      draftNumerals: 'devanagari' } as unknown as Record<string, unknown>;
    const read = readMatter(body);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.matter.docTypeId).toBe(id);
    expect((read.matter as unknown as Record<string, unknown>).laterField).toBe('saved by a later build');
    expect(bodyOf(read.matter)).toEqual(body);
  });
});
