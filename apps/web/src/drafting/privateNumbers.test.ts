// The added long-number pass on the one send path: what leaves is a token, what returns is the same text.
import { describe, expect, it } from 'vitest';
import { buildMaskMapFromParties, findUnmasked, maskDeep, unmaskDeep } from '@arzi/core/masking';
import type { MaskMap } from '@arzi/core/masking';
import { emptyMatter } from '@arzi/core/matterOps';
import { withOutgoingHidden } from './docAnswerNames';
import { buildOutgoing } from './outgoing';

const mapOf = (): MaskMap => buildMaskMapFromParties([
  { id: 'p1', order: 1, name: 'Zorvan Quillfeather', aliases: [] },
]);

const revisionOf = (text: string): Record<string, unknown> => ({
  task: 'revise_section', matterId: 'm-1', requestId: 'r-1', sectionId: 'facts', docType: 'substitution_application',
  matter: {}, context: [], authorities: [],
  current: { sectionId: 'facts', paragraphs: [{ id: 'p1', text, factIds: [], basis: null }] },
  instruction: text,
});

const cardMapOf = (): MaskMap => buildMaskMapFromParties([
  { id: 'p1', order: 1, name: 'Zorvan Quillfeather', aliases: [] },
]);

describe('long private numbers on the send path', () => {
  it('sends a token for a long account number, a card number and Devanagari digits, and restores exactly', () => {
    const map = mapOf();
    const text = 'Pay to account 123456789012, card 4111 1111 1111 1111, and phone १२३४५६७८९०.';
    const built = buildOutgoing('model', revisionOf(text) as never, map);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.body.json).not.toContain('123456789012');
    expect(built.body.json).not.toContain('4111');
    expect(built.body.json).not.toContain('१२३४५६७८९०');
    const parsed = JSON.parse(built.body.json) as Record<string, unknown>;
    expect(unmaskDeep(parsed, map)).toEqual(revisionOf(text));
  });

  it('leaves amounts with commas, Rs. or the rupee sign, dates, years, citations, case numbers and section or khasra numbers as main left them', () => {
    const kept = [
      'He paid Rs. 1,23,45,789 in cash.',
      'He paid ₹ 123456789 in cash.',
      'Dated 01-04-2025 and the year 2026 were noted.',
      'SCC 123456789 and AIR 123456789 were cited.',
      'Cri LJ 123456789 was cited.',
      'W.P. 123456789 and Case No. 123456789/2024 were listed.',
      'Section 123456789 and Article 123456789 apply.',
      'Khasra 123456789 is recorded.',
      'The deposit of Rs. 25,000 was paid on 01-04-2025.',
    ];
    for (const text of kept) {
      const map = mapOf();
      const mainOnly = maskDeep(revisionOf(text), mapOf()) as { instruction: string; current: { paragraphs: { text: string }[] } };
      expect(findUnmasked(JSON.stringify(mainOnly), map)).toEqual([]);
      const built = buildOutgoing('model', revisionOf(text) as never, map);
      expect(built.ok).toBe(true);
      if (!built.ok) continue;
      const parsed = JSON.parse(built.body.json) as { instruction: string; current: { paragraphs: { text: string }[] } };
      expect(parsed.instruction).toBe(mainOnly.instruction);
      expect(parsed.current.paragraphs[0]?.text).toBe(mainOnly.current.paragraphs[0]?.text);
    }
  });

  it('hides a 16-digit card number whole when the contact pass hid only part of it', () => {
    const request = revisionOf('Card 4111 1111 1111 1111 was used.');
    const map = withOutgoingHidden(cardMapOf(), null, emptyMatter(), null, request);
    const built = buildOutgoing('model', request as never, map);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.body.json).not.toContain('1111');
    expect((built.body.json.match(/\[\[PARTY_\d+\]\]/g) ?? []).length).toBeGreaterThan(0);
    const parsed = JSON.parse(built.body.json) as Record<string, unknown>;
    expect(unmaskDeep(parsed, map)).toEqual(request);
  });

  it('never refuses a search query that main sends, and hides the number in it', () => {
    const map = mapOf();
    const query = 'find account 123456789 in the file';
    const mainOnly = maskDeep({ query, page: 0 }, mapOf());
    expect(findUnmasked(JSON.stringify(mainOnly), map)).toEqual([]);
    const built = buildOutgoing('search', { query, page: 0 }, map);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.body.json).not.toContain('123456789');
    const parsed = JSON.parse(built.body.json) as { query: string };
    expect(unmaskDeep(parsed, map)).toEqual({ query, page: 0 });
  });

  it('sends where main sends on 300 generated texts with numbers and names', () => {
    const numbers = ['123456789012', '1234 5678 9012', '4111 1111 1111 1111', '123456789', '987654321012345', '१२३४५६७८९०'];
    const prefixes = ['Account', 'Card', 'Phone', 'Ref', 'Section', 'Rs.', 'SCC', 'Dated 01-04-2025 then', 'Paid'];
    const shapes = [
      'The tenant is Imran\nKhan and he paid rent.',
      'Service Tax Nagar Gautam signed the deed.',
      'Imran Khan, Advocate. Will King signed the deed.',
      'He said will sign the deed.',
    ];
    for (let index = 0; index < 300; index += 1) {
      const number = numbers[index % numbers.length] as string;
      const prefix = prefixes[(index * 7) % prefixes.length] as string;
      const shape = shapes[index % shapes.length] as string;
      const text = `${shape} ${prefix} ${number} was noted.`;
      const mainMap = mapOf();
      const before = maskDeep(revisionOf(text), mainMap);
      if (findUnmasked(JSON.stringify(before), mainMap).length > 0) continue;
      const map = mapOf();
      const built = buildOutgoing('model', revisionOf(text) as never, map);
      expect(built.ok, `text ${index}`).toBe(true);
      if (!built.ok) continue;
      expect(unmaskDeep(JSON.parse(built.body.json) as unknown, map)).toEqual(revisionOf(text));
    }
  });
});
