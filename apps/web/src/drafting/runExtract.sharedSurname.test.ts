// A fact from a sentence with the client's surname beside a father's name keeps its quotation, and so does every fact
// after it. The masking, the grounding and the reading of the answer are the real ones. Every name is invented.
import { expect, it } from 'vitest';
import * as K from '@arzi/core/masking';
import * as G from '@arzi/core/grounding';
import * as S from '@arzi/core/sections';
import type * as M from '@arzi/core/matter';
import { emptyMatter } from '@arzi/core/matterOps';
import type { ExtractRequest } from '@arzi/core/api';
import type { DraftingDeps } from '../contract';
import { buildOutgoing } from './outgoing';
import { runExtract } from './runExtract';

const AT = '2026-12-13T10:00:00.000Z';
it.each([
  ['Tavrin Qoshelle', 'Qoshelle', 'S/o Balmir Qoshelle filed the reply.', 'The clerk closed the file.'],
  ['तवरिन कोसेल', 'कोसेल', 'पुत्र बलमीर कोसेल ने जवाब दिया।', 'लिपिक ने फाइल बंद की।'],
  ['Aelvor Drevnok', 'Drevnok', 'S/o Zelmun Drevnok filed a reply.', 'The clerk sealed it.'],
])('keeps both quotations beside the surname of %s', async (name, alias, first, second) => {
  const matter: M.MatterBodyV1 = { ...emptyMatter(), bareFacts: `${first} ${second}`,
    parties: [{ id: 'a', role: 'petitioner', order: 1, name, aliases: [alias], description: '' },
      { id: 'b', role: 'respondent', order: 2, name: 'Murvek Selk', aliases: ['3'], description: '' }] };
  let n = 0;
  const deps = { build: buildOutgoing, now: () => AT, newId: () => `00000000-0000-4000-8000-${String((n += 1)).padStart(12, '0')}`,
    core: { ...K, ...G, ...S },
    client: { call: async (body: { json: string }) => {
      const sent = JSON.parse(body.json) as ExtractRequest;
      // The model works from the masked text it was sent, sentence by sentence, as it does in use.
      const sentences = sent.maskedText.split(/(?<=[.।])\s*/u).filter((part) => part.trim() !== '');
      const output: M.ExtractOutput = { facts: sentences.map((line) => ({ text: line, quote: line })),
        chronology: [], questions: [] };
      return { ok: true, data: { requestId: sent.requestId, task: 'extract', output, truncated: false,
        usage: { model: 'light-model', promptVersion: 'e3', inputTokens: 1, outputTokens: 1, costMicroUsd: 1 } } };
    } } } as unknown as DraftingDeps;
  const result = await runExtract({ matterId: 'm1', matter }, deps);
  expect(result).toMatchObject({ ok: true });
  if (!result.ok) return;
  expect(result.matter.facts.map((fact) => fact.quote)).toEqual([first, second]);
  expect(result.matter.facts.map((fact) => fact.text)).toEqual([first, second]);
});
