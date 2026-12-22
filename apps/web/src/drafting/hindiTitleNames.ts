// A name written in Devanagari after a Hindi title ("श्रीमती रोज़ किंग बनाम राज्य"). The Latin reader sees capitals and
// the Hindi run reader (suggestHindiNames) refuses a run that holds an ordinary word, so a name whose word is also an
// ordinary Hindi word (रोज़, "daily") was sent in clear. A title is strong evidence: the words right after it are a
// name, whatever they also mean, up to a word that ends a name (बनाम, a relation word, a postposition, a verb of the
// sentence) or punctuation. Pure and local; it only adds names to hide, privacy first.
import { compareForm } from '@arzi/core/masking';
import { PUBLIC_PLACES } from '@arzi/core/publicBodies';
import { isOrdinaryHindiWord, isOrdinaryWordAndName } from '@arzi/core/hindiOrdinaryWords';

/** Hindi titles before a person's name. A title alone names nobody. */
const HINDI_TITLES: ReadonlySet<string> = new Set(`श्री श्रीमती श्रीमान सुश्री कुमारी कु डॉ डॉक्टर स्व स्वर्गीय स्वर्गीया
  श्रीमति मो मोहम्मद न्यायमूर्ति`.trim().split(/\s+/u).map(compareForm));

/** Words that end a name after a title: the party word, relations, postpositions, joiners and common verbs. */
const NAME_ENDS: ReadonlySet<string> = new Set(`बनाम वर्सेस विरुद्ध versus vs v पुत्र पुत्री पत्नी पति विधवा पिता माता पुत्रवधू
  निवासी उम्र आयु वर्ष साल द्वारा तथा और एवं व या ने को का की के से में पर तक हेतु लिए है हैं था थी थे हो गया गई गए
  किया किए की करता करती करते कहा दिया दी लिया हस्ताक्षर उपस्थित याचिकाकर्ता प्रतिवादी वादी प्रार्थी अपीलार्थी
  आवेदक उत्तरदाता साक्षी अधिवक्ता वकील जी
  न्यायालय अदालत उच्च सर्वोच्च जिला पारिवारिक सत्र दीवानी फौजदारी राजस्व उपभोक्ता न्यायाधिकरण आयोग प्राधिकरण मंडल बोर्ड
  परिषद विभाग कार्यालय निगम समिति
  सचिव मंत्री सरकार पुलिस राज्य नगर अध्यक्ष निदेशक प्रबंधक शिक्षक बिना
  न्यायाधीश न्यायमूर्ति मजिस्ट्रेट जज रजिस्ट्रार महोदय महोदया अधिकारी कलेक्टर तहसीलदार थानाध्यक्ष निरीक्षक`.trim().split(/\s+/u).map(compareForm));

// Hindi place names whose English spelling is on the shared place list, and the Hindi forum words before which a
// place word ends a name and stays readable with the forum ("श्री रोज़ क़िल्वर आगरा जिला न्यायालय").
const HINDI_PLACE_PAIRS: readonly (readonly [string, string])[] = [
  ['आगरा', 'agra'], ['पटना', 'patna'], ['दिल्ली', 'delhi'], ['मुंबई', 'mumbai'], ['कोलकाता', 'kolkata'],
  ['कलकत्ता', 'calcutta'], ['चेन्नई', 'chennai'], ['मद्रास', 'madras'], ['लखनऊ', 'lucknow'], ['कानपुर', 'kanpur'],
  ['प्रयागराज', 'prayagraj'], ['इलाहाबाद', 'allahabad'], ['जयपुर', 'jaipur'], ['नागपुर', 'nagpur'], ['इंदौर', 'indore'],
  ['भोपाल', 'bhopal'], ['पुणे', 'pune'], ['सूरत', 'surat'], ['वाराणसी', 'varanasi'], ['राँची', 'ranchi'],
  ['रांची', 'ranchi'], ['पंजाब', 'punjab'], ['हरियाणा', 'haryana'], ['गुजरात', 'gujarat'], ['राजस्थान', 'rajasthan'],
  ['बिहार', 'bihar'], ['बंगाल', 'bengal'], ['महाराष्ट्र', 'maharashtra'], ['केरल', 'kerala'], ['कर्नाटक', 'karnataka'],
];
export const HINDI_PLACES: ReadonlySet<string> = new Set(HINDI_PLACE_PAIRS
  .filter(([, latin]) => PUBLIC_PLACES.has(latin)).map(([hindi]) => compareForm(hindi)));
export const HINDI_FORUM_WORDS: ReadonlySet<string> = new Set(['न्यायालय', 'अदालत', 'उच्च', 'जिला', 'पारिवारिक']
  .map(compareForm));

const WORD = /[\p{Script=Devanagari}\p{M}]+|[A-Za-z]+\.?|[^\s]/gu;
const DEVANAGARI_WORD = /^[\p{Script=Devanagari}\p{M}]+$/u;
const LONGEST_NAME = 4;

/** Every run of Devanagari words that stands right after a Hindi title, as the text writes it. */
export const hindiTitleNames = (text: string): string[] => {
  const source = typeof text === 'string' ? text : '';
  const names: string[] = [];
  const seen = new Set<string>();
  const tokens = [...source.matchAll(WORD)].map((match) => ({ word: match[0], at: match.index ?? 0 }));
  for (let index = 0; index < tokens.length; index += 1) {
    const title = tokens[index]?.word ?? '';
    if (!HINDI_TITLES.has(compareForm(title.replace(/\.$/u, '')))) continue;
    let next = index + 1;
    // "डॉ." and "स्व." carry a full stop of their own.
    if (tokens[next]?.word === '.') next += 1;
    // An office word right after the title (श्रीमान न्यायाधीश) is the office, not a name: nothing is read.
    const run: { word: string; at: number }[] = [];
    while (next < tokens.length && run.length < LONGEST_NAME) {
      const token = tokens[next] as { word: string; at: number };
      if (!DEVANAGARI_WORD.test(token.word) || NAME_ENDS.has(compareForm(token.word))) break;
      // A place word directly before a Hindi forum word ends the name and stays readable with the forum:
      // "श्री रोज़ क़िल्वर आगरा जिला न्यायालय" hides रोज़ क़िल्वर and keeps आगरा जिला न्यायालय.
      if (HINDI_PLACES.has(compareForm(token.word))
        && HINDI_FORUM_WORDS.has(compareForm(tokens[next + 1]?.word ?? ''))) break;
      // The first word after the title is a name whatever else it means (रोज़). A later ordinary Hindi word that is
      // not also a name ends the name, so a forum or a word of the sentence after it is never swallowed.
      if (run.length > 0 && isOrdinaryHindiWord(token.word) && !isOrdinaryWordAndName(token.word)) break;
      // Only spaces between the words of one name.
      if (run.length > 0) {
        const last = run[run.length - 1] as { word: string; at: number };
        if (!/^[ \t\u00A0]+$/u.test(source.slice(last.at + last.word.length, token.at))) break;
      }
      run.push(token);
      next += 1;
    }
    if (run.length === 0) continue;
    const first = run[0] as { word: string; at: number };
    const last = run[run.length - 1] as { word: string; at: number };
    const name = source.slice(first.at, last.at + last.word.length);
    const key = compareForm(name);
    if (key === '' || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
    // Each word alone too, so a later bare mention ("रोज़ ने हस्ताक्षर किए") is hidden as well.
    if (run.length > 1) {
      for (const part of run) {
        const partKey = compareForm(part.word);
        if (partKey !== '' && !seen.has(partKey)) {
          seen.add(partKey);
          names.push(part.word);
        }
      }
    }
  }
  return names;
};
