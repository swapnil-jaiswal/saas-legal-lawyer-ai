// "Exact text that will be sent" on the extraction sheet is the text the request carries, byte for byte. The sheet is
// built as the workspace builds it (previewMask over extractText with the register's map) and drawn by MaskPreview; the
// request is made by runExtract with the real masking and the real outgoing builder, and caught at the client. The
// shown text and the request's maskedText must be the same string, and neither may hold a registered name.
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import type { OutgoingBody, CallResult, DraftingCore, DraftingDeps } from '../contract';
import type { ModelResponse } from '@arzi/core/api';
import type * as M from '@arzi/core/matter';
import { buildMaskMapFromParties, maskDeep, previewMask } from '@arzi/core/masking';
import { emptyMatter } from '@arzi/core/matterOps';
import { MaskPreview } from '../features/matter/MaskPreview';
import { buildOutgoing } from './outgoing';
import { extractText, runExtract } from './runExtract';

const NAMES = /zorvan|quillfeather|mirel|tandakar/i;
const party = (id: string, order: number, name: string, role: M.PartyRole): M.Party =>
  ({ id, role, order, name, aliases: [], description: '' });
const PARTIES: M.Party[] = [party('pa', 1, 'Zorvan Quillfeather', 'petitioner'), party('pb', 2, 'Mirel Tandakar', 'respondent')];
// Only the masking runs before the call; the client below refuses, so nothing after it is reached.
const core = { buildMaskMapFromParties, maskDeep } as unknown as DraftingCore;
const noop = (): void => undefined;

const withText = (order: string | null, bare: string): M.MatterBodyV1 => ({
  ...emptyMatter(), parties: PARTIES, bareFacts: bare,
  impugnedOrder: order === null ? null : { text: order, date: null, authority: '', reference: '' },
});

/** The exact text the sheet shows, read from the screen. */
const shownText = (matter: M.MatterBodyV1): string => {
  const preview = previewMask(extractText(matter), buildMaskMapFromParties(matter.parties));
  const { container, unmount } = render(<MaskPreview preview={preview} suggestedNotInRegister={[]} onConfirm={noop}
    onCancel={noop} onAddName={noop} onRefresh={noop} parties={PARTIES} />);
  const text = container.querySelector('pre')?.textContent ?? null;
  unmount();
  if (text === null) throw new Error('no exact text on the sheet');
  return text;
};

/** The maskedText of the body that runExtract hands to the client. */
const sentText = async (matter: M.MatterBodyV1): Promise<{ json: string; maskedText: string }> => {
  const bodies: string[] = [];
  const call = vi.fn(async (body: OutgoingBody<'model'>): Promise<CallResult<ModelResponse>> => {
    bodies.push(body.json);
    return { ok: false, status: 0, code: 'network', message: '', retryable: false };
  });
  let n = 0;
  const deps: DraftingDeps = { client: { call }, build: buildOutgoing, core, now: () => '2026-12-19T10:00:00.000Z',
    newId: () => `id-${++n}` };
  await runExtract({ matterId: 'mat-1', matter }, deps);
  expect(bodies).toHaveLength(1);
  const json = bodies[0] as string;
  const parsed = JSON.parse(json) as { task: string; maskedText: string };
  expect(parsed.task).toBe('extract');
  return { json, maskedText: parsed.maskedText };
};

describe('extraction sheet: the exact text is the text sent', () => {
  it('with only Bare facts filled, shows no padding the request does not carry', async () => {
    const matter = withText(null, '  Zorvan Quillfeather was dismissed by Mirel Tandakar on 3 March 2030.\n');
    const shown = shownText(matter);
    const sent = await sentText(matter);
    expect(shown).toBe(sent.maskedText);
    expect(shown).toBe('[[PARTY_1]] was dismissed by [[PARTY_2]] on 3 March 2030.');
    // The old sheet padded the text with the empty order and two newlines; that is not what is sent.
    expect(shown.startsWith('\n')).toBe(false);
    expect(sent.json).not.toMatch(NAMES);
    expect(shown).not.toMatch(NAMES);
  });

  it('with every field filled, shows the order and the bare facts exactly as they are sent', async () => {
    const matter = withText('  ORDER: the services of Zorvan Quillfeather are ended.  ',
      'Mirel Tandakar gave no notice.\n\nZorvan Quillfeather appealed.  ');
    const shown = shownText(matter);
    const sent = await sentText(matter);
    expect(shown).toBe(sent.maskedText);
    expect(shown).toBe('ORDER: the services of [[PARTY_1]] are ended.\n\n[[PARTY_2]] gave no notice.\n\n[[PARTY_1]] appealed.');
    expect(sent.json).not.toMatch(NAMES);
    expect(shown).not.toMatch(NAMES);
  });

  it('with an order and empty bare facts, sends and shows the order alone', async () => {
    const matter = withText('Mirel Tandakar passed the order.', '   ');
    const shown = shownText(matter);
    const sent = await sentText(matter);
    expect(shown).toBe(sent.maskedText);
    expect(shown).toBe('[[PARTY_2]] passed the order.');
  });
});
