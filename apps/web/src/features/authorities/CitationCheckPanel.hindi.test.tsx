// The citation check panel read in Hindi: no English word left on the screen in any state, the
// same buttons and the same values out as in English, and the advocate's own words kept when the
// interface language changes while the screen is open.
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import type { ComponentType } from 'react';
import { UiLangProvider } from '../../i18n/language';
import { englishLeft, renderHindi } from '../../i18n/testing';
import type { UiLang } from '@arzi/core/signaturesNext';
import type { CitationCheckPanelProps } from '../../contract';
import type { SupportControls } from './supportControls';
import type { CitationCheck, ConfirmationState } from '@arzi/core/citations';

const modPath = './CitationCheckPanel';
const { CitationCheckPanel } = (await import(/* @vite-ignore */ modPath)) as {
  CitationCheckPanel: ComponentType<CitationCheckPanelProps & SupportControls> };

type Props = CitationCheckPanelProps & SupportControls;

const key = 'p1:au1#ps1:0';
// The advocate's own words and the masked body: data, so they stay as written in both languages.
const proposition = 'A transfer without reasons is arbitrary.';
const passage = 'an order of transfer must record reasons';
const sentBody = '{"task":"support_check","proposition":"[[PARTY_1]] was not heard"}';
const reason = 'The terms do not allow sending this passage to the model, so support was not checked.';
const DATA = [proposition, passage, sentBody, reason, '[[PARTY_1]]'];

const check = (over: Partial<CitationCheck> = {}): CitationCheck => ({
  occurrence: { key, paragraphId: 'p1', authorityId: 'au1', passageId: 'ps1', start: 0, end: 10 },
  proposition, identity: 'found', quotation: 'exact', support: 'supported', laterTreatment: 'not_checked',
  differingFields: [], firstDifferenceAt: null, supportReason: null, supportOutcome: 'supports',
  passageStatus: 'available', ...over,
});

const props = (over: Partial<Props> = {}, states: [string, ConfirmationState][] = [[key, 'missing']]): Props => ({
  checks: [check()], status: () => 'found', states: new Map(states),
  passageText: () => passage, gate: { allowed: false, blocking: [{ key, reason: 'missing' }], unlisted: 0 },
  hasLocatableText: () => true, onConfirm: vi.fn(), onRecheck: vi.fn(), busy: false, ...over,
});

const item = (): ReturnType<typeof within> =>
  within(within(screen.getByRole('list', { name: 'हवालों की जाँचें' })).getAllByRole('listitem')[0]!);
const row = (start: string): HTMLElement =>
  item().getByRole('row', { name: new RegExp(`^${start}`) });
const gate = (): ReturnType<typeof within> => within(screen.getByRole('region', { name: 'हवालों की जाँचें' }));

/** Hindi on the screen, no English left but the data that came in. Unmount it before rendering again. */
const inHindi = (p: Props, data: readonly (string | RegExp)[] = DATA): { unmount(): void } => {
  const view = renderHindi(<CitationCheckPanel {...p} />);
  expect(englishLeft(document.body, data)).toEqual([]);
  return view;
};

describe('CitationCheckPanel in Hindi', () => {
  it('shows a filled citation with no English left', () => {
    inHindi(props());
    expect(item().getByText(proposition)).toBeInTheDocument();
    expect(item().getByText(passage)).toBeInTheDocument();
  });

  it('shows the empty screen with no English left', () => {
    inHindi(props({ checks: [], gate: { allowed: true, blocking: [], unlisted: 0 } }));
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('shows every value of every check row in Hindi', () => {
    const identityHindi: Record<string, string> = {
      found: 'मिला', details_differ: 'मिला पर ब्यौरा अलग है', not_found: 'नहीं मिला',
      lookup_failed: 'खोज विफल रही', not_checked: 'अभी जाँचा नहीं गया' };
    for (const [identity, words] of Object.entries(identityHindi)) {
      const p = props({ checks: [check({ identity: identity as CitationCheck['identity'] })] });
      const view = renderHindi(<CitationCheckPanel {...p} />);
      expect(row('पहचान'), identity).toHaveTextContent(words);
      expect(englishLeft(document.body, DATA), identity).toEqual([]);
      view.unmount();
    }
    const quotations = ['exact', 'differs', 'not_checked', 'not_applicable'] as const;
    for (const quotation of quotations) {
      const view = renderHindi(<CitationCheckPanel {...props({ checks: [check({ quotation })] })} />);
      expect(englishLeft(document.body, DATA), quotation).toEqual([]);
      view.unmount();
    }
    const supports = ['supported', 'unsupported', 'unclear', 'not_checked'] as const;
    for (const support of supports) {
      const view = renderHindi(<CitationCheckPanel {...props({ checks: [check({ support })] })} />);
      expect(englishLeft(document.body, DATA), support).toEqual([]);
      view.unmount();
    }
    const statuses = ['found', 'found_details_differ', 'found_passage_unsupported', 'found_passage_unclear', 'not_found', 'lookup_failed', 'not_checked'] as const;
    for (const status of statuses) {
      const view = renderHindi(<CitationCheckPanel {...props({ status: () => status })} />);
      expect(englishLeft(document.body, DATA), status).toEqual([]);
      expect(item().getByText(/कुल मिलाकर/)).toBeInTheDocument();
      view.unmount();
    }
  });

  it('names the four rows and writes every answer in Hindi', () => {
    inHindi(props({ checks: [check({ identity: 'details_differ', quotation: 'differs', support: 'unsupported' })],
      status: () => 'found_details_differ' }));
    expect(row('पहचान')).toHaveTextContent('मिला पर ब्यौरा अलग है');
    expect(row('अक्षरशः उद्धरण')).toHaveTextContent('नहीं मिलता');
    expect(row('प्रतिपाद्य का समर्थन')).toHaveTextContent('समर्थन नहीं देता');
    expect(row('बाद के निर्णयों का रुख')).toHaveTextContent('ऐप ने जाँचा नहीं');
    expect(item().getByText('कुल मिलाकर: मिला पर ब्यौरा अलग है')).toBeInTheDocument();
  });

  it('names a partly supporting passage as partial in Hindi, in the row and overall', () => {
    const partly = check({ support: 'unclear', supportOutcome: 'unclear' });
    inHindi(props({ checks: [partly], status: () => 'found_passage_unclear' }, [[key, 'current']]));
    expect(row('प्रतिपाद्य का समर्थन')).toHaveTextContent('आंशिक समर्थन देता है');
    expect(item().getByText('कुल मिलाकर: मिला, पर अंश केवल आंशिक समर्थन देता है')).toBeInTheDocument();
    expect(item().queryByText('कुल मिलाकर: मिला')).not.toBeInTheDocument();
  });

  it('offers every button and every read-aloud name in Hindi', () => {
    inHindi(props({ onCheckAll: vi.fn(), onCheckSupport: vi.fn(), supportPreview: () => ({ ok: true as const, text: sentBody }) }));
    expect(screen.getByRole('button', { name: 'सभी हवालों की जाँच करें' })).toBeInTheDocument();
    expect(item().getByRole('button', { name: 'पुष्टि करें' })).toBeInTheDocument();
    expect(item().getByRole('button', { name: 'समर्थन जाँचें' })).toBeInTheDocument();
    expect(item().getByText('देखें क्या भेजा जाता है')).toBeInTheDocument();
    expect(gate().getByText('डाउनलोड रुका हुआ है')).toBeInTheDocument();
  });

  it('says what is confirmed and what lapsed in Hindi', () => {
    const current = inHindi(props({}, [[key, 'current']]));
    expect(item().getByText('पुष्ट')).toBeInTheDocument();
    current.unmount();
    inHindi(props({}, [[key, 'lapsed']]));
    expect(item().getByText('पुष्टि टूट गई')).toBeInTheDocument();
    expect(item().getByText(/पुष्टि के बाद पाठ बदल गया है/)).toBeInTheDocument();
  });

  it('shows every hint branch in Hindi', () => {
    const failed = inHindi(props({ checks: [check({ identity: 'lookup_failed', passageStatus: 'lookup_failed',
      quotation: 'not_checked', support: 'not_checked' })], status: () => 'lookup_failed', onRecheck: vi.fn() }));
    expect(item().getByText(/खोज विफल रही, इसलिए ऐप अभी पहचान या उद्धरण की जाँच नहीं कर सकता/)).toBeInTheDocument();
    failed.unmount();
    inHindi(props({ checks: [check({ passageStatus: 'changed', quotation: 'not_checked' })] }, [[key, 'lapsed']]))
      .unmount();
    inHindi(props({ checks: [check({ passageStatus: 'lookup_failed', quotation: 'not_checked', support: 'not_checked' })],
      passageText: () => null, hasLocatableText: () => false })).unmount();
    inHindi(props({ hasLocatableText: () => false, passageText: () => null })).unmount();
    inHindi(props({ checks: [check({ support: 'not_checked', supportOutcome: 'not_run', supportReason: reason })] }));
    expect(item().getByText(reason)).toBeInTheDocument();
  });

  it('shows the paid check, busy and the sentence sent in Hindi', () => {
    inHindi(props({ onCheckSupport: vi.fn(), onCheckAll: vi.fn(), busy: true, supportBusy: true,
      supportPreview: () => ({ ok: false as const, message: 'This passage is too short to send.' }) }),
    [...DATA, 'This passage is too short to send.']);
    expect(item().getByRole('button', { name: 'समर्थन जाँचें' })).toBeDisabled();
  });

  it('counts one and many in Hindi', () => {
    const none = inHindi(props({ gate: { allowed: false, blocking: [], unlisted: 0 } }));
    expect(gate().getByText('किसी हवाले पर ध्यान देने की ज़रूरत नहीं')).toBeInTheDocument();
    expect(gate().getByText('ऐसा कोई हवाला नहीं जो सूची में न हो')).toBeInTheDocument();
    none.unmount();
    const one = inHindi(props({ gate: { allowed: false, blocking: [{ key, reason: 'missing' }], unlisted: 1 } }));
    expect(gate().getByText('1 हवाले पर ध्यान देना है')).toBeInTheDocument();
    expect(gate().getByText(/पाठ में 1 ऐसा हवाला है/)).toBeInTheDocument();
    one.unmount();
    inHindi(props({ gate: { allowed: false, blocking: [{ key, reason: 'missing' }, { key: 'p2:au1#ps1:0', reason: 'lapsed' }], unlisted: 2 } }));
    expect(gate().getByText('2 हवालों पर ध्यान देना है')).toBeInTheDocument();
    expect(gate().getByText(/पाठ में 2 ऐसे हवाले हैं/)).toBeInTheDocument();
  });

  it('says the citation checks passed in Hindi and never a download is allowed', () => {
    inHindi(props({ gate: { allowed: true, blocking: [], unlisted: 0 } }, [[key, 'current']]));
    expect(gate().getByRole('heading', { name: 'हवालों की जाँचें' })).toBeInTheDocument();
    expect(gate().getByText('हवालों की जाँचें पूरी हुईं')).toBeInTheDocument();
    expect(gate().queryByText('डाउनलोड की अनुमति है')).not.toBeInTheDocument();
    expect(gate().getByText(/हर हवाला नज़ीरों की सूची में है और पुष्ट है/)).toBeInTheDocument();
  });

  it('calls back with exactly the values English sends', async () => {
    const english = props({ onConfirm: vi.fn(), onRecheck: vi.fn(), onCheckSupport: vi.fn(), onCheckAll: vi.fn(),
      checks: [check({ identity: 'lookup_failed', passageStatus: 'lookup_failed', quotation: 'not_checked', support: 'not_checked' })],
      status: () => 'lookup_failed' });
    const inEnglish = render(<CitationCheckPanel {...english} />);
    const first = within(screen.getByRole('list', { name: 'Citation checks' })).getAllByRole('listitem')[0]!;
    await userEvent.click(within(first).getByRole('button', { name: 'Confirm' }));
    await userEvent.click(within(first).getByRole('button', { name: 'Recheck' }));
    await userEvent.click(within(first).getByRole('button', { name: 'Check support' }));
    await userEvent.click(screen.getByRole('button', { name: 'Check all citations' }));
    inEnglish.unmount();

    const hindi = props({ onConfirm: vi.fn(), onRecheck: vi.fn(), onCheckSupport: vi.fn(), onCheckAll: vi.fn(),
      checks: [check({ identity: 'lookup_failed', passageStatus: 'lookup_failed', quotation: 'not_checked', support: 'not_checked' })],
      status: () => 'lookup_failed' });
    renderHindi(<CitationCheckPanel {...hindi} />);
    const second = within(screen.getByRole('list', { name: 'हवालों की जाँचें' })).getAllByRole('listitem')[0]!;
    await userEvent.click(within(second).getByRole('button', { name: 'पुष्टि करें' }));
    await userEvent.click(within(second).getByRole('button', { name: 'दोबारा जाँचें' }));
    await userEvent.click(within(second).getByRole('button', { name: 'समर्थन जाँचें' }));
    await userEvent.click(screen.getByRole('button', { name: 'सभी हवालों की जाँच करें' }));

    expect(hindi.onConfirm).toHaveBeenNthCalledWith(1, key);
    expect(hindi.onRecheck).toHaveBeenNthCalledWith(1, key);
    expect(hindi.onCheckSupport).toHaveBeenNthCalledWith(1, key);
    expect(hindi.onCheckAll).toHaveBeenCalledTimes(1);
    expect([hindi.onConfirm, hindi.onRecheck, hindi.onCheckSupport].map((fn) => (fn as unknown as { mock: { calls: unknown[] } }).mock.calls))
      .toEqual([english.onConfirm, english.onRecheck, english.onCheckSupport].map((fn) => (fn as unknown as { mock: { calls: unknown[] } }).mock.calls));
  });

  it('keeps the advocate\'s words when the language changes with the screen open', async () => {
    const Switch = (p: Props) => {
      const [lang, setLang] = useState<UiLang>('hi');
      return (
        <UiLangProvider value={lang}>
          <button type="button" onClick={() => setLang(lang === 'hi' ? 'en' : 'hi')}>भाषा</button>
          <CitationCheckPanel {...p} />
        </UiLangProvider>
      );
    };
    const p = props();
    render(<Switch {...p} />);
    expect(item().getByText(proposition)).toBeInTheDocument();
    expect(item().getByText(passage)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'भाषा' }));
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeInTheDocument();
    const english = within(within(screen.getByRole('list', { name: 'Citation checks' })).getAllByRole('listitem')[0]!);
    expect(english.getByText(proposition)).toBeInTheDocument();
    expect(english.getByText(passage)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'भाषा' }));
    expect(item().getByText(proposition)).toBeInTheDocument();
    await userEvent.click(item().getByRole('button', { name: 'पुष्टि करें' }));
    expect(p.onConfirm).toHaveBeenCalledWith(key);
  });

  // ---- One list of gap kinds: every mix of two kinds, each named with its own count, in Hindi ----
  const HINDI_OUTCOME = {
    does_not_support: { support: 'unsupported', supportOutcome: 'does_not_support' },
    unclear: { support: 'not_checked', supportOutcome: 'unclear' },
    not_checked: { support: 'not_checked', supportOutcome: 'not_run' },
  } as const;
  type HindiGapKind = keyof typeof HINDI_OUTCOME;
  const HINDI_GAP_WORDS: Record<HindiGapKind, string> = {
    does_not_support: '1 हवाले की पुष्टि आपने की है; ऐप की जाँच कहती है कि अंश इसका समर्थन नहीं करता',
    unclear: '1 हवाले की पुष्टि आपने की है; ऐप की जाँच कहती है कि अंश इसका केवल आंशिक समर्थन करता है',
    not_checked: '1 हवाले की पुष्टि आपने की है; ऐप यह जाँच नहीं सका कि अंश उसका समर्थन करता है या नहीं',
  };
  const HINDI_PAIRS: [HindiGapKind, HindiGapKind][] = [
    ['does_not_support', 'unclear'], ['does_not_support', 'not_checked'], ['unclear', 'not_checked'],
  ];
  it.each(HINDI_PAIRS)('names %s and %s each with its count in Hindi, with no clearance sentence', (first, second) => {
    const secondKey = 'p2:au1#ps1:0';
    const secondCheck = check({ ...HINDI_OUTCOME[second], proposition: 'Second point.',
      occurrence: { key: secondKey, paragraphId: 'p2', authorityId: 'au1', passageId: 'ps1', start: 0, end: 10 } });
    const p = props({ checks: [check(HINDI_OUTCOME[first]), secondCheck], gate: { allowed: true, blocking: [], unlisted: 0 } },
      [[key, 'current'], [secondKey, 'current']]);
    inHindi(p, [...DATA, 'Second point.']);
    expect(gate().getByText(HINDI_GAP_WORDS[first])).toBeInTheDocument();
    expect(gate().getByText(HINDI_GAP_WORDS[second])).toBeInTheDocument();
    expect(gate().queryByText('हवालों की जाँचें पूरी हुईं')).not.toBeInTheDocument();
    expect(gate().queryByText('किसी हवाले पर ध्यान देने की ज़रूरत नहीं')).not.toBeInTheDocument();
    expect(gate().queryByText(/पाठ में हर हवाला प्राधिकार सूची में है और पुष्ट है/)).not.toBeInTheDocument();
  });
});
