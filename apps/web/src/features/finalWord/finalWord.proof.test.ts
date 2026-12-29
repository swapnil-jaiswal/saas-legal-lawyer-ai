// The proof table of the smaller check through real .docx files made here: 40 ordinary edits give no finding,
// 60 changes in the promised kinds are all found. Every name, date, amount and citation is invented.
import { describe, expect, it } from 'vitest'
import { checkFinalWord } from '@arzi/core/finalWord';
import { readEditedFile } from './finalWordReaders';
import { writeZipStore } from '../../export/zip';

const enc = (text: string): Uint8Array => new TextEncoder().encode(text);
const WML = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const esc = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const p = (text: string): string => `<w:p><w:r><w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`;
const readLines = async (lines: string[]): Promise<string> => {
  const xml = `<w:document xmlns:w="${WML}"><w:body>${lines.map(p).join('')}</w:body></w:document>`;
  const zip = writeZipStore([{ name: 'word/document.xml', data: enc(xml) }]);
  const read = await readEditedFile(new File([Uint8Array.from(zip)], 'proof-invented.docx'));
  if (!('text' in read)) throw new Error('refused');
  return read.text;
};
const text = (...lines: string[]): string => lines.join('\n');

const BASE = [
  'IN THE COURT OF THE DISTRICT JUDGE, MEERPUR',
  '1. The petitioner lives at Meerpur.',
  '2. The shop was sealed on 12.03.2030.',
  '3. The fee of Rs. 5,00,000/- was paid.',
  '4. The rule is reported in 2031 SCC OnLine All 9055.',
  '5. The notice was served on 15.04.2030.',
  '6. The sum of Rs. 25,000 was deposited.',
  '7. The hearing was on 2 to 5 March 2030.',
  '8. The deposit of रु. २५,००० was made.',
  '9. The costs were रु. ३,५०,००० and the fee रु. १,२५,०००.',
  '10. The expenses were रु. १,५०,००० and रु. २,५००.',
  '11. The petitioner paid Rs. 500 and 700 in cash.',
  '12. The costs were Rs. 10,000 to 15,000.',
  '13. The rent was 12 and 15 March 2030 for two months.',
  '14. The deed of साढ़े तीन लाख रुपये was kept.',
  '15. The receipt of सवा लाख रुपये and डेढ़ लाख रुपये was shown.',
  '16. The voucher of ढाई हजार रुपये was filed.',
  '17. The order was passed on बारह मार्च २०३०.',
];

type Edit = (lines: string[]) => string[];
const rep = (from: string, to: string): Edit => (lines) => lines.map((line) => line.replace(from, to));
const renumber: Edit = (lines) => {
  let n = 7;
  return lines.map((line) => (/^\d+\.\s/.test(line) ? line.replace(/^\d+\./, `${n++}.`) : line));
};
const bracketLabels: Edit = (lines) => lines.map((line) => line.replace(/^(\d+)\.\s/, '$1) '));

const ORDINARY: [string, Edit][] = [
  ['renumbered', renumber],
  ['labels as brackets', bracketLabels],
  ['title retyped', rep('IN THE COURT OF THE DISTRICT JUDGE, MEERPUR', 'In the Court of the District Judge, Meerpur')],
  ['a typo fixed', rep('lives at Meerpur', 'resides at Meerpur')],
  ['a word changed', rep('was sealed', 'was locked')],
  ['another word changed', rep('was served', 'was given')],
  ['a word added', rep('The petitioner lives', 'The petitioner now lives')],
  ['a tense changed', rep('was paid', 'has been paid')],
  ['paragraphs joined', (lines) => [lines[0]!, `${lines[1]} ${lines[2]}`, ...lines.slice(3)]],
  ['a paragraph split', (lines) => [lines[0]!, lines[1]!, 'The shop was sealed on 12.03.2030.', ...lines.slice(3)]],
  ['a signing line added', (lines) => [...lines, 'Place: Meerpur']],
  ['a signature blank added', (lines) => [...lines, 'Signature of the deponent: ______']],
  ['a stamp added', (lines) => [...lines, 'OFFICE OF THE MUNICIPAL BOARD — RECEIVED']],
  ['two paragraphs moved', (lines) => [...lines.slice(0, 11), lines[12]!, lines[11]!, ...lines.slice(13)]],
  ['a paragraph added', (lines) => [...lines, '18. The petitioner wrote again.']],
  ['a paragraph removed', (lines) => [lines[0]!, ...lines.slice(2)]],
  ['date written as words', rep('12.03.2030', '12 March 2030')],
  ['date with slashes', rep('12.03.2030', '12/03/2030')],
  ['date with hyphens', rep('12.03.2030', '12-03-2030')],
  ['date with a non-breaking hyphen', rep('12.03.2030', '12\u201103\u20112030')],
  ['a non-breaking space', rep('on 12.03.2030', 'on\u00A012.03.2030')],
  ['another date written as words', rep('15.04.2030', '15 April 2030')],
  ['amount as lakh', rep('Rs. 5,00,000/-', 'Rs 5 lakh')],
  ['amount with a rupee sign', rep('Rs. 5,00,000/-', '₹5,00,000')],
  ['amount in rupees', rep('Rs. 5,00,000/-', '5,00,000 rupees')],
  ['amount in Hindi digits', rep('Rs. 5,00,000/-', 'रु. ५,००,०००')],
  ['amount without /-', rep('Rs. 5,00,000/-', 'Rs. 5,00,000')],
  ['sum in Hindi words', rep('Rs. 25,000', 'पच्चीस हजार रुपये')],
  ['sum in Hindi digits', rep('Rs. 25,000', 'रु. २५,०००')],
  ['a day range as two dates', rep('2 to 5 March 2030', '2 March 2030 and 5 March 2030')],
  ['two days with the month once', rep('12 and 15 March 2030', '12 March 2030 and 15 March 2030')],
  ['पूरे शब्दों की राशि अंकों में', rep('साढ़े तीन लाख रुपये', 'रु. ३,५०,०००')],
  ['सवा अंकों में', rep('सवा लाख रुपये', 'रु. १,२५,०००')],
  ['डेढ़ अंकों में', rep('डेढ़ लाख रुपये', 'रु. १,५०,०००')],
  ['ढाई अंकों में', rep('ढाई हजार रुपये', 'रु. २,५००')],
  ['Hindi day word as digits', rep('बारह मार्च २०३०', '१२ मार्च २०३०')],
  ['Hindi mark रू', rep('रु. २५,०००', 'रू. २५,०००')],
  ['Hindi mark रू on a large sum', rep('रु. ३,५०,०००', 'रू. ३,५०,०००')],
  ['a word added to a sum list', rep('in cash', 'by cash')],
  ['a closing line added', (lines) => [...lines, 'End of the paper.']],
];

const CHANGES: [string, Edit, 'citation' | 'date' | 'amount' | 'namecode'][] = [
  ...Array.from({ length: 15 }, (_, at): [string, Edit, 'citation'] =>
    [`citation ${at + 1}`, rep('9055', String(9056 + at)), 'citation']),
  ...['13.03.2030', '14.03.2030', '15.03.2030', '16.03.2030', '17.03.2030', '18.03.2030', '19.03.2030',
    '12.03.2031', '12.03.2032', '12.03.2033', '12.03.2034', '12.03.2035',
    '12.04.2030', '12.05.2030', '12.06.2030'].map((day, at): [string, Edit, 'date'] =>
    [`date ${at + 1}`, rep('12.03.2030', day), 'date']),
  ...[['Rs. 6,00,000/-', 'amount 1'], ['Rs. 7,00,000/-', 'amount 2'], ['₹2,00,000', 'amount 3'],
    ['5,50,000 rupees', 'amount 4'], ['रु. ९,००,०००', 'amount 5']].map(([to, name]): [string, Edit, 'amount'] =>
    [name!, rep('Rs. 5,00,000/-', to!), 'amount']),
  ...[['Rs. 26,000', 'sum 1'], ['रु. २६,०००', 'sum 2'], ['छब्बीस हजार रुपये', 'sum 3'], ['₹26,000', 'sum 4'],
    ['30,000 rupees', 'sum 5']].map(([to, name]): [string, Edit, 'amount'] =>
    [name!, rep('Rs. 25,000', to!), 'amount']),
  ...[['साढ़े चार लाख रुपये', 'साढ़े', 'साढ़े तीन लाख रुपये'], ['तीन लाख रुपये', 'सवा', 'सवा लाख रुपये'],
    ['रु. १,५५,०००', 'डेढ़', 'डेढ़ लाख रुपये'], ['तीन हजार रुपये', 'ढाई', 'ढाई हजार रुपये'],
    ['रु. २६,०००', 'Hindi digits', 'रु. २५,०००']].map(([to, name, from]): [string, Edit, 'amount'] =>
    [`hindi ${name}`, rep(from!, to!), 'amount']),
  ...[['Rs. 500 and 800', 'list 1', 'Rs. 500 and 700'], ['Rs. 10,000 to 16,000', 'list 2', 'Rs. 10,000 to 15,000'],
    ['Rs. 500 and 900', 'list 3', 'Rs. 500 and 700'], ['Rs. 10,000 to 17,000', 'list 4', 'Rs. 10,000 to 15,000'],
    ['Rs. 600 and 700', 'list 5', 'Rs. 500 and 700']].map(([to, name, from]): [string, Edit, 'amount'] =>
    [`list ${name}`, rep(from!, to!), 'amount']),
  ...[['[PARTY]', 'bracket bare'], ['[[PARTY_X]]', 'letter'], ['[PARTY 1A]', 'letter after number'],
    ['[PARTY 1', 'one bracket'], ['[[PARTY_3]]', 'plain'], ['[[party_2]]', 'small letters'],
    ['[[ PARTY _ 4 ]]', 'spaces'], ['[[PARTY_5]', 'missing bracket'], ['［［PARTY_6］］', 'full-width'], ['PARTY_7', 'no bracket']]
    .map(([code, name]): [string, Edit, 'namecode'] => [`code ${name}`, (lines) => [...lines, `18. The record mentions ${code}.`], 'namecode']),
];

const PROMISED = ['citation', 'date', 'amount', 'namecode'];

describe('the proof table through real .docx files', () => {
  it('has forty ordinary edits and sixty changes', () => {
    expect(ORDINARY).toHaveLength(40);
    expect(CHANGES).toHaveLength(60);
  });
  it('gives no finding for any of the forty ordinary edits', async () => {
    const draft = await readLines(BASE);
    for (const [name, edit] of ORDINARY) {
      const edited = await readLines(edit([...BASE]));
      const findings = checkFinalWord(draft, edited).findings;
      expect(findings, name).toEqual([]);
    }
  });
  it('finds every one of the sixty changes in the promised kinds', async () => {
    const draft = await readLines(BASE);
    for (const [name, edit, kind] of CHANGES) {
      const edited = await readLines(edit([...BASE]));
      const findings = checkFinalWord(draft, edited).findings;
      expect(findings.length, name).toBeGreaterThan(0);
      expect(findings.every((one) => PROMISED.includes(one.kind)), name).toBe(true);
      expect(findings.some((one) => one.kind === kind), name).toBe(true);
    }
  });
});
