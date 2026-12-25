// A check pressed while the tab is still reading the stored passages waits for that request instead of paying for the
// same judgment again. Every name and word is invented.
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { AuthorityEntry } from '@arzi/core/citations';
import { compareQuotation } from '@arzi/core/citations';
import { citeOccurrences, contextText, identityFromMeta, propositionFor, sha256Hex } from '@arzi/core/checks';
import { parseSupportOutput } from '@arzi/core/grounding';
import { buildMaskMapFromParties, findUnmasked, maskDeep } from '@arzi/core/masking';
import type * as M from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import { extractQuotations } from '@arzi/core/quotation';
import type { IkClient, ModelClient } from '../contract';
import { createJudgmentCache } from '../authorities/judgmentCache';
import { runChecks } from '../authorities/runChecks';
import { buildOutgoing } from '../drafting/outgoing';
import type { AuthoritiesOptions } from './useAuthorities';
import { useAuthorities } from './useAuthorities';

const TEXT = 'Invented judgment words about a made up boundary wall.';
const core = { citeOccurrences, identityFromMeta, propositionFor, compareQuotation, extractQuotations,
  parseSupportOutput, maskDeep, findUnmasked, buildMaskMapFromParties };

it.each(['free', 'support'])('asks for the judgment once when the %s check is pressed during the read', async (what) => {
  const entry: AuthorityEntry = { authority: { id: 'a', ikDocId: '101', title: 'Invented report', citation: '(2031) 4 ZQX 1',
    court: 'Invented Court', date: '2001-01-01', fetchedAt: '2026-12-13T10:00:00.000Z' }, source: 'search',
    addedAt: '2026-12-13T10:00:00.000Z', identity: 'found',
    passages: [{ id: 'm', start: 0, end: 8, sha256: await sha256Hex(contextText(TEXT.slice(0, 8))) }] };
  let saved: M.MatterBodyV1 = { ...emptyMatter(), authorities: [entry],
    parties: [{ id: 'p-1', role: 'petitioner', order: 1, name: 'Zorvan Quillet', aliases: [], description: '' }],
    sections: { facts: { currentRev: 1, revisions: [{ rev: 1, at: '2026-12-13T10:00:00.000Z', source: 'typed',
      paragraphs: [{ id: 'q1', text: 'The wall is lawful {{cite:a#m}}.' }] }] } } as unknown as M.MatterBodyV1['sections'] };
  const pending: (() => void)[] = [];
  const calls: string[] = [];
  const meta = { docId: '101', title: 'Invented report', court: 'Invented Court', date: '2001-01-01',
    citations: ['(2031) 4 ZQX 1'] };
  const reply = (kind: string) => {
    calls.push(kind);
    return new Promise((resolve) => pending.push(() => resolve({ ok: true, data: {
      attribution: { text: 'Source', url: 'https://example.com' }, costMicroUsd: 1,
      permissions: { allowModelTransfer: true, allowSessionCache: true }, found: true, meta,
      ...(kind === 'doc' ? { text: TEXT } : {}) } })));
  };
  const options: AuthoritiesOptions = {
    matterId: 'd1', matter: saved, core, runChecksFn: runChecks, build: buildOutgoing, active: true,
    ik: { meta: vi.fn(() => reply('meta')), doc: vi.fn(() => reply('doc')), search: vi.fn(), fragment: vi.fn() } as unknown as IkClient,
    model: { call: vi.fn(async () => ({ ok: false, status: 502, code: 'upstream_error', message: '', retryable: true })) } as unknown as ModelClient,
    cache: createJudgmentCache({ maxEntries: 5 }), now: () => '2026-12-13T10:00:00.000Z', newId: () => 'n',
    editWith: (change) => { saved = change(saved); },
  };
  const hook = renderHook((p: AuthoritiesOptions) => useAuthorities(p), { initialProps: options });
  const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 10)); });
  await tick();
  await act(async () => {
    if (what === 'free') void hook.result.current.runChecksNow();
    else void hook.result.current.checkAll();
  });
  for (let i = 0; i < 8; i++) {
    await tick();
    await act(async () => { pending.shift()?.(); });
  }
  expect(calls).toEqual(['doc']);
  expect(hook.result.current.checksBusy).toBe(false);
  expect(hook.result.current.supportBusy).toBe(false);
  expect(hook.result.current.checks.map((row) => row.passageStatus)).toEqual(['available']);
});
