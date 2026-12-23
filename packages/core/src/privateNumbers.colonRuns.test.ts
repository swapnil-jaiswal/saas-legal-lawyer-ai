import { describe, expect, it } from 'vitest';
import { mask, unmask } from './masking';
import type { MaskMap } from './masking';
import { withPrivateNumbersHidden } from './privateNumbers';

const empty = { entries: [], keepIds: [] } as unknown as MaskMap;
const run = (texts: readonly string[]): { sent: string[]; back: string[] } => {
  const map = withPrivateNumbersHidden(empty, texts);
  const sent = texts.map((text) => mask(text, map));
  return { sent, back: sent.map((text) => unmask(text, map)) };
};

// All numbers are invented, and broken up with ~ so that no line holds one whole.
const whole = (text: string): string => text.replaceAll('~', '');

describe('a number beside a colon and a shorter number inside its digits', () => {
  it.each([
    [['Account:123~456~7890123456789012 is the reference.', 'His account 123~456~789012 was frozen.'], '123~456~789012 was'],
    [['Aadhaar 989~198~7807; A/c No.:919~891~987807: '], 'Aadhaar 989~198~7807'],
    [['Customer ID:919~876~543210', 'Aadhaar 987~654~3210 was shown.'], 'Aadhaar 987~654~3210'],
    [['A/c:001~234~56789012 stands in the passbook. The account 123~456~789012 was frozen.'], 'account 123~456~789012'],
    [['खाता:१२३~४५६~७८९०१२३४५ तथा खाता ३४५~६७८~९०१२'], 'खाता ३४५~६७८~९०१२'],
  ])('hides the shorter number too: %j', (broken, readable) => {
    const texts = broken.map(whole);
    const { sent, back } = run(texts);
    expect(sent.join('\n')).not.toContain(whole(readable));
    expect(back).toEqual(texts);
  });

  it.each([
    [['A/c No.:098~765~43210. खाता संख्या ९८७~६५४~३२१०.']],
    [['Rs:379~500~3112. UTR:037~950~03112)']],
    [['UTR 927~960~3638/2020 खाता संख्या 927~9 6~036 38; ']],
    [['Account 753~2-8~441-47 and phone +91 ~753~2844147.']],
    [['Customer ID:795~801~3046. His office telephone is (0795) 801~3046.']],
    [['Account:957~71-7~151199; the bank ref is 91-957~717~151199/- as shown.']],
    [['A/c No.:084~879~76099; see ref (0091~848~7976099) in the passbook.']],
    [['Account 918~933~601466. Call +91 893~360~1466. Rs 089~336~01466 paid.']],
    [['Rs. 379~500~3112 was paid. Account 037~950~03112 was used.']],
  ])('brings every number back as it was typed: %j', (broken) => {
    const texts = broken.map(whole);
    expect(run(texts).back).toEqual(texts);
  });
});
