// The reading of facts is a paid call like a section: leaving the draft while it runs is asked about first.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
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
let release: (() => void) | null = null;
let hold = false;
const model = (async (_url: unknown, init?: RequestInit) => {
  if (typeof init?.body !== 'string') return new Response('{}', { status: 404 });
  const req = JSON.parse(init.body) as { requestId: string; task: string };
  if (hold) await new Promise<void>((r) => { release = r; });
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
  release = null;
  const { store, rows } = fakeStore([record({ id: 'd1' }, body)]);
  render(<MatterWorkspace draftId="d1" store={store} deviceId={DEVICE} templates={templates}
    relayBaseUrl="https://relay.example.com" getIdToken={() => 't'} accountKey="sub-0001" fetchImpl={model}
    now={() => NOW} newId={newId} onRelayCall={() => {}} onClose={onClose} />);
  await wait(50);
  return { rows, store, onClose, body: () => rows.get('d1')?.body as MatterBodyV1 };
};
const unload = (): boolean => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
afterEach(() => { cleanup(); resetPendingParagraphEdits(); window.localStorage.clear(); hold = false; });

const startReading = async (): Promise<void> => {
  await press(screen.getByRole('button', { name: 'Check what will be sent' }));
  await press(screen.getByRole('button', { name: 'Confirm and send' }));
};

describe('leaving while the facts are being read', () => {
  it('asks the browser before the tab closes', async () => {
    hold = true;
    await open();
    expect(unload()).toBe(false);
    await startReading();
    expect(release).not.toBeNull();
    expect(unload()).toBe(true);
    hold = false;
    await act(async () => { release?.(); await new Promise((r) => setTimeout(r, 1500)); });
    expect(unload()).toBe(false);
  });

  it('asks before the draft is closed, and says it is the facts that would be lost', async () => {
    hold = true;
    const h = await open();
    await startReading();
    await press(screen.getByRole('button', { name: 'Back to drafts' }));
    expect(h.onClose).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('The facts are still being read. If you leave this draft, the answer is lost.');
    expect(document.body.textContent).not.toContain('A section is still being drafted.');
    await press(screen.getByRole('button', { name: 'Stay here' }));
    expect(h.onClose).not.toHaveBeenCalled();
  });
});
