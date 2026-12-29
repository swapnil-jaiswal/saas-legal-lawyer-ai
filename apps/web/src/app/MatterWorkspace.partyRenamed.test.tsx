// The drafted text keeps the names it was written with; a rename or a removal must not leave it looking current.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { MatterBodyV1, Party } from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { DEFAULT_TEMPLATE } from '@arzi/core/template';
import { DEVICE, NOW, fakeStore, record } from './appFakes';
import { MatterWorkspace } from './MatterWorkspace';
import { resetPendingParagraphEdits } from '../features/sections/ParagraphEditor';

vi.setConfig({ testTimeout: 30000 });
const parties: Party[] = [
  { id: 'pa', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: 'a teacher' },
  { id: 'pb', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: 'the employer' },
];
const model = (async (_url: unknown, init?: RequestInit) => {
  if (typeof init?.body !== 'string') return new Response('{}', { status: 404 });
  const req = JSON.parse(init.body) as { requestId: string; task: string };
    return new Response(JSON.stringify({ task: req.task, requestId: req.requestId, truncated: false,
    usage: { model: 'm', promptVersion: 'v', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 },
    drafts: { used: 1, limit: 10, remaining: 9 },
    output: req.task === 'extract' || req.task.startsWith('extract') ? { facts: [], chronology: [], questions: [] }
      : { paragraphs: [{ id: 'm1', text: 'Zorvan Quillfeather was dismissed by Mirel Tandakar.', factIds: ['f1'] }], questions: [] } }), { status: 200 });
}) as unknown as typeof fetch;
let idn = 0;
const newId = (): string => `id-${String(++idn)}`;
const templates = [DEFAULT_TEMPLATE];
const wait = async (ms = 20): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, ms)); }); };
const press = async (element: Element): Promise<void> => { await act(async () => { fireEvent.click(element); await new Promise((r) => setTimeout(r, 30)); }); };
const matter = (): MatterBodyV1 => ({ ...emptyMatter(), parties, bareFacts: 'Zorvan Quillfeather was dismissed.',
  facts: [{ id: 'f1', text: 'The order was passed on 3 March 2026.', source: 'bare_facts', status: 'confirmed', quote: null, createdAt: NOW }] });
const open = async (body = matter(), onClose = vi.fn()) => {
  const { store, rows } = fakeStore([record({ id: 'd1' }, body)]);
  render(<MatterWorkspace draftId="d1" store={store} deviceId={DEVICE} templates={templates}
    relayBaseUrl="https://relay.example.com" getIdToken={() => 't'} accountKey="sub-0001" fetchImpl={model}
    now={() => NOW} newId={newId} onRelayCall={() => {}} onClose={onClose} />);
  await wait(50);
  return { rows, store, onClose, body: () => rows.get('d1')?.body as MatterBodyV1 };
};
afterEach(() => { cleanup(); resetPendingParagraphEdits(); window.localStorage.clear(); });

const draftGrounds = async () => {
  const h = await open();
  await press(screen.getByRole('tab', { name: 'Draft' }));
  await press(screen.getByRole('button', { name: 'Edit sections' }));
  await press(within(screen.getByRole('region', { name: 'Grounds' })).getByRole('button', { name: 'Draft this section' }));
  await press(screen.getByRole('button', { name: 'Confirm and send' }));
  await wait(1200);
  await press(screen.getByRole('tab', { name: 'Brief' }));
  await press(screen.getAllByRole('button', { name: /^Edit/ })[0] as HTMLElement);
  return h;
};

describe('a party renamed or taken out after a section was drafted', () => {
  it('marks the section that still has the old name as out of date and says why', async () => {
    const h = await draftGrounds();
    fireEvent.change(screen.getByDisplayValue('Zorvan Quillfeather'), { target: { value: 'Ilvar Brenmoor' } });
    await wait(1200);
    expect(h.body().sections.grounds?.status).toBe('stale');
    await press(screen.getByRole('tab', { name: 'Draft' }));
    expect(document.body.textContent).toContain('a party named here was renamed or removed');
  });

  it('does the same when the party is removed', async () => {
    const h = await draftGrounds();
    await press(screen.getByRole('button', { name: 'Remove' }));
    const confirm = screen.queryByRole('button', { name: /^(Remove party|Yes, remove|Remove)$/ });
    if (h.body().parties.length === 2 && confirm !== null) await press(confirm);
    await wait(1200);
    expect(h.body().parties).toHaveLength(1);
    expect(h.body().sections.grounds?.status).toBe('stale');
  });

  it('leaves the section alone for a description or a spelling added', async () => {
    const h = await draftGrounds();
    fireEvent.change(screen.getByDisplayValue('a teacher'), { target: { value: 'a retired teacher' } });
    await wait(1200);
    expect(h.body().parties[0]?.description).toBe('a retired teacher');
    expect(h.body().sections.grounds?.status).toBe('drafted');
  });
});
