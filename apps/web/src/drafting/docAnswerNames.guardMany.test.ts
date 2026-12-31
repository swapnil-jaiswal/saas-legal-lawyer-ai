// The final check over a request that carries 2,000 different nine-digit account numbers reads the added number
// entries without a regular expression for each. The time is printed, not asserted. A second seeded test compares
// withRequestHidden and buildOutgoing, run with the earlier masking module and with the present one, on 2,000
// generated requests. Invented numbers, names and facts only.
import { describe, expect, it, vi } from 'vitest';
import { buildMaskMapFromParties, findUnmasked, maskDeep } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';
import { emptyMatter } from '@arzi/core/matterOps';
import { withRequestHidden } from './docAnswerNames';

const PARTIES = [{ id: 'p1', role: 'petitioner' as const, order: 1, name: 'Suresh Sundar', aliases: [], description: '' }];

describe('the final check reads many number entries in one pass', () => {
  it('prints the time of withRequestHidden and maskDeep for 2,000 number entries', () => {
    const paragraphs: string[] = [];
    for (let i = 0; i < 2000; i += 1) {
      paragraphs.push(`Account ${String(100000000 + i * 2)}, court of the judge. `);
    }
    const request = {
      task: 'revise_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', matter: {}, context: [], authorities: [],
      current: { sectionId: 'facts', paragraphs: [{ id: 'p-1', text: paragraphs.join(''), factIds: [], basis: null }] },
      instruction: 'Repeat the point plainly.',
    };
    const started = performance.now();
    const map = withRequestHidden({ entries: [] }, null, emptyMatter(), request);
    const masked = maskDeep(request, map);
    const took = performance.now() - started;
    process.stdout.write(`withRequestHidden and maskDeep with 2000 number entries: ${took.toFixed(0)} ms\n`);
    expect(map.entries).toHaveLength(2000);
    const maskedText = (masked as { current: { paragraphs: { text: string }[] } }).current.paragraphs[0]?.text ?? '';
    expect(maskedText).toContain('[[PARTY_1]]');
    expect(maskedText).not.toContain('100000000');
    expect(findUnmasked(JSON.stringify(masked), map)).toEqual([]);
  }, 120000);
});

// ---- seeded comparison through withRequestHidden and buildOutgoing ----

const rng = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
};

const DEV_DIGITS = '\u0966\u0967\u0968\u0969\u096a\u096b\u096c\u096d\u096e\u096f';
const toDevanagari = (digits: string): string => digits.replace(/[0-9]/gu, (d) => DEV_DIGITS.charAt(Number(d)));
const EDGES = ['1', '2', '3', ' ', '-', '.', '/', '\u00a0', '\u200b', '\u200c', '\u200d', '\u00ad', '\u096b', 'a', '\u0928', '\u00b2'];
const FILLERS = ['the court', 'reads', 'and', 'then', 'filed', 'by', 'the', 'counsel', 'in', 'matter'];

const requestFor = (text: string, index: number): Record<string, unknown> => ({
  task: 'revise_section', matterId: 'm-1', requestId: `r-${String(index)}`, sectionId: 'facts', matter: {},
  context: [], authorities: [],
  current: { sectionId: 'facts', paragraphs: [{ id: 'p-1', text, factIds: [], basis: null }] },
  instruction: 'Repeat the point plainly.',
});

const generateRequests = (r: () => number): Record<string, unknown>[] => {
  const requests: Record<string, unknown>[] = [];
  for (let i = 0; i < 2000; i += 1) {
    const digits = String(100000000 + i * 3);
    const edge = (): string => EDGES[Math.floor(r() * EDGES.length)] as string;
    const pick = Math.floor(r() * 9);
    let text: string;
    if (pick === 0) text = `Account ${digits}, court of the judge.`;
    else if (pick === 1) text = `Card ${digits}${String(1000 + (i % 9000))} was used.`;
    else if (pick === 2) text = `${edge()}${digits}${edge()} was paid.`;
    else if (pick === 3) text = `Account ${Array.from(digits).join(' ')} was paid.`;
    else if (pick === 4) text = `Account ${Array.from(digits).join('-')} was paid.`;
    else if (pick === 5) text = `Account ${toDevanagari(digits)} was paid.`;
    else if (pick === 6) text = `Paid to Suresh Sundar, account ${digits}.`;
    else if (pick === 7) {
      const joiner = ['\u200b', '\u200c', '\u200d', '\u00ad'][Math.floor(r() * 4)] as string;
      text = `Account ${digits.slice(0, 4)}${joiner.repeat(501)}${digits.slice(4)} was paid.`;
    } else text = `Account ${digits} and ${FILLERS[Math.floor(r() * FILLERS.length)] as string}.`;
    if (r() < 0.4) text = `${text} ${FILLERS[Math.floor(r() * FILLERS.length)] as string}.`;
    requests.push(requestFor(text, i));
  }
  return requests;
};

const runWith = async (useOld: boolean, requests: Record<string, unknown>[]): Promise<string[]> => {
  vi.resetModules();
  if (useOld) {
    // The earlier code knows no alias notes, so its two readers of them say "none".
    vi.doMock('@arzi/core/masking', async () => ({
      ...await import('../../../../packages/core/test-support/masking.oldGuard'),
      isAliasOnlyEntry: () => false, keepAliasOnly: (_from: MaskMap, to: MaskMap) => to,
    }));
  } else {
    vi.doUnmock('@arzi/core/masking');
  }
  const doc = await import('./docAnswerNames');
  const outgoing = await import('./outgoing');
  const core = await import('@arzi/core/masking');
  const matter = (await import('@arzi/core/matterOps')).emptyMatter();
  const base: MaskMap = { entries: [...buildMaskMapFromParties(PARTIES).entries,
    { original: '123456789012', token: '[[PARTY_9]]', hidden: true }] };
  return requests.map((request) => {
    const map = doc.withRequestHidden(base, null, matter, request);
    const masked = core.maskDeep(request, map);
    const built = outgoing.buildOutgoing('model', request as never, map);
    return JSON.stringify({ entries: map.entries, masked, built });
  });
};

describe('withRequestHidden and buildOutgoing keep their answers on 2,000 requests', () => {
  it('gives the same map, masked body and outgoing result as the earlier code', async () => {
    const requests = generateRequests(rng(0x5eedb0b));
    const started = performance.now();
    const before = await runWith(true, requests);
    const after = await runWith(false, requests);
    const took = performance.now() - started;
    process.stdout.write(`withRequestHidden and buildOutgoing on 2000 requests, both modules: ${took.toFixed(0)} ms\n`);
    expect(after).toHaveLength(2000);
    for (let i = 0; i < after.length; i += 1) {
      if (before[i] !== after[i]) {
        throw new Error(`request ${String(i)} differs:\n${String(before[i])}\n${String(after[i])}`);
      }
    }
    expect(before).toEqual(after);
  }, 600000);
});
