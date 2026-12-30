import { citationKey, findCitations } from './citations'
import { plainForReading, statedDates, statedSums } from './grounding'
import type { CheckFinalWord, FinalWordFinding, FinalWordValueKind } from './finalWordTypes'
import { PAGE_MARK_CLOSE, PAGE_MARK_OPEN, stripPageMarks } from './pageFieldText'

// Typed paragraph number at a line start: "12." or "12)" or "१२.", but not the "12." of "12.03.2030", and not a line
// that holds only a figure with a full stop ("65000."), which is a value.
const TYPED = /^\s*([0-9\u0966-\u096F]+)[.)](?![0-9\u0966-\u096F]|\s*[0-9\u0966-\u096F]{1,2}\s*[./-]\s*[0-9\u0966-\u096F]{4})(?=[^\n]*\S)/u
// A paragraph label the exporter wrote without a stop or bracket, as "2 " before its text. It is read as a number
// only when the document's own lines show such a run: the numbering form comes from the text, never from a guess.
const BARE_LABEL = /^(\s*)([0-9\u0966-\u096F]+)([.)])?(\s+)(?=\S)/u
const bareNumbering = (lines: readonly string[]): boolean => {
  let run: { n: number; bare: boolean }[] = []
  const flush = (): boolean => run.length >= 2 && run[0]!.n === 1 && run.some((one) => one.bare)
  for (const line of lines) {
    const hit = BARE_LABEL.exec(line)
    if (!hit) { if (flush()) return true; run = []; continue }
    const one = { n: Number(asAscii(hit[2] ?? '')), bare: hit[3] === undefined }
    if (run.length > 0 && one.n === run[run.length - 1]!.n + 1) run.push(one)
    else { if (flush()) return true; run = [one] }
  }
  return flush()
}
// A day before a month name ("2 May 2099") is no paragraph label.
const DAY_MONTH = /^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|जनवरी|फरवरी|फ़रवरी|मार्च|अप्रैल|अप्रेल|मई|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|अक्तूबर|नवंबर|नवम्बर|दिसंबर|दिसम्बर)(?![\p{L}\p{M}])/iu
// A line that begins with a stated date, a sum or a citation is always compared, whatever the numbering of the paper.
const beginsWithValue = (tail: string): boolean => {
  const hit = tail.replace(/^\s+/, '')
  if (hit === '') return false
  if (findCitations(hit).some((cite) => cite.start === 0)) return true
  const folded = foldForReading(hit).folded
  const first = statedDates(hit)[0]
  if (first) {
    const found = locate(folded, first.written, 0)
    if (found && found.index === 0) return true
  }
  const sum = statedSums(hit)[0]
  if (sum) {
    const found = locate(folded, sum.written, 0)
    if (found && found.index === 0) return true
  }
  return false
}
// A bare figure is a paragraph label only when it is the next number of the running count, the run starting at one.
// A figure at the start of a line that is a date, an amount or a citation keeps its place and is compared.
const withNumberedLabels = (lines: string[], bare = bareNumbering(lines)): string[] => {
  if (!bare) return lines
  let next = 1
  return lines.map((line) => {
    const hit = BARE_LABEL.exec(line)
    if (!hit) return line
    const digits = hit[2] ?? ''
    const n = Number(asAscii(digits))
    if (hit[3] !== undefined) { next = n + 1; return line }
    const tail = line.slice((hit.index ?? 0) + hit[0].length)
    if (n === next && !DAY_MONTH.test(tail) && !beginsWithValue(tail)) {
      next = n + 1
      return `${hit[1] ?? ''}${digits}. ${tail}`
    }
    return line
  })
}
// Typed number of a sub-paragraph at a line start: "(2)", or "3.2" before a capital or a Hindi letter, which "2.5 acres" is not.
const SUB_TYPED = /^\s*(?:\([0-9\u0966-\u096F]+\)|[0-9\u0966-\u096F]+(?:\.[0-9\u0966-\u096F]+)+\.?(?=\s+["'“‘(]?[\p{Lu}\u0900-\u0963]))/u
// Blanks, as one pattern so that no place is found twice. A short rule of dashes (six to nine) is a place left to
// fill; a longer rule is a separator of signs.
const BLANK = /_{2,}|\.{3,}|(?:\.\s+){3,}\.|…+|\[[ \u00A0]*(?:(?:insert[ \u00A0]+)?(?:date|name|amount|place)|\*|[●•])?[ \u00A0]*\]|\([ \u00A0]{2,}\)|<[ \u00A0]*date[ \u00A0]*>|(?<![\p{L}\p{N}-])-{4,}(?![\p{L}\p{N}-])|(?<![\p{L}\p{N}])x{3,}(?![\p{L}\p{N}])|\*{3,}|\{\{[^{}\n]*\}\}|\{\{/giu
const SIGNS_ONLY = /^[\s_.\-*=~…•●]+$/u
const SHORT_DASH = /^-{4,9}$/u
// Words of a signing line: only their blanks are not reported. Any other labelled blank ("Sum claimed: ____") is.
const SIGNING_WORDS = new Set(['place', 'date', 'signature', 'signed', 'by', 'deponent', 'petitioner', 'respondent',
  'applicant', 'advocate', 'counsel', 'for', 'the', 'no', 'number', 'through', 'dated', 'verified', 'at', 'on', 'this',
  'day', 'of', 'and', 's/o',
  'हस्ताक्षर', 'स्थान', 'दिनांक', 'याचिकाकर्ता', 'के', 'अधिवक्ता', 'अभिसाक्षी', 'सत्यापित',
  'प्रतिवादी', 'आवेदक', 'प्रार्थी', 'शपथकर्ता', 'संख्या'])
// A number or a parent's name that is still missing ("Petitioner No. ____", "S/o ____"), and a sentence that begins with
// "the", are no signing label: their blank is reported.
const MISSING_DETAIL = /(?:^|\s)(?:no|number|s\/o|संख्या)[.:]*$/iu
const isSigningChunk = (text: string): boolean => {
  const tokens = text.toLowerCase().split(/\s+/).filter((token) => token !== '')
  if (tokens.length === 0 || tokens[0] === 'the' || MISSING_DETAIL.test(text)) return false
  return tokens.every((token) => {
    const bare = token.replace(/[.:,]+$/u, '')
    if (/^[0-9\u0966-\u096F]+$/u.test(bare) || SIGNING_WORDS.has(bare)) return true
    const parts = bare.split('/').filter((part) => part !== '')
    return parts.length > 1 && parts.every((part) => SIGNING_WORDS.has(part))
  })
}
// The label of a side as the court format prints it, behind an ellipsis on a line of its own ("…Petitioner(s)"): the
// ellipsis leads to the label and is no place to fill.
const SIDE_LEADER = /^(?:…+|\.{3,})\s*(?:petitioner|respondent|proforma respondent|appellant|plaintiff|defendant|complainant|accused|informant|applicant|opposite part(?:y|ies)|persons? to be added|revisionist|non-applicant|decree holder|judgment debtor|याचिकाकर्ता|प्रार्थी|वादी|परिवादी|अभियुक्त|प्रतिवादी|प्रपत्र प्रतिवादी|अपीलार्थी|आवेदक|प्रत्यर्थी|विपक्षी|जोड़े जाने वाले व्यक्ति|जोड़ा जाने वाला व्यक्ति)(?:s|गण)?\s*(?:\((?:s|es|ies|गण)\))?(?:\s+(?:nos?\.?|संख्या)\s*[0-9\u0966-\u096F]+)?\s*\.?$/iu
// Only a well formed roman number up to cc is a page; a word of roman letters ("civil") is none.
const ROMAN_PAGE = '(?=[ivxlc])(?:cc|c?(?:xc|xl|l?x{0,3})(?:ix|iv|v?i{0,3}))'
const DOT_LEADER_TAIL = new RegExp(`^\\s*(?:[0-9\\u0966-\\u096F]+[A-Z]?(?:\\s*(?:-|–|to|से)\\s*[0-9\\u0966-\\u096F]+[A-Z]?)?|${ROMAN_PAGE}(?:\\s*(?:-|–|to|से)\\s*${ROMAN_PAGE})?)\\s*\\.?\\s*$`, 'iu')
// A paragraph reference with its number, list or range. Longer words come first so "paragraphs" is not cut.
const REFERENCE_STEM = '(?:paragraphs?|paras?|पैराग्राफ|पैरा|प्रस्तर)'
const REFERENCE_SPLIT = '(?<=\\s)(?:and|और|एवं|तथा|व)(?=\\s)'
const REFERENCE_RANGE = '(?<=\\s)(?:to|से)(?=\\s)'
const REFERENCE = new RegExp(`(?<![\\p{L}\\p{M}])${REFERENCE_STEM}(?![\\p{L}\\p{M}])\\.?\\s*(?:(?:nos?\\.?|numbers?|संख्या|सं\\.?|क्रमांक)\\s*)?[0-9\\u0966-\\u096F]+(?:\\s*(?:,|&|${REFERENCE_SPLIT})\\s*[0-9\\u0966-\\u096F]+|\\s*(?:-|–|${REFERENCE_RANGE})\\s*(?:${REFERENCE_STEM}\\.?\\s*)?[0-9\\u0966-\\u096F]+)*`, 'giu')
// The inside numbers of a range: "15 to 20" or "15 to para 20".
const RANGE_STEP = /(\d+)\s*(?:-|–|to|से)\s*(?:(?:paragraphs?|paras?|पैराग्राफ|पैरा|प्रस्तर)\.?\s*)?(?=(\d+))/g
const NUMBER = /[0-9\u0966-\u096F]+/g
// A time of day: "10.30 a.m." and "10:30 a.m." are the same time.
const TIME = /(?<![\p{L}\p{N}])(\d{1,2})[.:](\d{2})\s*((?:a|p)\.?\s?m\.?)(?![\p{L}\p{N}])/giu
// A figure: digits with commas or full stops inside it ("2,00,000", "12.5"), and a letter written right behind ("376A").
// A full stop at the end of a figure is not read.
const FIGURE = /[0-9\u0966-\u096F]+(?:[.,][0-9\u0966-\u096F]+)*[\p{L}\p{M}]*/gu
// A reference to another paper: "of the impugned order", "of the charge sheet". "Of this petition" is this paper.
const PAPER_AFTER = '(?:judgment|judgement|order|counter(?:\\s+affidavit)?|affidavit|reply|rejoinder|petition|rejoinder|notice|FIR|complaint|report|plaint|written\\s+statement|charge[\\s-]?sheet|award|deposition|evidence|record|deed|agreement|contract|memorandum|application|statement|notification|case\\s+diary|sanction|inquest|post[\\s-]?mortem|annexure)'
// Papers that are another paper, and papers of the draft's own kind: a plain "the application" is this paper itself.
const OTHER_PAPER_BEFORE = 'judgment|judgement|order|counter(?:\\s+affidavit)?|notice|FIR|complaint|written\\s+statement|charge[\\s-]?sheet|award|deposition|deed|agreement|contract|notification|case\\s+diary|sanction'
const OWN_PAPER_BEFORE = 'application|petition|affidavit|reply|rejoinder|plaint|memorandum|counter(?:\\s+affidavit)?'
const AFTER_OF = new RegExp(`^\\s+of\\s+(?!(?:this|(?:the\\s+)?(?:present|instant))\\b)((?:\\S+\\s+){0,3}?)(${PAPER_AFTER})\\b`, 'i')
// The same meaning in Hindi before the reference, as in "आदेश के पैरा 4".
const BEFORE_JUDGMENT = /((?:आदेश|निर्णय|फैसले|फैसला|याचिका|जवाब|शपथपत्र|नोटिस|शिकायत|रिपोर्ट|प्राथमिकी|पंचाट|प्रत्युत्तर|वाद\s?पत्र|लिखित\s+कथन|आरोप[\s-]?पत्र|प्रतिप्रश्न|कथन|साक्ष्य|गवाही|अनुबंध|दस्तावेज़|दस्तावेज|इकरारनामा|वसीयत))\s+(?:के|की|का|में)\s+$/u
const OWN_PAPER = /(?:इस|इसी|वर्तमान|प्रस्तुत)\s+(?:\S+\s+){0,2}\S+\s+(?:के|की|का|में)\s+$/u
const OWN_PAPER_EN = /\b(?:this|the\s+(?:present|instant|aforesaid|above))\s+(?:\S+\s+){0,2}(?:petition|plaint|application|affidavit|appeal|memorandum|counter|reply|rejoinder|draft|paper|document|file)\b/i
const BEFORE_PAPER_EN = new RegExp(`(\\b(?:in|at|from|under|of|per|to|by)\\s+)((?:\\S+\\s+){0,3}?)((?:${OTHER_PAPER_BEFORE})|(?:${OWN_PAPER_BEFORE}))\\b(?:\\s+dated\\b[^,;]{0,40})?\\s*(?:above\\s+)?,?\\s*(?:\\b(?:at|in|on|from|under|para|paragraph)\\b)?\\s*$`, 'i')
const BARE_PAPER_EN = new RegExp(`^\\s*(?:[0-9\\u0966-\\u096F]+[.)]\\s*)?((?:\\S+\\s+){0,2}?)((?:${OTHER_PAPER_BEFORE})|(?:${OWN_PAPER_BEFORE}))\\b(?:\\s+dated\\b[^,;]{0,40})?\\s*(?:above\\s+)?,?\\s*(?:\\b(?:at|in|on|from|under|para|paragraph)\\b)?\\s*$`, 'i')
const OWN_KIND_BEFORE = new RegExp(`^(?:${OWN_PAPER_BEFORE})$`, 'i')
// A bare order or notice at the start of a short sentence is this paper's own unless a word marks it as another.
const BARE_OWNISH = new Set(['order', 'notice'])
// An annexure named with its own letter or number before the reference: "In Annexure P-2, para 44".
const ANNEXURE_BEFORE = /\bannexure\b\s*[-:]?\s*(?!at\b|in\b|on\b|from\b|under\b|para\b|paragraph\b|of\b|the\b|is\b|was\b)[A-Za-z0-9]+(?:[-–][A-Za-z0-9]+)*\s*,?\s*(?:(?:at|in|on|from|under|para|paragraph)\b)?\s*$/iu
// A ruling or order named as cited above, without a law report citation on the same line.
const ABOVE_PAPER_EN = /\b(?:judgment|judgement|order|ruling|decree|award|report|decision)\b[^.;]{0,30}\b(?:cited|referred\s+to|mentioned|quoted|discussed|relied\s+on)\b[^.;]{0,15}\b(?:above|aforesaid|aforementioned)\b/i
const ABOVE_PAPER_HI = /(?:(?:ऊपर|उपर्युक्त|पूर्वोक्त)\s+(?:उल्लिखित|वर्णित|उद्धृत|कथित|लिखित)?\s*(?:निर्णय|आदेश|फैसले|फैसला|रिपोर्ट|शिकायत|पंचाट|दस्तावेज़|दस्तावेज|शपथपत्र|याचिका|जवाब|नोटिस)|(?:निर्णय|आदेश|फैसले|फैसला|रिपोर्ट|शिकायत|पंचाट)[^।;]{0,25}(?:ऊपर|उपर्युक्त|पूर्वोक्त)\s*(?:उल्लिखित|वर्णित|उद्धृत|कथित))/u
// The kind of paper the draft itself is, from its unnumbered title or headings; null when the text does not say.
// A reply names the paper it answers in its cause title ("WRIT PETITION NO. 5 OF 2030") before its own title, so a short
// line that is a reply's title settles the kind first.
// The whole line must be the title: "Counter affidavit filed in the earlier petition" in an index is not one.
// A title may end in the party it is filed for ("REPLY ON BEHALF OF THE RESPONDENT"), but only a named party, so an
// index line naming the respondent and carrying on ("Counter affidavit of the respondent in the earlier petition") is no title.
const TITLE_TAIL = '(?:\\s+(?:(?:on\\s+behalf\\s+of|in\\s+reply\\s+to)\\s.+|(?:of|by|to)\\s+the\\s+(?:petitioner|respondent|applicant|appellant|plaintiff|defendant|complainant|accused|opposite\\s+party|non-applicant)(?:\\s+(?:nos?\\.?|संख्या)\\s*[0-9\\u0966-\\u096F]+)?))?\\s*[.:]?$'
const REPLY_TITLES: [RegExp, string][] = [
  [new RegExp(`^(?:(?:short|supplementary)\\s+)?counter[\\s-]+affidavit${TITLE_TAIL}`, 'i'), 'counter_affidavit'],
  [new RegExp(`^(?:supplementary\\s+)?rejoinder(?:\\s+affidavit)?${TITLE_TAIL}`, 'i'), 'rejoinder'],
  [new RegExp(`^replication${TITLE_TAIL}`, 'i'), 'replication'],
  [new RegExp(`^written\\s+statement${TITLE_TAIL}`, 'i'), 'written_statement'],
  [new RegExp(`^(?:reply(?:\\s+affidavit)?|affidavit\\s+in\\s+reply|para[\\s-]?wise\\s+(?:reply|comments))${TITLE_TAIL}`, 'i'), 'reply'],
  [/^प्रति\s?-?\s?शपथ\s?-?पत्र$/u, 'counter_affidavit'],
  [/^प्रत्युत्तर(?:\s+शपथ\s?-?पत्र)?$/u, 'rejoinder'],
  [/^(?:लिखित\s+कथन|जवाबदावा|जवाब\s?-?दावा)$/u, 'written_statement'],
]
// Parts only a petition, plaint or appeal has: with one of them a reply's title in the opening lines is an index entry.
const PETITION_PART = /^(?:index|grounds|synopsis|(?:synopsis\s+and\s+)?list\s+of\s+dates(?:\s+and\s+events)?|plaint|आधार|संक्षिप्त\s+विवरण|वाद\s?पत्र)\s*[.:]?$|\bpetition\s+under\s+(?:article|section)\b/iu
const REPLY_KINDS = new Set(['counter_affidavit', 'rejoinder', 'written_statement', 'reply', 'replication'])
const draftKindOf = (lines: ReadLine[]): string | null => {
  const heads = lines.slice(0, 40).map((line) => line.display.trim()).filter((text) => text.length <= 120 && !TYPED.test(text))
  const petition = lines.some((line) => PETITION_PART.test(line.display.trim()))
  for (const text of petition ? [] : heads) {
    for (const [title, kind] of REPLY_TITLES) if (title.test(text)) return kind
  }
  for (const line of lines) {
    const text = line.display.trim()
    if (text === '' || TYPED.test(text)) continue
    if (/\bcounter[\s-]+affidavit\b/i.test(text) || /\bpara[-\s]wise\s+reply\s+to\s+the\s+writ\s+petition\b/i.test(text)) return 'counter_affidavit'
    if (/\brejoinder\b/i.test(text)) return 'rejoinder'
    if (/\breplication\b/i.test(text)) return 'replication'
    if (/\bplaint\b/i.test(text)) return 'plaint'
    if (/\breply\b/i.test(text)) return 'reply'
    if (/^(?:writ\s+)?petition\b/i.test(text)) return 'petition'
    if (/^(?:facts|grounds|prayer|synopsis)$/i.test(text)) return 'petition'
    if (/\bapplication\b/i.test(text)) return 'application'
    if (/\baffidavit\b/i.test(text)) return 'affidavit'
  }
  return null
}
// Petition, reply, plaint, rejoinder, application and counter affidavit name this paper only when the draft itself is
// that kind; unknown keeps them own.
const kindKey = (paper: string): string => {
  const key = paperKey(paper)
  return key === 'counter' || key === 'counter affidavit' ? 'counter_affidavit' : key
}
const ownKindIsThis = (paper: string, draftKind: string | null): boolean =>
  draftKind === null || !/^(?:petition|reply|plaint|rejoinder|application|counter_affidavit)$/i.test(kindKey(paper))
  || draftKind === kindKey(paper)
// The draft is itself the paper named beside the reference.
const matchesDraftKind = (paper: string, draftKind: string | null): boolean =>
  draftKind !== null && kindKey(paper) === draftKind
// Words that show a paper named before the reference is not this paper: "the said application", "the respondent's reply",
// or an application or petition of another kind: "the interim application", "the execution petition".
const PAPER_NOT_THIS = /\b(?:said|impugned|that|his|her|their|its|such|another|other|aforesaid|aforementioned|interim|stay|amendment|execution|earlier|previous|prior|former|original|separate|fresh|interlocutory|main)\b|['’]s\b/iu
const DESCRIBED_BEFORE_PAPER = /(?:में|मे)\s+(?:वर्णित|उल्लिखित|दिया|दिए|दी|कहा|लिखा|दर्शाया|उद्धृत)/u
const paperKey = (text: string): string => text.toLowerCase().replace(/[\s-]+/g, ' ').trim()
// The key of another paper named after a paragraph reference, or null when this paper's own is named.
const afterOtherPaperKeyEn = (after: string, draftKind: string | null = null): string | null => {
  const hit = AFTER_OF.exec(after)
  if (!hit) return null
  const paper = paperKey(hit[2] ?? '')
  const ownKind = paper === 'application' || paper === 'petition' ? ownKindIsThis(paper, draftKind) : matchesDraftKind(paper, draftKind)
  if (ownKind && !PAPER_NOT_THIS.test(`${hit[1] ?? ''}${paper}`) && !/\bdated\b/iu.test(hit[0])) return null
  return paper
}
// A paper word attached right before the reference: "the complaint at para 99", "the order at para 12".
const ADJACENT_BEFORE = new RegExp(`(?:^|[\\s,(;:])((?:(?:\\S+)\\s+){0,3}?)((?:${OTHER_PAPER_BEFORE})|(?:${OWN_PAPER_BEFORE}))\\b\\s*(?:(?:at|in|on|from|under|of|para|paragraph)\\s*)?$`, 'iu')
// Words after the reference that show the order or notice itself speaks in that paragraph ("The order at para 12 records ...").
const SPEAKS_AFTER = /^(?:\s*[,;:-]?\s*(?:(?:that|the|as|which|who|and|also|further|furthermore|moreover|clearly|expressly|specifically|similarly|likewise|however|therefore|thus|then|indeed|even|still|already|plainly|merely|only|just|simply|directly|therein|there|here)\b)){0,5}\s*(?:records?|recorded|states?|stated|says?|said|reads?|holds?|held|observes?|observed|notes?|noted|mentions?|mentioned|provides?|provided|declares?|declared|concludes?|concluded|directs?|directed)\b/iu
// A pointing word standing right before the reference, as in "in the above para 99".
const POINTING_BEFORE = /\b(?:above|aforesaid|aforementioned|herein|hereunder|heretofore)\s+(?:the\s+)?$/iu
// Hindi paper words that are a draft's own kind.
const HI_PAPER_KINDS: Record<string, string> = {
  'याचिका': 'petition', 'जवाब': 'reply', 'शपथपत्र': 'affidavit',
  'प्रत्युत्तर': 'rejoinder', 'वादपत्र': 'plaint', 'वाद पत्र': 'plaint',
}
// The key of another paper named before a paragraph reference, or null when this paper's own is named.
const beforeOtherPaperKeyEn = (before: string, head: string, draftKind: string | null = null, after = ''): string | null => {
  if (ANNEXURE_BEFORE.test(before)) return 'annexure'
  if (POINTING_BEFORE.test(before)) return null
  const adjacent = ADJACENT_BEFORE.exec(before)
  if (adjacent) {
    const paper = paperKey(adjacent[2] ?? '')
    const markedOther = PAPER_NOT_THIS.test(`${adjacent[1] ?? ''}${paper}`) || /\bdated\b/iu.test(adjacent[0])
    if (matchesDraftKind(paper, draftKind) && !markedOther) return null
    if (/^(?:order|notice)$/i.test(paper) && !markedOther && !SPEAKS_AFTER.test(after.slice(0, 80))) return null
    return paper
  }
  const hit = BEFORE_PAPER_EN.exec(before)
  if (hit) {
    const paper = paperKey(hit[3] ?? '')
    const other = !ownKindIsThis(paper, draftKind) || !OWN_KIND_BEFORE.test(paper)
      || PAPER_NOT_THIS.test(`${hit[1] ?? ''}${hit[2] ?? ''}`) || /\bdated\b/iu.test(hit[0])
    return other ? paper : null
  }
  const bare = BARE_PAPER_EN.exec(head)
  if (!bare) return null
  const paper = paperKey(bare[2] ?? '')
  const other = (!OWN_KIND_BEFORE.test(paper) && !BARE_OWNISH.has(paper)) || !ownKindIsThis(paper, draftKind)
    || PAPER_NOT_THIS.test(`${bare[1] ?? ''}${paper}`) || /\bdated\b/iu.test(bare[0])
  return other ? paper : null
}
// The same after the reference in Hindi, as in "पैरा 9 आरोप पत्र में", unless it is this paper's own paper.
const AFTER_HI_PAPER = /(?:आरोप[\s-]?पत्र|लिखित\s+कथन|कथन|शपथपत्र|जवाब|याचिका|आदेश|निर्णय|फैसला|फैसले|रिपोर्ट|शिकायत|प्राथमिकी|पंचाट|प्रत्युत्तर|वाद\s?पत्र|नोटिस|गवाही|साक्ष्य|दस्तावेज़|दस्तावेज|अनुबंध|प्रतिप्रश्न)\s*(?:का|की|के|में|पर|से)/gu
// The cue right before the paper word that names it as this paper itself, as in "इस शपथपत्र में".
const AFTER_HI_OWN = /(?:इस|इसी|वर्तमान|प्रस्तुत)\s+(?:\S+\s+){0,2}$/u
// The key of another paper named after a Hindi paragraph reference, or null.
const afterOtherPaperKeyHi = (after: string): string | null => {
  const tail = after.slice(0, 64)
  const stop = tail.search(/[।;]/u)
  const window = stop === -1 ? tail : tail.slice(0, stop)
  for (const hit of window.matchAll(AFTER_HI_PAPER)) {
    const at = hit.index ?? 0
    if (at > 25) break
    const between = window.slice(0, at)
    if (DESCRIBED_BEFORE_PAPER.test(between)) continue
    if (!AFTER_HI_OWN.test(between)) return hit[0].replace(/\s*(?:का|की|के|में|पर|से).*$/u, '').trim()
  }
  return null
}
// A cue that the same sentence is about this paper itself, not a cited judgment.
const OWN_SENTENCE = /\b(?:this|the\s+(?:present|instant|aforesaid))\s+(?:\S+\s+){0,2}(?:petition|plaint|application|affidavit|appeal|memorandum|counter|reply|rejoinder|draft|paper|document|file)\b|(?:इस|इसी|वर्तमान|प्रस्तुत)\s+(?:\S+\s+){0,2}(?:याचिका|अर्जी|दस्तावेज़|दस्तावेज|शपथपत्र|लिखित\s+कथन|कागज़|कागज|पत्र|कथन)/iu
// A word that points back to an earlier part of the sentence; inside a cited judgment's sentence it points to the judgment.
const OWN_POINTING = /\b(?:above|herein|hereunder|heretofore|aforesaid|aforementioned)\b|(?:ऊपर|उपर्युक्त|पूर्वोक्त)/iu
// The paragraph of a cited judgment stands right behind its citation: ", para 44" or " at paras 12 and 13".
// "and para 9 above" is joined on, so it is this paper's own paragraph.
const CITE_BEHIND = /^(?!.*(?:\bsee\b|देखें))(?!.*(?:\band|और|एवं|तथा)\s+$)[^.;]{0,20}$/iu
// The words between a citation and the paragraph after it that join them: "2031 SCC ..., para 44", "at para 44".
const CITE_GAP = /^\s*[,;:—–-]?\s*(?:(?:at|in|on|to|of|from|under|vide|per)\b|(?:व|के|की|का|में|पर|से)(?=\s|$|[,;:]))?\s*[,;:—–-]?\s*$/iu
// Words that show the cited judgment is speaking in that sentence.
const ATTR_CUE = /(?:\b(?:held|holds?|observed|observes|discussed|discusses|stated|states|noted|notes|laid\s+down|laid|dealt\s+with|dealt|deals?|considered|considers|decided|decides|ruled|rules|found|finds|referred|refers?|explained|explains|clarified|clarifies|mentioned|mentions|relied|relies|speaks?|spoke|addressed|addresses?|provided|provides?|says?|said|reads?|discussing|governs?|treats?|interprets?|construed|declared|concluded|directed)\b|\b(?:court|bench|judge|judges|tribunal|chamber|hon(?:’|')?ble)\b|न्यायालय|अदालत|न्यायाधीश|पीठ|माननीय|कहा|कहता|कहती|उल्लेख|विचार|अवलोकन|निर्णय|माना|पाया|स्पष्ट|समझाया|टिप्पणी|हवाला|आधार|लिखा|बताया|वर्णन|चर्चा|निष्कर्ष)/iu
const KINDS: FinalWordValueKind[] = ['citation', 'date', 'amount', 'number']
// The kinds this smaller check reports. A leftover name code is its own finding kind ('namecode') and comes first.
// Blanks, other numbers and paragraph references are read further down but are not reported here.
export const REPORTED_KINDS: readonly FinalWordValueKind[] = ['citation', 'date', 'amount']
// A name code the exporter writes for a hidden name ([[PARTY_3]]), left in the finished file: in small letters, with
// spaces inside, with a bracket missing or a letter after the number, or bare with its underscore (PARTY_7). A party
// named in plain words ("party 2", "Party 1 shall pay") or a bracketed phrase that is no code ("[party in person]")
// is not one. A code that stands in the draft too is not reported.
const PARTY_NAME = '(?:PARTY|ＰＡＲＴＹ|[Pp][Aa][Rr][Tt][Yy]|ｐａｒｔｙ)'
const CODE_ID = '(?:[0-9０-９]+[A-Za-z]?|[A-Z])'
const CODE_ID_NUM = '(?:[0-9０-９]+[A-Za-z]?)'
const NAME_CODE = new RegExp([
  `[\\[［]{1,2}[ \\t]*${PARTY_NAME}(?:[ \\t_＿]*${CODE_ID_NUM})?[ \\t]*[\\]］]{1,2}`,
  `[\\[［]{1,2}[ \\t]*${PARTY_NAME}[ \\t]*[_＿][ \\t]*${CODE_ID}[ \\t]*[\\]］]{0,2}`,
  `[\\[［]{1,2}[ \\t]*${PARTY_NAME}[ \\t]+[0-9０-９]+[A-Za-z]?`,
  `(?<![\\p{L}\\p{N}])${PARTY_NAME}[ \\t]*[_＿][ \\t]*[0-9０-９]+[A-Za-z]?(?![\\p{L}\\p{N}])`,
].join('|'), 'gu')

// One stated value, with the line it stands on. `pos` is its place in that line.
interface Occurrence {
  kind: FinalWordValueKind
  key: string
  words: string
  line: number
  pos: number
  text: string
  norm: string
}

// One line of either text: what it shows, and the same line with the text of every page field blanked out, so the
// numbers Word printed from a PAGEREF, PAGE, NUMPAGES or TOC field never enter the comparison.
interface ReadLine {
  display: string
  safe: string
  norm: string
}

// Splits on line ends and drops control and format characters. The marks the .docx reader puts around page field text
// are read here and removed from what is shown; a line with no visible text left (the blank page field of the draft)
// is dropped.
// Non-breaking spaces and hyphens read like plain ones, and the common Hindi rupee marks (रू, रू., रू०) like रु.
const plainSpacing = (line: string): string => line
  .replace(/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/gu, ' ')
  .replace(/\u2011/gu, '-')
  .replace(/रू(?!प)/gu, 'रु')
  .replace(/रु०/gu, 'रु')

const cleanLines = (text: string): string[] => text.split(/\r?\n/)
  .map((line) => plainSpacing(line.replace(/\p{Cc}/gu, ' ').replace(/\p{Cf}/gu, '')).trim())
  .filter((line) => /\S/.test(stripPageMarks(line)))

const readLine = (raw: string): ReadLine => {
  let shown = ''
  let safe = ''
  let marked = 0
  for (const ch of raw) {
    if (ch === PAGE_MARK_OPEN) { marked += 1; continue }
    if (ch === PAGE_MARK_CLOSE) { if (marked > 0) marked -= 1; continue }
    shown += ch
    safe += marked > 0 ? ' ' : ch
  }
  let start = 0
  let end = shown.length
  while (start < end && /\s/.test(shown[start] as string)) start += 1
  while (end > start && /\s/.test(shown[end - 1] as string)) end -= 1
  const display = shown.slice(start, end)
  const quiet = safe.slice(start, end)
  return { display, safe: quiet, norm: norm(quiet) }
}

// The line without its typed number and with spaces collapsed, for comparing lines across the two texts.
const norm = (line: string): string => line.replace(TYPED, '').replace(/\s+/g, ' ').trim()

const asAscii = (text: string): string => text.replace(/[\u0966-\u096F]/g, (digit) => String(digit.charCodeAt(0) - 0x966))

// The line as the date and amount reader spells it: letters decomposed, nukta and joiners dropped, Devanagari digits as
// Arabic digits, the same folding as plainForReading there. `map` takes a place in the folded line back to its line,
// and its last entry is the length, so a span found in the folded line can be cut and blanked in the line itself.
const foldForReading = (text: string): { folded: string; map: number[] } => {
  let ascii = true
  for (let at = 0; at < text.length; at += 1) if (text.charCodeAt(at) > 0x7F) { ascii = false; break }
  if (ascii) {
    const plainMap: number[] = []
    for (let at = 0; at <= text.length; at += 1) plainMap.push(at)
    return { folded: text, map: plainMap }
  }
  let folded = ''
  const map: number[] = []
  for (let at = 0; at < text.length; at++) {
    const plain = text[at]!.normalize('NFD').replace(/\u200C|\u200D|\u093C/g, '')
      .replace(/[\u0966-\u096F]/g, (digit) => String(digit.charCodeAt(0) - 0x0966))
    for (const ch of plain) {
      folded += ch
      map.push(at)
    }
  }
  map.push(text.length)
  return { folded, map }
}

// Spaces out a span, keeping every other position of the line.
const blankSpan = (text: string, start: number, end: number): string => text.slice(0, start) + ' '.repeat(end - start) + text.slice(end)
// Spaces out many spans in one pass, so a long line with many values costs one copy and not one per value.
const blankSpans = (text: string, spans: readonly Span[]): string => {
  if (spans.length === 0) return text
  const ordered = spans.filter((one) => one.at !== Number.MAX_SAFE_INTEGER && one.end > one.at)
    .sort((a, b) => a.at - b.at)
  let out = ''
  let cursor = 0
  for (const one of ordered) {
    if (one.at < cursor) continue
    out += text.slice(cursor, one.at) + ' '.repeat(one.end - one.at)
    cursor = one.end
  }
  return out + text.slice(cursor)
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Where a written figure stands in the digit-folded line. The written form is collapsed, so spaces match any run.
const locate = (folded: string, written: string, from: number): RegExpExecArray | null => {
  const parts = written.split(/\s+/).filter((part) => part !== '')
  if (parts.length === 0) return null
  const pattern = new RegExp(parts.map(escapeRegExp).join('\\s+'), 'g')
  pattern.lastIndex = from
  return pattern.exec(folded)
}

// A place in the line: `end` is past the last character of the figure. Both are MAX_SAFE_INTEGER when it cannot be placed.
interface Span { at: number; end: number }

// Repeated figures are placed one after another; a figure that cannot be placed keeps its last place.
const place = (folded: string, written: string, cursors: Map<string, number>): Span => {
  let hit = locate(folded, written, cursors.get(written) ?? 0)
  if (!hit) hit = locate(folded, written, 0)
  if (!hit) return { at: Number.MAX_SAFE_INTEGER, end: Number.MAX_SAFE_INTEGER }
  cursors.set(written, hit.index + 1)
  return { at: hit.index, end: hit.index + hit[0].length }
}

// A numbered paragraph of the body is never a signing line, whatever words stand around its blank.
const isNumberedParagraph = (line: string): boolean => TYPED.test(line) || SUB_TYPED.test(line)

// A line that is only signing labels and blanks: a number in its label ("Respondent No. 1") is not a value.
const isSigningLineText = (line: string): boolean => {
  if (isNumberedParagraph(line)) return false
  const hits = [...line.matchAll(BLANK)]
  if (hits.length === 0) return false
  if (isFilledSigningLine(line)) return true
  let prev = 0
  let labels = 0
  for (const hit of hits) {
    const at = hit.index ?? 0
    const chunk = line.slice(prev, at).trim().replace(/[:.-]+$/u, '').trim()
    if (chunk === '') {
      if (prev === 0) return false
    } else if (isSigningChunk(chunk)) {
      labels += 1
    } else {
      return false
    }
    prev = at + hit[0].length
  }
  const tail = line.slice(prev).trim().replace(/[:.-]+$/u, '').trim()
  if (tail !== '' && !isSigningChunk(tail)) return false
  return labels > 0
}

// A signing line that holds a filled place name in a fixed shape.
const FILLED_SIGNING_LINES = [
  /^place\s*:\s*.+?\s+date\s*:\s*$/iu,
  /^dated\s*:\s*\S+$/iu,
  /^dated\s*:\s*(?:day\s+of\s+)?[a-z]+,?\s+[0-9]{4}\.?$/iu,
  /^dated\s*:\s*[0-9]{1,2}(?:st|nd|rd|th)?\s+[\p{L}]+(?:\s+[0-9]{4})?\s*\.?$/iu,
  /^verified\s+at\s+.+?\s+on\s+this\s+day\s+of(?:\s+[a-z]+,?)?(?:\s+[0-9\u0966-\u096F]{4})?\s*\.?$/iu,
  /^(?:\S+\s+){0,3}में\s+दिनांक\s+को\s+सत्यापित\s+किया\s+गया$/u,
]
const isFilledSigningLine = (line: string): boolean => {
  if (isNumberedParagraph(line)) return false
  const bare = line.replace(BLANK, ' ').replace(/\s+/g, ' ').trim()
  return FILLED_SIGNING_LINES.some((shape) => shape.test(bare))
}

// ---- Hindi number words, money marks and dates read here, for what the grounding reader leaves unread ------------
// The words of Hindi numbers one to ninety-nine, each folded the way the line is folded for reading.
const HINDI_NUMBER_WORDS: readonly (readonly [string, number])[] = [
  ['शून्य', 0], ['एक', 1], ['दो', 2], ['तीन', 3], ['चार', 4], ['पांच', 5], ['पाँच', 5], ['छह', 6], ['छः', 6],
  ['सात', 7], ['आठ', 8], ['नौ', 9], ['दस', 10], ['ग्यारह', 11], ['बारह', 12], ['तेरह', 13], ['चौदह', 14],
  ['पंद्रह', 15], ['पन्द्रह', 15], ['सोलह', 16], ['सत्रह', 17], ['अठारह', 18], ['उन्नीस', 19], ['बीस', 20],
  ['इक्कीस', 21], ['बाईस', 22], ['तेईस', 23], ['चौबीस', 24], ['पच्चीस', 25], ['छब्बीस', 26], ['सत्ताईस', 27],
  ['अट्ठाईस', 28], ['उनतीस', 29], ['तीस', 30], ['इकतीस', 31], ['बत्तीस', 32], ['तैंतीस', 33], ['चौंतीस', 34],
  ['पैंतीस', 35], ['छत्तीस', 36], ['सैंतीस', 37], ['अड़तीस', 38], ['उनतालीस', 39], ['चालीस', 40],
  ['इकतालीस', 41], ['बयालीस', 42], ['तैंतालीस', 43], ['चवालीस', 44], ['पैंतालीस', 45], ['छियालीस', 46],
  ['सैंतालीस', 47], ['अड़तालीस', 48], ['उनचास', 49], ['पचास', 50], ['इक्यावन', 51], ['बावन', 52],
  ['तिरेपन', 53], ['तिरपन', 53], ['चौवन', 54], ['पचपन', 55], ['छप्पन', 56], ['सत्तावन', 57], ['अट्ठावन', 58],
  ['उनसठ', 59], ['साठ', 60], ['इकसठ', 61], ['बासठ', 62], ['तिरेसठ', 63], ['चौंसठ', 64], ['पैंसठ', 65],
  ['छियासठ', 66], ['सड़सठ', 67], ['अड़सठ', 68], ['उनहत्तर', 69], ['सत्तर', 70], ['इकहत्तर', 71], ['बहत्तर', 72],
  ['तिहत्तर', 73], ['चौहत्तर', 74], ['पचहत्तर', 75], ['छिहत्तर', 76], ['सतहत्तर', 77], ['अठहत्तर', 78],
  ['उन्यासी', 79], ['अस्सी', 80], ['इक्यासी', 81], ['बयासी', 82], ['तिरासी', 83], ['चौरासी', 84],
  ['पचासी', 85], ['छियासी', 86], ['सत्तासी', 87], ['अट्ठासी', 88], ['नवासी', 89], ['नब्बे', 90],
  ['इक्यानवे', 91], ['बानवे', 92], ['तिरानवे', 93], ['चौरानवे', 94], ['पंचानवे', 95], ['छियानवे', 96],
  ['सत्तानवे', 97], ['अट्ठानवे', 98], ['निन्यानवे', 99],
]
const foldedTable = (rows: readonly (readonly [string, number])[]): Map<string, number> => {
  const table = new Map<string, number>()
  for (const [word, value] of rows) {
    const key = plainForReading(word).replace(/\s+/g, ' ').trim()
    if (!table.has(key)) table.set(key, value)
  }
  return table
}
const HINDI_NUMBER = foldedTable(HINDI_NUMBER_WORDS)
const HINDI_SCALE = foldedTable([['सौ', 100], ['सो', 100], ['हजार', 1e3], ['लाख', 1e5], ['लक्ष', 1e5],
  ['करोड़', 1e7], ['अरब', 1e9]])
const HINDI_FRACTION = foldedTable([['सवा', 1.25], ['डेढ़', 1.5], ['ढाई', 2.5]])
const HINDI_MONEY = new Set(['रुपये', 'रुपए', 'रुपया', 'रुपयों', 'रूपये', 'रूपए', 'रूपया', 'रूपयों', 'रु', '₹'].map((word) => plainForReading(word)))
const HINDI_JOIN = '(?:,|\\band\\b|\\bor\\b|\\bto\\b|&|-|–|और|एवं|तथा|से|व)'
const MONTH_NUMBER_WORD: Readonly<Record<string, number>> = (() => {
  const rows: readonly (readonly [string, number])[] = [
    ['january', 1], ['february', 2], ['march', 3], ['april', 4], ['may', 5], ['june', 6], ['july', 7],
    ['august', 8], ['september', 9], ['october', 10], ['november', 11], ['december', 12],
    ['jan', 1], ['feb', 2], ['mar', 3], ['apr', 4], ['jun', 6], ['jul', 7], ['aug', 8], ['sep', 9], ['sept', 9],
    ['oct', 10], ['nov', 11], ['dec', 12],
    ['जनवरी', 1], ['फ़रवरी', 2], ['मार्च', 3], ['अप्रैल', 4], ['अप्रेल', 4], ['मई', 5], ['जून', 6], ['जुलाई', 7],
    ['अगस्त', 8], ['सितंबर', 9], ['सितम्बर', 9], ['अक्टूबर', 10], ['अक्तूबर', 10], ['नवंबर', 11],
    ['नवम्बर', 11], ['दिसंबर', 12], ['दिसम्बर', 12],
  ]
  const table: Record<string, number> = {}
  for (const [word, value] of rows) table[plainForReading(word)] = value
  return table
})()
const MONTH_ALT = Object.keys(MONTH_NUMBER_WORD).sort((a, b) => b.length - a.length).join('|')
const MONTH_WORD = `(?<![\\p{L}\\p{M}])(${MONTH_ALT})(?![\\p{L}\\p{M}])`
const DAY_LIST_DATE = new RegExp(`(?<!\\d)(\\d{1,2}(?:st|nd|rd|th)?(?:\\s*${HINDI_JOIN}\\s*\\d{1,2}(?:st|nd|rd|th)?)*)\\s+${MONTH_WORD}\\s*,?\\s*(\\d{4})(?!\\d)`, 'giu')
const SPACED_DATE = /(?<!\d)(\d{1,2})\s*([./-])\s*(\d{1,2})\s*\2\s*(\d{4})(?!\d)/gu
const HINDI_DAY_ALT = [...HINDI_NUMBER.entries()].filter(([, value]) => value >= 1 && value <= 31)
  .map(([word]) => word).sort((a, b) => b.length - a.length).join('|')
const HINDI_DAY_DATE = new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(${HINDI_DAY_ALT})\\s+${MONTH_WORD}\\s*,?\\s*(\\d{4})(?!\\d)`, 'giu')
// A day written in English ordinal words: \"this twelfth day of March 2030\".
const ORDINAL_DAYS: readonly (readonly [string, number])[] = [
  ['first', 1], ['second', 2], ['third', 3], ['fourth', 4], ['fifth', 5], ['sixth', 6], ['seventh', 7],
  ['eighth', 8], ['ninth', 9], ['tenth', 10], ['eleventh', 11], ['twelfth', 12], ['thirteenth', 13],
  ['fourteenth', 14], ['fifteenth', 15], ['sixteenth', 16], ['seventeenth', 17], ['eighteenth', 18],
  ['nineteenth', 19], ['twentieth', 20], ['twenty-first', 21], ['twenty second', 22], ['twenty-third', 23],
  ['twenty fourth', 24], ['twenty-fifth', 25], ['twenty sixth', 26], ['twenty-seventh', 27], ['twenty eighth', 28],
  ['twenty-ninth', 29], ['thirtieth', 30], ['thirty-first', 31], ['thirty first', 31],
]
const DAY_ORDINAL: ReadonlyMap<string, number> = new Map(ORDINAL_DAYS.map(([word, day]) => [plainForReading(word), day]))
const ORDINAL_ALT = ORDINAL_DAYS.map(([word]) => plainForReading(word).replace(/[\s-]+/g, '[\\s-]+'))
  .sort((a, b) => b.length - a.length).join('|')
const ORDINAL_DATE = new RegExp(`(?<![\\p{L}\\p{M}])(${ORDINAL_ALT})\\s+(?:day\\s+)?(?:of\\s+)?${MONTH_WORD}\\s*,?\\s*(\\d{4})(?!\\d)`, 'giu')
// A day list sharing one month and year in figures: \"12, 13 and 15.03.2030\".
const LIST_DOTTED_DATE = /(?<!\d)(\d{1,2}(?:st|nd|rd|th)?(?:\s*(?:,|&|\band\b|\bor\b|और|एवं|तथा|व)\s*\d{1,2}(?:st|nd|rd|th)?)+)\s*[.]\s*(\d{1,2})\s*[.]\s*(\d{4})(?!\d)/giu
const validCalendar = (day: number, month: number, year: number): boolean =>
  day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 1800 && year <= 2200
// The dates this reader adds: "2 to 5 March 2030", "12 and 15 March 2030", "12. 03. 2030" and a Hindi number word
// before a month. Each is placed in the folded line and mapped back to the line.
const extraDates = (masked: string, fold: { folded: string; map: number[] }): { start: number; end: number; key: string; written: string }[] => {
  const { folded, map } = fold
  const back = (from: number, to: number): { start: number; end: number } => ({
    start: map[from] ?? masked.length,
    end: to >= folded.length ? masked.length : map[to] ?? masked.length,
  })
  const found: { start: number; end: number; key: string; written: string }[] = []
  if (!/\d/.test(folded)) return found
  const hasMonth = (() => {
    const lower = folded.toLowerCase()
    for (const name of Object.keys(MONTH_NUMBER_WORD)) if (lower.includes(name)) return true
    return false
  })()
  if (/\d\s*[./-]/.test(folded)) for (const hit of folded.matchAll(SPACED_DATE)) {
    const day = Number(hit[1] ?? 0)
    const month = Number(hit[3] ?? 0)
    const year = Number(hit[4] ?? 0)
    if (!validCalendar(day, month, year)) continue
    const span = back(hit.index, hit.index + hit[0].length)
    found.push({ ...span, key: `${year}-${month}-${day}`, written: masked.slice(span.start, span.end).trim() })
  }
  if (hasMonth) for (const hit of folded.matchAll(DAY_LIST_DATE)) {
    const year = Number(hit[3] ?? 0)
    const month = MONTH_NUMBER_WORD[(hit[2] ?? '').toLowerCase()] ?? 0
    if (!validCalendar(1, month, year)) continue
    for (const dayMatch of (hit[1] ?? '').matchAll(/\d{1,2}/g)) {
      const day = Number(dayMatch[0])
      const at = hit.index + (dayMatch.index ?? 0)
      const span = back(at, at + dayMatch[0].length)
      if (!validCalendar(day, month, year)) continue
      found.push({ ...span, key: `${year}-${month}-${day}`, written: masked.slice(span.start, span.end).trim() })
    }
  }
  if (hasMonth) for (const hit of folded.matchAll(HINDI_DAY_DATE)) {
    const day = HINDI_NUMBER.get(hit[1] ?? '') ?? 0
    const month = MONTH_NUMBER_WORD[(hit[2] ?? '').toLowerCase()] ?? 0
    const year = Number(hit[3] ?? 0)
    if (!validCalendar(day, month, year)) continue
    const span = back(hit.index, hit.index + hit[0].length)
    found.push({ ...span, key: `${year}-${month}-${day}`, written: masked.slice(span.start, span.end).trim() })
  }
  if (hasMonth) for (const hit of folded.matchAll(ORDINAL_DATE)) {
    const raw = plainForReading(hit[1] ?? '').replace(/\s+/g, ' ').trim()
    const day = DAY_ORDINAL.get(raw) ?? DAY_ORDINAL.get(raw.replace(/-/g, ' ')) ?? DAY_ORDINAL.get(raw.replace(/ /g, '-')) ?? 0
    const month = MONTH_NUMBER_WORD[(hit[2] ?? '').toLowerCase()] ?? 0
    const year = Number(hit[3] ?? 0)
    if (!validCalendar(day, month, year)) continue
    const span = back(hit.index, hit.index + hit[0].length)
    found.push({ ...span, key: `${year}-${month}-${day}`, written: masked.slice(span.start, span.end).trim() })
  }
  for (const hit of folded.matchAll(LIST_DOTTED_DATE)) {
    const month = Number(hit[2] ?? 0)
    const year = Number(hit[3] ?? 0)
    if (!validCalendar(1, month, year)) continue
    for (const dayMatch of (hit[1] ?? '').matchAll(/\d{1,2}/g)) {
      const day = Number(dayMatch[0])
      const at = hit.index + (dayMatch.index ?? 0)
      const span = back(at, at + dayMatch[0].length)
      if (!validCalendar(day, month, year)) continue
      found.push({ ...span, key: `${year}-${month}-${day}`, written: masked.slice(span.start, span.end).trim() })
    }
  }
  return found
}
// The sums written in Hindi number words ("पच्चीस हजार रुपये", "सवा लाख रुपये", "साढ़े तीन लाख रुपये"), by value.
const hindiSums = (masked: string, fold: { folded: string; map: number[] }, markedOnly = false): { start: number; end: number; value: number; written: string }[] => {
  const { folded, map } = fold
  const out: { start: number; end: number; value: number; written: string }[] = []
  // Only a line with a Devanagari letter can hold a Hindi number word.
  if (!/[\u0900-\u097F]/.test(folded)) return out
  const tokens: { word: boolean; text: string; start: number; end: number }[] = []
  for (const hit of folded.matchAll(/\d+(?:[.,]\d+)*|[\p{L}\p{M}]+/gu)) {
    tokens.push({ word: /^[\p{L}\p{M}]/u.test(hit[0]), text: hit[0].toLowerCase(), start: hit.index, end: hit.index + hit[0].length })
  }
  for (let at = 0; at < tokens.length; at += 1) {
    const first = tokens[at]
    if (first === undefined || !first.word) continue
    if (!HINDI_NUMBER.has(first.text) && !HINDI_FRACTION.has(first.text) && first.text !== 'साढे' && first.text !== 'पौने') continue
    let total = 0
    let current = 0
    let currentSet = false
    let scale = false
    let scaleSeen = false
    let lastScale = 0
    let any = false
    let last = at - 1
    let i = at
    while (i < tokens.length) {
      const tok = tokens[i]
      if (tok === undefined) break
      if (i > at) {
        const prev = tokens[i - 1]
        if (prev === undefined || !/^[\s-]*$/.test(folded.slice(prev.end, tok.start))) break
      }
      if (tok.word) {
        const name = tok.text
        if (name === 'साढे' || name === 'पौने') {
          const next = tokens[i + 1]
          const quantity = next !== undefined && next.word ? HINDI_NUMBER.get(next.text) : undefined
          if (next === undefined || quantity === undefined || !/^[\s-]*$/.test(folded.slice(tok.end, next.start))) break
          // साढ़े दो is two and a half; पौने दो is a quarter less than two.
          current += name === 'साढे' ? quantity + 0.5 : quantity - 0.25
          currentSet = true
          any = true
          last = i + 1
          i += 2
          continue
        }
        const fraction = HINDI_FRACTION.get(name)
        if (fraction !== undefined) { current += fraction; currentSet = true; any = true; last = i; i += 1; continue }
        const number = HINDI_NUMBER.get(name)
        if (number !== undefined) { current += number; currentSet = true; any = true; last = i; i += 1; continue }
        const weight = HINDI_SCALE.get(name)
        if (weight !== undefined) {
          if (weight >= 1000) {
            const base = currentSet ? current : 1
            if (scaleSeen && weight > lastScale) total = (total + current) * weight
            else total += base * weight
            current = 0
            currentSet = false
            scaleSeen = true
            lastScale = Math.max(lastScale, weight)
          } else {
            current = (currentSet ? current : 1) * weight
            currentSet = true
          }
          scale = true
          any = true
          last = i
          i += 1
          continue
        }
        break
      }
      if (currentSet) break
      const value = Number(tok.text.replace(/,/g, ''))
      if (!Number.isFinite(value)) break
      current = value
      currentSet = true
      any = true
      last = i
      i += 1
    }
    if (!any || last < at) continue
    const after = tokens[last + 1]
    const lastTok = tokens[last]
    const moneyAfter = after !== undefined && lastTok !== undefined && after.word
      && /^\s*$/.test(folded.slice(lastTok.end, after.start))
      && HINDI_MONEY.has(plainForReading(after.text))
    const endToken = moneyAfter ? last + 1 : last
    if (markedOnly ? !moneyAfter : (!scale && !moneyAfter)) continue
    const value = Math.round((total + current) * 100)
    if (!Number.isFinite(value) || value <= 0) continue
    const startFolded = first.start
    const endFolded = (tokens[endToken] as { end: number }).end
    const start = map[startFolded] ?? masked.length
    const end = endFolded >= folded.length ? masked.length : map[endFolded] ?? masked.length
    out.push({ start, end, value, written: masked.slice(start, end).trim() })
    at = endToken
  }
  return out
}
// Figures that follow an amount with a rupee mark in one list ("Rs. 500 and 700", "Rs. 10,000 to 15,000"): every one
// of them is an amount by value.
const LIST_FIGURE = /^\s*(,|&|-|–|\band\b|\bor\b|\bto\b|और|से|व|एवं|तथा)\s*([0-9\u0966-\u096F][0-9\u0966-\u096F,]*(?:\.[0-9\u0966-\u096F]+)?)(\s*\/-)?/
// A "to" range closes at its last figure ("Rs. 10,000 to 15,000 in cash"); "to 2 witnesses" is no range.
const RANGE_TAIL = /^\s*(?:$|[.,;:!?।)\]}]|\s*(?:only|in|per|each|for|as|towards|by|at|of|and|or|rupees?|rs\.?|रुपये|रूपये|रुपए|रूपए|रुपया|रूपया|रु|₹|was|were|is|are|be|been|being|had|has|have|will|would|shall|should|can|could|may|might|must|do|does|did|remains?|stand(?:s|ing)?|stood|lies?|lay|says?|said|goes|go|went|become|becomes|became|दिया|दिए|दी|देना|है|हैं|था|थी|थे|को|का|की|के|में|से|पर|तक|कुल|मात्र|केवल)(?![\p{L}]))/iu
const MONEY_MARKED = /₹|\/-(?=\s|$|[)\].,;:])|(?<![\p{L}])(?:rs\.?|inr|paise|paisa)(?![\p{L}])|रु|रूपय|रुपय|(?<![\p{L}])rupees?(?![\p{L}])/iu
const listedAmounts = (work: string, from: number): { start: number; end: number; value: number; written: string }[] => {
  const out: { start: number; end: number; value: number; written: string }[] = []
  let cursor = from
  for (;;) {
    const hit = LIST_FIGURE.exec(work.slice(cursor))
    if (hit === null) break
    const figure = hit[2] ?? ''
    const at = cursor + hit[0].indexOf(figure)
    const end = cursor + hit[0].length
    const value = Math.round(Number(asAscii(figure).replace(/,/g, '')) * 100)
    if (!Number.isFinite(value) || value <= 0) break
    // A small figure followed by a plural noun is a count, not another sum of the list: "Rs. 500 and 2 books".
    // Any other sum of a list counts whatever word follows.
    const tail = work.slice(end)
    if (!RANGE_TAIL.test(tail) && asAscii(figure).replace(/[.,]/g, '').length <= 2
      && /^\s*[\p{L}]+s(?![\p{L}])/u.test(tail)) break
    out.push({ start: at, end, value, written: work.slice(at, end).trim() })
    cursor = end
  }
  return out
}

// A sum in paise written in words or figures ("fifty paise", "60 paise"), by its value in paise.
const PAISE_UNITS: Readonly<Record<string, number>> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
}
const PAISE_PHRASE = /(?<![\p{L}\p{N}])(\d+(?:\.\d+)?|(?:(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[\s-]+(?:one|two|three|four|five|six|seven|eight|nine))?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen))\s*(?:paise|paisa)(?![\p{L}])/giu
const englishPaise = (masked: string, fold: { folded: string; map: number[] }): { start: number; end: number; value: number; written: string }[] => {
  const out: { start: number; end: number; value: number; written: string }[] = []
  if (!/pai[sc]e/i.test(fold.folded)) return out
  for (const hit of fold.folded.matchAll(PAISE_PHRASE)) {
    const raw = (hit[1] ?? '').toLowerCase()
    let value = 0
    if (/^\d/.test(raw)) {
      value = Number(raw.replace(/,/g, ''))
    } else {
      let bad = false
      for (const part of raw.split(/[\s-]+/)) {
        const unit = PAISE_UNITS[part]
        if (unit === undefined) { bad = true; break }
        value += unit
      }
      if (bad) continue
    }
    if (!Number.isFinite(value) || value <= 0) continue
    const at = hit.index ?? 0
    const start = fold.map[at] ?? masked.length
    const endIndex = at + hit[0].length
    const end = endIndex >= fold.folded.length ? masked.length : fold.map[endIndex] ?? masked.length
    out.push({ start, end, value: Math.round(value), written: masked.slice(start, end).trim() })
  }
  return out
}

// `markedOnly` is the smaller check: a sum is compared only when a rupee mark or word stands at it.
const readValues = (lines: ReadLine[], markedOnly = false): Occurrence[] => {
  const found: Occurrence[] = []
  const cache = new Map<string, { kind: FinalWordValueKind; key: string; words: string; pos: number }[]>()
  const itemsOf = (source: string): { kind: FinalWordValueKind; key: string; words: string; pos: number }[] => {
    const items: { kind: FinalWordValueKind; key: string; words: string; pos: number }[] = []
    let masked = source
    // Citations first, so the figures inside them are never read as a date or an amount.
    const cites = findCitations(masked)
    for (const cite of cites) {
      items.push({ kind: 'citation', key: citationKey(cite.text), words: cite.text, pos: cite.start })
    }
    masked = blankSpans(masked, cites.map((cite) => ({ at: cite.start, end: cite.end })))
    const folded = foldForReading(masked)
    // A span of the folded line, in its own places: the span as it stood in the line.
    const inLine = (span: Span): Span => span.at === Number.MAX_SAFE_INTEGER ? span
      : { at: folded.map[span.at] ?? masked.length, end: folded.map[span.end] ?? masked.length }
    const dateCursors = new Map<string, number>()
    const stated: Span[] = []
    for (const item of statedDates(masked)) {
      const value = item.date ? `${item.date.year}-${item.date.month}-${item.date.day}` : `written:${item.written.toLowerCase()}`
      const span = inLine(place(folded.folded, item.written, dateCursors))
      stated.push(span)
      // The words are quoted in the line's own spelling, so a month written with a nukta keeps it.
      const words = span.at === Number.MAX_SAFE_INTEGER ? item.written : masked.slice(span.at, span.end)
      items.push({ kind: 'date', key: value, words, pos: span.at })
    }
    // Dates the grounding reader leaves unread: a day range, a spaced dotted date and a Hindi number word.
    const extras = extraDates(masked, folded)
    const seenDates = new Set(items.filter((one) => one.kind === 'date').map((one) => one.key))
    for (const extra of extras) {
      const span = { at: extra.start, end: extra.end }
      // A month and year read out of a Hindi day date ("बारह मार्च 2030" read in part as "मार्च 2030") is that date's tail.
      if (span.at > 0) {
        for (let at = stated.length - 1; at >= 0; at -= 1) {
          const was = stated[at] as { at: number; end: number }
          if (was.at > span.at && was.end <= span.end) {
            const index = items.findIndex((one) => one.kind === 'date' && one.pos === was.at)
            if (index >= 0) items.splice(index, 1)
            stated.splice(at, 1)
          }
        }
      }
      stated.push(span)
      if (seenDates.has(extra.key)) continue
      seenDates.add(extra.key)
      items.push({ kind: 'date', key: extra.key, words: extra.written, pos: span.at })
    }
    const hiSums = hindiSums(masked, folded, markedOnly)
    const paiseSums = englishPaise(masked, folded)
    const amountCursors = new Map<string, number>()
    const amountPlaced: { span: Span; written: string }[] = []
    const sumText = blankSpans(masked, paiseSums.map((one) => ({ at: one.start, end: one.end })))
    for (const item of statedSums(sumText)) {
      if (markedOnly && !MONEY_MARKED.test(item.written)) continue
      const span = inLine(place(folded.folded, item.written, amountCursors))
      // A Hindi sum in number words that holds this span is the fuller reading, and is used instead.
      if (hiSums.some((sum) => span.at < sum.end && sum.start < span.end)) continue
      stated.push(span)
      // The words are cut from the line's own text, so Devanagari digits stay as the file writes them.
      const words = span.at === Number.MAX_SAFE_INTEGER ? item.written : masked.slice(span.at, span.end)
      amountPlaced.push({ span, written: words })
      items.push({ kind: 'amount', key: String(item.value), words, pos: span.at })
    }
    // Hindi sums in number words, and further figures of an amount list ("Rs. 500 and 700"), which grounding does not read.
    const overlaps = (at: number, end: number): boolean => stated.some((one) => at < one.end && one.at < end)
    for (const sum of paiseSums) {
      if (markedOnly && !MONEY_MARKED.test(sum.written)) continue
      if (overlaps(sum.start, sum.end)) continue
      stated.push({ at: sum.start, end: sum.end })
      items.push({ kind: 'amount', key: String(sum.value), words: sum.written, pos: sum.start })
    }
    for (const sum of hiSums) {
      if (overlaps(sum.start, sum.end)) continue
      const span = { at: sum.start, end: sum.end }
      stated.push(span)
      items.push({ kind: 'amount', key: String(sum.value), words: sum.written, pos: sum.start })
    }
    // The figures of dates and amounts already read are blanked before an amount list is followed.
    const work = blankSpans(masked, stated)
    for (const placed of amountPlaced) {
      if (placed.span.at === Number.MAX_SAFE_INTEGER || !MONEY_MARKED.test(placed.written)) continue
      // A list must begin right after the sum: skip the tens of thousands of sums that end a clause.
      const next = work.slice(placed.span.end, placed.span.end + 24)
      if (!/^\s*(?:,|&|-|–|\band\b|\bor\b|\bto\b|और|से|व|एवं|तथा)/u.test(next)) continue
      for (const extra of listedAmounts(work, placed.span.end)) {
        if (overlaps(extra.start, extra.end)) continue
        const span = { at: extra.start, end: extra.end }
        stated.push(span)
        items.push({ kind: 'amount', key: String(extra.value), words: extra.written, pos: extra.start })
      }
    }
    // The figures of a date or amount are not numbers, and neither are those of a paragraph reference.
    masked = blankSpans(masked, stated)
    masked = masked.replace(REFERENCE, (match) => ' '.repeat(match.length))
    const sub = SUB_TYPED.exec(masked)
    if (sub) masked = blankSpan(masked, 0, sub[0].length)
    // The page numbers of an index move with every edit, so those behind dot leaders are not read.
    for (const hit of [...masked.matchAll(BLANK)]) {
      const end = (hit.index ?? 0) + hit[0].length
      if (/^[.…]/u.test(hit[0]) && DOT_LEADER_TAIL.test(masked.slice(end))) masked = blankSpan(masked, end, masked.length)
    }
    // A time of day is one value whatever its separator, so the figures of a time are not read apart.
    const times = [...masked.matchAll(TIME)]
    if (times.length > 0) {
      masked = masked.replace(TIME, (match) => ' '.repeat(match.length))
      for (const hit of times) {
        const key = `${Number(hit[1])}:${hit[2]} ${(hit[3] ?? '').replace(/[.\s]/g, '').toLowerCase()}`
        items.push({ kind: 'number', key, words: hit[0], pos: hit.index ?? 0 })
      }
    }
    for (const figure of masked.matchAll(FIGURE)) {
      items.push({ kind: 'number', key: asAscii(figure[0]).replace(/,/g, ''), words: figure[0], pos: figure.index ?? 0 })
    }
    return items
  }
  lines.forEach((line, at) => {
    const text = line.display
    const key = line.norm
    // The typed paragraph number is blanked before the read, so lines that differ only in that number share one read.
    const typed = TYPED.exec(line.safe)
    const base = typed ? blankSpan(line.safe, 0, typed[0].length) : line.safe
    let items = cache.get(base)
    if (!items) {
      items = itemsOf(base)
      cache.set(base, items)
    }
    const signing = isSigningLineText(text)
    for (const item of items) {
      if (signing && item.kind === 'number') continue
      found.push({ kind: item.kind, key: item.key, words: item.words, line: at, pos: item.pos, text, norm: key })
    }
  })
  return found
}

// Lines that stand unchanged in both files, matched one to one by their words apart from the typed number. Such a
// line gives no finding of any kind, and never enters the swap pairing: the advocate did not touch it.
interface StandingLines {
  draft: Set<number>
  edited: Set<number>
}
const standingLines = (draft: ReadLine[], edited: ReadLine[]): StandingLines => {
  const pool = new Map<string, number[]>()
  draft.forEach((line, at) => {
    const list = pool.get(line.safe)
    if (list) list.push(at)
    else pool.set(line.safe, [at])
  })
  const standing: StandingLines = { draft: new Set<number>(), edited: new Set<number>() }
  edited.forEach((line, at) => {
    if ((line.safe.match(/[\p{L}\p{M}]+/gu) ?? []).length === 1) return
    const found = pool.get(line.safe)?.shift()
    if (found === undefined) return
    standing.draft.add(found)
    standing.edited.add(at)
  })
  return standing
}

// A cheap pairing for a very long file: exact lines, then lines with the same words apart from their numbers, then
// the same place in each text.
const fastPairLines = (draft: ReadLine[], edited: ReadLine[]): Map<number, number> => {
  const pairs = new Map<number, number>()
  const taken = new Set<number>()
  const pair = (e: number, d: number): void => { if (!pairs.has(e) && !taken.has(d)) { pairs.set(e, d); taken.add(d) } }
  const standing = new Map<string, number[]>()
  draft.forEach((line, d) => standing.set(line.safe, [...(standing.get(line.safe) ?? []), d]))
  edited.forEach((line, e) => {
    if ((line.safe.match(/[\p{L}\p{M}]+/gu) ?? []).length === 1) return
    const d = standing.get(line.safe)?.shift()
    if (d !== undefined) pair(e, d)
  })
  const grouped = (lines: ReadLine[], done: (at: number) => boolean): Map<string, number[]> => {
    const map = new Map<string, number[]>()
    lines.forEach((line, at) => {
      if (done(at)) return
      const key = line.norm.replace(NUMBER, '#')
      const list = map.get(key)
      if (list) list.push(at)
      else map.set(key, [at])
    })
    return map
  }
  const old = grouped(draft, (d) => taken.has(d))
  for (const [key, mine] of grouped(edited, (e) => pairs.has(e))) {
    const theirs = old.get(key) ?? []
    if (theirs.length === mine.length) mine.forEach((e, at) => pair(e, theirs[at] as number))
    else {
      const same = new Map<string, number[]>()
      for (const d of theirs) same.set((draft[d] as ReadLine).norm, [...(same.get((draft[d] as ReadLine).norm) ?? []), d])
      for (const e of mine) { const d = same.get((edited[e] as ReadLine).norm)?.shift(); if (d !== undefined) pair(e, d) }
    }
  }
  for (let e = 0; e < edited.length; e += 1) if (!pairs.has(e) && e < draft.length && !taken.has(e)) pair(e, e)
  return pairs
}

// English scale words beside the number words already listed, for a sentence's numbers.
const EN_SCALE: Readonly<Record<string, number>> = {
  hundred: 100, thousand: 1000, lakh: 100000, lakhs: 100000, lac: 100000, lacs: 100000,
  crore: 10000000, crores: 10000000, million: 1000000, billion: 1000000000,
}
// The sentences of a line, cut at a full stop, danda, question or exclamation mark.
const sentenceSpans = (text: string): Span[] => {
  const out: Span[] = []
  let start = 0
  for (let at = 0; at < text.length; at += 1) {
    const ch = text[at] as string
    if (ch !== '.' && ch !== '।' && ch !== '?' && ch !== '!') continue
    if (ch === '.') {
      if (at + 1 < text.length && !/\s/.test(text[at + 1] as string)) continue
      let next = at + 1
      while (next < text.length && /\s/.test(text[next] as string)) next += 1
      // A dot before a figure is a mark or an abbreviation ("Rs. 500", "12. 03. 2030"), not a sentence end.
      if (next < text.length && /[\d०-९]/.test(text[next] as string)) continue
    }
    out.push({ at: start, end: at + 1 })
    start = at + 1
  }
  if (start < text.length) out.push({ at: start, end: text.length })
  return out.filter((one) => /\S/.test(text.slice(one.at, one.end)))
}
const maskForNumbers = (text: string): string => {
  let masked = text
  const cites = findCitations(masked)
  masked = blankSpans(masked, cites.map((one) => ({ at: one.start, end: one.end })))
  const dateSpans: Span[] = []
  const cursors = new Map<string, number>()
  const folded = foldForReading(masked)
  for (const item of statedDates(masked)) {
    const span = place(folded.folded, item.written, cursors)
    const at = folded.map[span.at] ?? masked.length
    const end = span.end >= folded.folded.length ? masked.length : folded.map[span.end] ?? masked.length
    if (end > at) dateSpans.push({ at, end })
  }
  for (const extra of extraDates(masked, folded)) dateSpans.push({ at: extra.start, end: extra.end })
  masked = blankSpans(masked, dateSpans)
  masked = masked.replace(REFERENCE, (match) => ' '.repeat(match.length))
  masked = masked.replace(TIME, (match) => ' '.repeat(match.length))
  return masked
}
interface SentenceNumber { value: number; written: string }
const sentenceNumbers = (text: string): SentenceNumber[] => {
  const masked = maskForNumbers(text)
  const fold = foldForReading(masked)
  const tokens: { word: boolean; text: string; start: number; end: number; origStart: number; origEnd: number }[] = []
  for (const hit of fold.folded.matchAll(/\d+(?:[.,]\d+)*|[\p{L}\p{M}]+/gu)) {
    const start = hit.index
    const end = start + hit[0].length
    tokens.push({ word: !/^\d/.test(hit[0]), text: hit[0],
      start, end, origStart: fold.map[start] ?? masked.length,
      origEnd: end >= fold.folded.length ? masked.length : fold.map[end] ?? masked.length })
  }
  const out: SentenceNumber[] = []
  const unitOf = (name: string): number | undefined => PAISE_UNITS[name] ?? HINDI_NUMBER.get(name)
  const scaleOf = (name: string): number | undefined => HINDI_SCALE.get(name) ?? EN_SCALE[name]
  for (let at = 0; at < tokens.length;) {
    const first = tokens[at] as (typeof tokens)[number]
    const lower = first.word ? first.text.toLowerCase() : ''
    const starts = !first.word || unitOf(lower) !== undefined || scaleOf(lower) !== undefined
      || HINDI_FRACTION.get(lower) !== undefined || lower === 'साढे' || lower === 'पौने'
    if (!starts) { at += 1; continue }
    let total = 0
    let current = 0
    let currentSet = false
    let any = false
    let last = at - 1
    let j = at
    while (j < tokens.length) {
      const tok = tokens[j] as (typeof tokens)[number]
      if (j > at && !/^[\s-]*$/u.test(fold.folded.slice((tokens[j - 1] as (typeof tokens)[number]).end, tok.start))) break
      if (!tok.word) {
        if (currentSet || total !== 0) break
        const value = Number(tok.text.replace(/,/g, ''))
        if (!Number.isFinite(value)) break
        current += value
        currentSet = true
        any = true
        last = j
        j += 1
        continue
      }
      const name = tok.text.toLowerCase()
      if (name === 'साढे' || name === 'पौने') {
        const next = tokens[j + 1]
        const quantity = next !== undefined && next.word ? HINDI_NUMBER.get(next.text.toLowerCase()) : undefined
        if (next === undefined || quantity === undefined || !/^[\s-]*$/u.test(fold.folded.slice(tok.end, next.start))) break
        current += name === 'साढे' ? quantity + 0.5 : quantity - 0.25
        currentSet = true
        any = true
        last = j + 1
        j += 2
        continue
      }
      const fraction = HINDI_FRACTION.get(name)
      if (fraction !== undefined) { current += fraction; currentSet = true; any = true; last = j; j += 1; continue }
      const unit = unitOf(name)
      if (unit !== undefined) { current += unit; currentSet = true; any = true; last = j; j += 1; continue }
      const scale = scaleOf(name)
      if (scale !== undefined) {
        if (scale >= 1000) { total += (currentSet ? current : 1) * scale; current = 0; currentSet = false }
        else { current = (currentSet ? current : 1) * scale; currentSet = true }
        any = true
        last = j
        j += 1
        continue
      }
      break
    }
    if (!any || last < at) { at += 1; continue }
    const value = total + current
    const start = (tokens[at] as (typeof tokens)[number]).origStart
    const endOrig = (tokens[last] as (typeof tokens)[number]).origEnd
    if (Number.isFinite(value) && value > 0) out.push({ value, written: text.slice(start, endOrig).trim() })
    at = last + 1
  }
  return out
}
const hasNumberWord = (text: string): boolean => {
  for (const hit of text.matchAll(/[A-Za-z]+/gu)) {
    const word = hit[0].toLowerCase()
    if (PAISE_UNITS[word] !== undefined || EN_SCALE[word] !== undefined) return true
  }
  if (/[\u0900-\u097F]/u.test(text)) {
    const folded = foldForReading(text).folded
    for (const hit of folded.matchAll(/[\p{L}\p{M}]+/gu)) {
      const word = hit[0].toLowerCase()
      if (HINDI_NUMBER.get(word) !== undefined || HINDI_SCALE.get(word) !== undefined
        || HINDI_FRACTION.get(word) !== undefined || word === 'साढे' || word === 'पौने') return true
    }
  }
  return false
}
interface NumberRelation { same: boolean; bothMoney: boolean; anyMoney: boolean; diffs: { gone: string; added: string }[] }
const sentenceNumberRelation = (draftText: string, editedText: string): NumberRelation => {
  const draftMoney = MONEY_MARKED.test(draftText)
  const editedMoney = MONEY_MARKED.test(editedText)
  const compare = (left: SentenceNumber[], right: SentenceNumber[]): { gone: string; added: string } | null => {
    if (left.length === right.length && left.every((one, at) => one.value === (right[at] as SentenceNumber).value)) return null
    const count = Math.max(left.length, right.length)
    for (let at = 0; at < count; at += 1) {
      const a = left[at]
      const b = right[at]
      if ((a === undefined) !== (b === undefined) || (a !== undefined && b !== undefined && a.value !== b.value)) {
        return { gone: a?.written ?? '', added: b?.written ?? '' }
      }
    }
    return null
  }
  const leftSpans = sentenceSpans(draftText)
  const rightSpans = sentenceSpans(editedText)
  const diffs: { gone: string; added: string }[] = []
  if (leftSpans.length === rightSpans.length) {
    for (let at = 0; at < leftSpans.length; at += 1) {
      const one = leftSpans[at] as Span
      const two = rightSpans[at] as Span
      const diff = compare(sentenceNumbers(draftText.slice(one.at, one.end)), sentenceNumbers(editedText.slice(two.at, two.end)))
      if (diff) diffs.push(diff)
    }
  } else {
    const diff = compare(sentenceNumbers(draftText), sentenceNumbers(editedText))
    if (diff) diffs.push(diff)
  }
  return { same: diffs.length === 0, bothMoney: draftMoney && editedMoney, anyMoney: draftMoney || editedMoney, diffs }
}

const valueFindings = (draft: Occurrence[], edited: Occurrence[], draftNorms: Set<string>, editedNorms: Set<string>,
  kinds: readonly FinalWordValueKind[] = KINDS, standing?: StandingLines,
  draftLines: readonly ReadLine[] = [], editedLines: readonly ReadLine[] = []): FinalWordFinding[] => {
  const settled = standing ?? standingLines([...draftLines], [...editedLines])
  const liveDraft = draft.filter((one) => !settled.draft.has(one.line))
  const liveEdited = edited.filter((one) => !settled.edited.has(one.line))
  const baseOf = (text: string): string => {
    const typed = TYPED.exec(text)
    return typed ? blankSpan(text, 0, typed[0].length) : text
  }
  const linePairs = draftLines.length + editedLines.length > 2000 ? fastPairLines([...draftLines], [...editedLines]) : pairLines([...draftLines], [...editedLines])
  const draftToEdited = new Map<number, number>()
  for (const [editedAt, draftAt] of linePairs) if (!draftToEdited.has(draftAt)) draftToEdited.set(draftAt, editedAt)
  const draftPartnerOf = (editedLine: number): number | undefined => linePairs.get(editedLine)
  const numberPairs = new Map<number, NumberRelation>()
  if (draftLines.length > 0 && editedLines.length > 0) {
    const withoutLabel = (line: ReadLine): string => {
      const typed = TYPED.exec(line.safe)
      if (typed) return line.safe.slice(typed[0].length)
      const bare = /^\s*([0-9\u0966-\u096F]+)[.)]?\s+/u.exec(line.safe)
      const tail = bare ? line.safe.slice(bare[0].length) : ''
      if (bare && /^[\p{Lu}\u0900-\u097F]/u.test(tail) && !DAY_MONTH.test(tail) && !beginsWithValue(tail)
        && !/^(?:rs\.?|rupees?|रुपय|रु)(?![\p{L}])/iu.test(tail)) return tail
      return line.safe
    }
    for (const [e, d] of linePairs) {
      if (settled.draft.has(d) || settled.edited.has(e)) continue
      const draftLine = draftLines[d]
      const editedLine = editedLines[e]
      if (!draftLine || !editedLine) continue
      const left = withoutLabel(draftLine)
      const right = withoutLabel(editedLine)
      // A sentence is compared by its numbers when it holds a number word, or for the smaller check on a short file,
      // so a long file without number words keeps its speed.
      const digitOnlyLite = kinds.includes('amount') && !kinds.includes('number')
        && draftLines.length + editedLines.length <= 600
      if (!hasNumberWord(left) && !hasNumberWord(right) && !digitOnlyLite) continue
      numberPairs.set(e, sentenceNumberRelation(left, right))
    }
  }
  const foundValuePairs = new Set<number>()
  const tagOf = (one: Occurrence): string => `${one.kind}\u0000${one.key}`
  const inDraftKeys = new Set(draft.map(tagOf))
  const inEditedKeys = new Set(edited.map(tagOf))
  const kindSet = new Set(kinds)
  const byLine = (list: Occurrence[]): Map<number, Occurrence[]> => {
    const map = new Map<number, Occurrence[]>()
    for (const one of list) {
      const arr = map.get(one.line)
      if (arr) arr.push(one)
      else map.set(one.line, [one])
    }
    return map
  }
  const draftAt = byLine(liveDraft)
  const editedAt = byLine(liveEdited)
  const inPosOrder = (list: readonly Occurrence[]): Occurrence[] => [...list].sort((a, b) => a.pos - b.pos)
  // The values of one paragraph beyond its partner's: those it lost and those its partner gained.
  const deltaOf = (mine: readonly Occurrence[], theirs: readonly Occurrence[]): { gone: Occurrence[]; added: Occurrence[] } => {
    const left = new Map<string, number>()
    for (const one of mine) left.set(tagOf(one), (left.get(tagOf(one)) ?? 0) + 1)
    for (const one of theirs) left.set(tagOf(one), (left.get(tagOf(one)) ?? 0) - 1)
    const gone: Occurrence[] = []
    for (const one of inPosOrder(mine)) {
      const count = left.get(tagOf(one)) ?? 0
      if (count > 0) { left.set(tagOf(one), count - 1); gone.push(one) }
    }
    const added: Occurrence[] = []
    for (const one of inPosOrder(theirs)) {
      const count = left.get(tagOf(one)) ?? 0
      if (count < 0) { left.set(tagOf(one), count + 1); added.push(one) }
    }
    return { gone, added }
  }
  const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim()
  const patternCache = new Map<string, RegExp | null>()
  const fillPatternOf = (display: string): RegExp | null => {
    const cached = patternCache.get(display)
    if (cached !== undefined) return cached
    const base = baseOf(display)
    let marked = ''
    let prev = 0
    let any = false
    for (const hit of base.matchAll(BLANK)) {
      const at = hit.index ?? 0
      marked += base.slice(prev, at) + '\u0001'
      prev = at + hit[0].length
      any = true
    }
    let pattern: RegExp | null = null
    if (any) {
      marked += base.slice(prev)
      const pieces = collapse(marked).split('\u0001')
      pattern = new RegExp(`^${pieces.map(escapeRegExp).join('(.+?)')}$`, 'u')
    }
    patternCache.set(display, pattern)
    return pattern
  }
  // A blank of the draft that is now filled by this value: only the blank of the line this one came from.
  const fillsBlank = (one: Occurrence): boolean => {
    const partner = draftPartnerOf(one.line)
    if (partner === undefined) return false
    const line = draftLines[partner]
    if (!line) return false
    const pattern = fillPatternOf(line.display)
    if (!pattern) return false
    const base = collapse(baseOf(one.text))
    const words = collapse(one.words).trim()
    const hit = pattern.exec(base)
    if (!hit) return false
    for (let at = 1; at < hit.length; at += 1) {
      const filled = (hit[at] ?? '').trim()
      if (filled !== '' && (filled === words || words.includes(filled) || filled.includes(words))) return true
    }
    return false
  }
  // A value the draft read on a line whose blank was filled, when the edited line still holds its words.
  const goneFromFilledBlank = (one: Occurrence): boolean => {
    const edited = draftToEdited.get(one.line)
    if (edited === undefined) return false
    const draftLine = draftLines[one.line]
    const editedLine = editedLines[edited]
    if (!draftLine || !editedLine) return false
    const pattern = fillPatternOf(draftLine.display)
    if (!pattern) return false
    const editedBase = collapse(baseOf(editedLine.display))
    return pattern.test(editedBase) && editedBase.includes(collapse(one.words))
  }
  const COURT_FEE = /\bcourt[\s-]*fee\b|न्यायालय\s*(?:शुल्क|फीस)|कोर्ट\s*फीस/iu
  // A closing line that holds only Place or Dated and its value, with no sentence around it.
  const closingOnlyLine = (text: string, dateWords: readonly string[]): boolean => {
    let rest = collapse(baseOf(text))
    if (rest === '') return false
    for (const word of dateWords) {
      const needle = collapse(word)
      const at = needle === '' ? -1 : rest.indexOf(needle)
      if (at >= 0) rest = rest.slice(0, at) + ' ' + rest.slice(at + needle.length)
    }
    rest = collapse(rest)
    rest = rest.replace(/^(?:place|स्थान)\s*[:.\-–]?\s*(?:[^\s\d,:;]+\s*){0,3}/iu, '').trim()
    rest = rest.replace(/^[:.\-–\s]+/u, '')
    rest = rest.replace(/^(?:dated|date|दिनांकित|दिनांक)\s*[:.\-–]?\s*/iu, '').trim()
    rest = rest.replace(/^[:.\-–\s]+/u, '')
    rest = rest.replace(/^(?:place|स्थान)\s*[:.\-–]?\s*/iu, '').trim()
    return rest === ''
  }
  const dateWordsOn = (line: number): string[] =>
    (editedAt.get(line) ?? []).filter((one) => one.kind === 'date').map((one) => one.words)
  const amountCountOn = (line: number): number =>
    (editedAt.get(line) ?? []).filter((one) => one.kind === 'amount').length
  // A new paragraph that is only a court fee label and one sum.
  const COURT_FEE_WORDS = new Set(['court', 'courts', 'fee', 'fees', 'of', 'rs', 'inr', 'rupees', 'rupee', 'paid', 'pay',
    'affixed', 'fixed', 'amount', 'the', 'is', 'was', 'a', 'an', 'on', 'for', 'towards', 'stamp', 'paper', 'book',
    'challan', 'deposited', 'only', 'sum', 'total', 'in', 'at', 'by', 'as', 'and', 'रुपये', 'रु', 'न्यायालय', 'शुल्क',
    'फीस', 'कोर्ट', 'का', 'की', 'के', 'में', 'दिया', 'गया', 'है'])
  const courtFeeOnly = (line: number): boolean => {
    const one = (editedAt.get(line) ?? [])[0]
    if (!one || amountCountOn(line) !== 1) return false
    const base = collapse(baseOf(one.text))
    if (!COURT_FEE.test(base)) return false
    const words = base.toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? []
    return words.every((word) => COURT_FEE_WORDS.has(word))
  }
  // A date newly written in a closing line that holds only Place or Dated and its value, where the draft had no date.
  const closingDate = (one: Occurrence): boolean => {
    if (one.kind !== 'date' || !closingOnlyLine(one.text, dateWordsOn(one.line))) return false
    const partner = draftPartnerOf(one.line)
    if (partner === undefined) return true
    return !draft.some((other) => other.kind === 'date' && other.line === partner)
  }
  // Ordinary finishing: a date in a closing line, and a wholly new court fee line.
  const finishingContext = (one: Occurrence): boolean => {
    if (one.kind === 'amount') return draftPartnerOf(one.line) === undefined && courtFeeOnly(one.line)
    if (one.kind === 'date') return closingDate(one)
    return false
  }
  // A paragraph split or joined into a neighbouring one moved its values without changing them.
  const tagsAt = (list: Occurrence[]): Map<number, Set<string>> => {
    const map = new Map<number, Set<string>>()
    for (const one of list) {
      const set = map.get(one.line)
      if (set) set.add(tagOf(one))
      else map.set(one.line, new Set([tagOf(one)]))
    }
    return map
  }
  const draftTags = tagsAt(liveDraft)
  const editedTags = tagsAt(liveEdited)
  const unpairedDraft = new Set<number>()
  for (let d = 0; d < draftLines.length; d += 1) if (!settled.draft.has(d) && !draftToEdited.has(d)) unpairedDraft.add(d)
  const unpairedEdited = new Set<number>()
  for (let e = 0; e < editedLines.length; e += 1) if (!settled.edited.has(e) && !linePairs.has(e)) unpairedEdited.add(e)
  // A paired line that gained a value of this kind, or a draft line that lost one, has its own values changed: a
  // value gone beside it is a difference to show. Only a plain split or join move (one side's values all standing
  // on the other) is hidden.
  const kindCountsOf = (at: Map<number, Occurrence[]>, line: number | undefined, kind: string): Map<string, number> => {
    const counts = new Map<string, number>()
    for (const other of line === undefined ? [] : at.get(line) ?? []) {
      if (other.kind !== kind) continue
      const key = tagOf(other)
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    return counts
  }
  const within = (part: Map<string, number>, whole: Map<string, number>): boolean => {
    for (const [key, count] of part) if ((whole.get(key) ?? 0) < count) return false
    return true
  }
  const movedInSplitOrJoin = (one: Occurrence, change: 'gone' | 'added'): boolean => {
    const tag = tagOf(one)
    const near = (at: number, size: number): number[] => [at - 1, at + 1].filter((n) => n >= 0 && n < size)
    const tagCount = (at: Map<number, Occurrence[]>, line: number | undefined): number => kindCountsOf(at, line, one.kind).get(tag) ?? 0
    const pairPure = (draftLine: number | undefined, editedLine: number | undefined, fromEdited: boolean): boolean => {
      if (draftLine === undefined || editedLine === undefined) return false
      const draftKinds = kindCountsOf(draftAt, draftLine, one.kind)
      const editedKinds = kindCountsOf(editedAt, editedLine, one.kind)
      return fromEdited ? within(editedKinds, draftKinds) : within(draftKinds, editedKinds)
    }
    if (change === 'gone') {
      if (unpairedDraft.has(one.line)) {
        for (let e = 0; e < editedLines.length; e += 1) {
          const d = linePairs.get(e)
          if (d === undefined || Math.abs(d - one.line) > 1) continue
          if (editedTags.get(e)?.has(tag) && pairPure(d, e, false)
            && tagCount(editedAt, e) > tagCount(draftAt, d)) return true
        }
        return false
      }
      const e0 = draftToEdited.get(one.line)
      if (e0 === undefined) return false
      for (const e of near(e0, editedLines.length)) {
        if (!unpairedEdited.has(e)) continue
        if (editedTags.get(e)?.has(tag) && pairPure(one.line, e0, true)
          && tagCount(draftAt, one.line) > tagCount(editedAt, e0)) return true
      }
      return false
    }
    if (unpairedEdited.has(one.line)) {
      for (const e of near(one.line, editedLines.length)) {
        const d = linePairs.get(e)
        if (d === undefined) continue
        if (draftTags.get(d)?.has(tag) && tagCount(draftAt, d) > tagCount(editedAt, e)) return true
      }
      return false
    }
    const d0 = draftPartnerOf(one.line)
    if (d0 === undefined) return false
    for (const d of near(d0, draftLines.length)) {
      if (!unpairedDraft.has(d)) continue
      if (draftTags.get(d)?.has(tag) && tagCount(editedAt, one.line) > tagCount(draftAt, d0)) return true
    }
    return false
  }
  const findings: FinalWordFinding[] = []
  const emit = (one: Occurrence, change: 'gone' | 'added'): void => {
    if (movedInSplitOrJoin(one, change)) return
    if (one.kind === 'amount' || one.kind === 'number') {
      const pair = change === 'gone' ? draftToEdited.get(one.line) : one.line
      const relation = pair === undefined ? undefined : numberPairs.get(pair)
      // The same numbers in the same order stay silent; the pair is still known for a fallback under the new rule.
      if (relation !== undefined && relation.same && relation.bothMoney) return
    }
    if (change === 'gone') {
      if (goneFromFilledBlank(one)) return
      if (one.kind === 'amount' || one.kind === 'number') {
        const pair = draftToEdited.get(one.line)
        if (pair !== undefined) foundValuePairs.add(pair)
      }
      findings.push({ kind: one.kind, change, words: one.words, line: one.text, elsewhere: inEditedKeys.has(tagOf(one)) })
      return
    }
    if (finishingContext(one) || fillsBlank(one)) return
    if (one.kind === 'amount' || one.kind === 'number') foundValuePairs.add(one.line)
    findings.push({ kind: one.kind, change, words: one.words, line: one.text, elsewhere: inDraftKeys.has(tagOf(one)) })
  }
  const ofKinds = (list: readonly Occurrence[]): Occurrence[] => list.filter((one) => kindSet.has(one.kind))
  const emitted = new Set<number>()
  for (let d = 0; d < draftLines.length; d += 1) {
    if (settled.draft.has(d)) continue
    const mine = ofKinds(draftAt.get(d) ?? [])
    const e = draftToEdited.get(d)
    if (e === undefined) {
      for (const one of inPosOrder(mine)) emit(one, 'gone')
      continue
    }
    emitted.add(e)
    const theirsAll = ofKinds(editedAt.get(e) ?? [])
    for (const kind of kinds) {
      const mineK = inPosOrder(mine.filter((one) => one.kind === kind))
      const theirK = inPosOrder(theirsAll.filter((one) => one.kind === kind))
      const delta = deltaOf(mineK, theirK)
      for (const one of delta.gone) emit(one, 'gone')
      for (const one of delta.added) emit(one, 'added')
      // The same values in another order on the same pair of lines: every changed place is listed.
      if (mineK.length !== theirK.length || mineK.length < 2) continue
      if (delta.gone.length > 0 || delta.added.length > 0) continue
      if (mineK.every((one, at) => one.key === theirK[at]!.key)) continue
      for (let at = 0; at < mineK.length; at += 1) {
        if (mineK[at]!.key !== theirK[at]!.key) { emit(mineK[at]!, 'gone'); emit(theirK[at]!, 'added') }
      }
    }
  }
  for (let e = 0; e < editedLines.length; e += 1) {
    if (settled.edited.has(e) || emitted.has(e)) continue
    for (const one of inPosOrder(ofKinds(editedAt.get(e) ?? []))) emit(one, 'added')
  }
  // A sentence whose numbers differ in the new rule's plain reading, when no amount or number was listed for it.
  for (const [e, relation] of numberPairs) {
    if (relation.diffs.length === 0 || !relation.anyMoney || foundValuePairs.has(e) || !kindSet.has('amount')) continue
    const d = draftPartnerOf(e)
    const draftLine = d === undefined ? undefined : draftLines[d]
    const editedLine = editedLines[e]
    if (!draftLine || !editedLine) continue
    const wordsOf = (text: string): Set<string> => new Set((text.match(/[\p{L}\p{M}]+/gu) ?? []).map((word) => word.toLowerCase()))
    const mineWords = wordsOf(draftLine.display)
    const theirWords = wordsOf(editedLine.display)
    let common = 0
    for (const word of mineWords) if (theirWords.has(word)) common += 1
    const smaller = Math.min(mineWords.size, theirWords.size)
    if (smaller === 0 || common * 2 < Math.max(mineWords.size, theirWords.size)) continue
    const occurrences = (at: Map<number, Occurrence[]>, line: number): Occurrence[] => at.get(line) ?? []
    for (const diff of relation.diffs) {
      const matches = (one: Occurrence, text: string): boolean => one.words.includes(text) || text.includes(one.words)
      if (diff.gone !== '' && !occurrences(draftAt, d as number).some((one) => goneFromFilledBlank(one) && matches(one, diff.gone))) {
        findings.push({ kind: 'amount', change: 'gone', words: diff.gone, line: draftLine.display, elsewhere: false })
      }
      if (diff.added !== '' && !occurrences(editedAt, e).some((one) => fillsBlank(one) && matches(one, diff.added))) {
        findings.push({ kind: 'amount', change: 'added', words: diff.added, line: editedLine.display, elsewhere: false })
      }
    }
  }
  return findings
}

// A leftover name code in the finished file, each place its own finding, read in the order of the text. A code that
// already stands in the draft is not reported.
const nameCodeFindings = (lines: readonly ReadLine[], draft: readonly ReadLine[]): FinalWordFinding[] => {
  const found: FinalWordFinding[] = []
  const inDraft = new Set<string>()
  for (const line of draft) for (const hit of line.display.matchAll(NAME_CODE)) inDraft.add(hit[0].trim())
  for (const line of lines) {
    const seen = new Set<string>()
    for (const hit of line.display.matchAll(NAME_CODE)) {
      const words = hit[0].trim()
      if (words === '' || seen.has(words) || inDraft.has(words)) continue
      seen.add(words)
      found.push({ kind: 'namecode', change: 'added', words, line: line.display, elsewhere: false })
    }
  }
  return found
}

// An ellipsis of three dots is a blank unless it stands inside a quotation or behind a speech verb.
const quoteCount = (text: string, open = false): number => {
  // A paragraph that opens with a quote mark inside an open quotation does not open a second one.
  const plain = open ? text.replace(/^\s*(?:“|"(?=[\p{L}\p{N}]))/u, '') : text
  let count = 0
  for (const mark of plain.matchAll(/["“”]/gu)) {
    const at = mark.index ?? 0
    // An inch mark behind a figure ("6\"", "12 \" thick", "5' 6\"") is no quotation mark. Inside a quotation the mark
    // closes it, and a mark with a word right behind it opens one: 'Section 5 "reads ..."'.
    if (mark[0] === '"' && ((open ? 1 : 0) + count) % 2 === 0 && /[0-9\u0966-\u096F]\s*$/u.test(plain.slice(Math.max(0, at - 8), at))
      && !/^[\p{L}\p{N}.…]/u.test(plain.slice(at + 1))) continue
    count += 1
  }
  return count
}

// Single marks are read inside one line only, and only as a pair: one that opens before a word and one that closes after
// it. An apostrophe ("the petitioners' land", "in the summer of '29") opens nothing.
const inSingleQuotes = (line: string, at: number): boolean => {
  let opened = -1
  for (const mark of line.matchAll(/['‘’]/gu)) {
    const place = mark.index ?? 0
    const before = line.slice(0, place)
    const after = line.slice(place + 1)
    if (opened === -1) {
      if (place > at) return false
      if (/(?:^|[\s([,:;"“—–-])$/u.test(before) && /^[\p{L}\p{N}.…]/u.test(after) && !/^\d\d(?!\d)/.test(after)) opened = place
    } else if (/[^\s]$/u.test(before) && !/^[\p{L}\p{N}]/u.test(after)) {
      if (opened < at && at < place) return true
      opened = -1
    }
  }
  return false
}

const leavesQuoteOpen = (line: string, open: boolean): boolean =>
  ((open ? 1 : 0) + quoteCount(line, open)) % 2 === 1

// A heading of the paper, where an open quotation ends at the latest.
const isHeadingLine = (line: string): boolean => {
  const text = line.trim()
  if (text === '' || isNumberedParagraph(text)) return false
  if (/^(?:verification|prayer|synopsis|grounds|facts|contents?|affidavit|सत्यापन|प्रार्थना|आधार|संक्षिप्त\s+विवरण)\b/iu.test(text)) return true
  // Capitals alone are a heading; a short one ("IPC") is an abbreviation on a line of its own.
  return /(?:[A-Z][^A-Z]*){5}/.test(text) && !/[a-z]/.test(text)
}

const isQuotedEllipsis = (line: string, at: number, end: number, openAtStart = false): boolean => {
  const hit = line.slice(at, end)
  if (!/^(?:\.(?:\s*\.){2,}|…)$/u.test(hit)) return false
  const before = line.slice(0, at)
  const quotes = (openAtStart ? 1 : 0) + quoteCount(before, openAtStart)
  if (quotes % 2 === 1 || inSingleQuotes(line, at)) return true
  const window = line.slice(Math.max(0, at - 40), at)
  return /\b(?:said|says|stated|states|observed|observes|noted|notes|held|holds|read|reads|remarked|replied|asked)\b\s*,?\s*(?::|["“”])[^.;]{0,20}$/iu.test(window)
}

const blanksIn = (line: string, quoteOpen = false): FinalWordFinding[] => {
  if ((SIGNS_ONLY.test(line) && !SHORT_DASH.test(line)) || SIDE_LEADER.test(line)) return []
  if (isFilledSigningLine(line)) return []
  const hits = [...line.matchAll(BLANK)]
  // A signing line only: "Place: ____ Date: ____", "Signature ____", "Advocate for the Petitioner ________" and the
  // same in Hindi. A blank behind any other label ("Sum claimed: ______") is reported, and so is a leading blank
  // with no label before it.
  let prev = 0
  let labelled = hits.length > 0
  let labelledLabels = 0
  const labelOk = (chunk: string, leading = false): boolean => {
    const text = chunk.trim().replace(/[:.-]+$/u, '').trim()
    if (text === '') return !leading
    // Digits alone are a paragraph or item number, not a signing label.
    if (/^[0-9\u0966-\u096F]+$/u.test(text)) return false
    if (isSigningChunk(text)) { labelledLabels += 1; return true }
    return false
  }
  const labelledHit: boolean[] = []
  for (const hit of hits) {
    const at = hit.index ?? 0
    const ok = labelOk(line.slice(prev, at), prev === 0)
    labelledHit.push(ok)
    if (!ok) labelled = false
    prev = at + hit[0].length
  }
  if (labelled && !labelOk(line.slice(prev))) labelled = false
  if (labelled && labelledLabels > 0 && !isNumberedParagraph(line)) return []
  return hits
    .map((hit, at) => ({ hit, labelled: labelledHit[at] ?? false }))
    // Dot leaders of an index: dots followed only by a page number at the end of the line.
    .filter(({ hit }) => !(/^[.…]/u.test(hit[0]) && DOT_LEADER_TAIL.test(line.slice((hit.index ?? 0) + hit[0].length))))
    .filter(({ hit }) => !isQuotedEllipsis(line, hit.index ?? 0, (hit.index ?? 0) + hit[0].length, quoteOpen))
    .map(({ hit }) => ({ kind: 'blank', words: hit[0], line }))
}

// Sentence bounds of one line, found once per line so a long line with many references is read in one pass.
interface LineScan {
  safe: string
  citations: { start: number; end: number }[]
  stops: number[]
  memo: Map<string, SentenceFlags>
}
interface SentenceFlags {
  ownSentence: boolean
  ownPointing: boolean
  aboveEn: boolean
  aboveHi: boolean
}

const scanLine = (safe: string): LineScan => {
  const stops: number[] = []
  for (let i = 0; i < safe.length; i += 1) {
    const ch = safe[i] as string
    if (ch === '।' || ch === '?' || ch === '!' || (ch === '.' && (i + 1 >= safe.length || /\s/.test(safe[i + 1] as string)))) stops.push(i)
  }
  return { safe, citations: findCitations(safe), stops, memo: new Map() }
}

// The sentence that holds a span of the text, cut at a full stop, danda, question or exclamation mark.
const sentenceAround = (scan: LineScan, at: number, end: number): Span => {
  const { stops, safe } = scan
  let low = 0
  let high = stops.length
  while (low < high) {
    const mid = (low + high) >> 1
    if ((stops[mid] as number) < at) low = mid + 1
    else high = mid
  }
  const start = low > 0 ? (stops[low - 1] as number) + 1 : 0
  let low2 = 0
  let high2 = stops.length
  while (low2 < high2) {
    const mid = (low2 + high2) >> 1
    if ((stops[mid] as number) < end) low2 = mid + 1
    else high2 = mid
  }
  const stop = low2 < stops.length ? (stops[low2] as number) : safe.length
  return { at: start, end: stop }
}

const sentenceFlags = (scan: LineScan, bounds: Span): SentenceFlags => {
  const key = `${bounds.at}:${bounds.end}`
  let flags = scan.memo.get(key)
  if (!flags) {
    const sentence = scan.safe.slice(bounds.at, bounds.end)
    const ownPointing = OWN_POINTING.test(sentence)
    flags = {
      ownSentence: OWN_SENTENCE.test(sentence),
      ownPointing,
      aboveEn: ownPointing && ABOVE_PAPER_EN.test(sentence),
      aboveHi: ownPointing && ABOVE_PAPER_HI.test(sentence),
    }
    scan.memo.set(key, flags)
  }
  return flags
}

// A pointing word standing right after the paragraph number points back to this paper's own paragraph.
const IMMEDIATE_POINTING = /^\s*(?:as\s+)?(?:above|aforesaid|aforementioned|herein|hereunder|heretofore)\b|^\s*(?:ऊपर|उपर्युक्त|पूर्वोक्त)/iu
// A reply answers the other side's paragraphs one by one: "in reply to para 20", "the contents of para 25 are denied",
// "पैरा 12 के कथन असत्य हैं". Those numbers are the other paper's. A sentence that only repeats a paragraph ("the facts
// stated in para 9 are reiterated") may mean this paper's own, so it is still checked.
const REPLY_TO = /\b(?:reply|response|answer)\s+to\s+(?:the\s+(?:contents?|averments?|allegations?)\s+(?:of|in)\s+)?(?:the\s+)?$/iu
const CONTENTS_OF = /\b(?:(?:contents?|averments?|allegations?|facts?)\s+(?:(?:made|contained|set\s+out|stated|mentioned|given|alleged|averred)\s+)?(?:of|in)|what\s+(?:is|are)\s+(?:stated|said|alleged|averred|mentioned)\s+in)\s+(?:the\s+)?$/iu
const DENIED = /^\s*(?:is|are)\s+(?:\S+\s+){0,3}?(?:denied|admitted|disputed|wrong|false|incorrect)\b/iu
// A bare denial that ends the sentence: "Para 12 is denied." It answers the other side's paper, with no more words.
const bareDenial = (after: string): boolean => {
  const hit = DENIED.exec(after)
  return hit !== null && /^[\s.,;:!?]*$/.test(after.slice(hit[0].length))
}
const DENIED_HI = /^\s*के\s+(?:\S+\s+){0,2}?(?:कथन|कथनों|तथ्य|अभिकथन)\s+(?:\S+\s+){0,3}?(?:असत्य|अस्वीकार|स्वीकार|गलत|ग़लत|इनकार|इंकार)(?![\p{L}\p{M}])/u
const POINTS_HERE = /\b(?:hereinabove|hereinbefore|hereof|herein|supra|above|aforesaid|aforementioned|preceding|foregoing)\b|(?:पूर्व|उपरोक्त|उपर्युक्त|ऊपर)(?![\p{L}\p{M}])/iu
const isAnswered = (safe: string, at: number, end: number, draftKind: string | null): boolean => {
  if (draftKind === null || !REPLY_KINDS.has(draftKind)) return false
  const before = safe.slice(Math.max(0, at - 70), at)
  const after = safe.slice(end).replace(/^\s*\([\p{L}\p{M}]{1,2}\)/u, '')
  if (/^\s+of\s/iu.test(after) || POINTS_HERE.test(after.slice(0, 30)) || POINTS_HERE.test(before.slice(-20))) return false
  // A bare denial names the other paper only when no paper is named before the reference: "the reply at para 99"
  // is the reply's own paragraph even in a reply.
  const paperBefore = OWN_PAPER.test(before) || OWN_PAPER_EN.test(before) || ADJACENT_BEFORE.test(before)
    || BEFORE_PAPER_EN.test(before) || BEFORE_JUDGMENT.test(before)
  return REPLY_TO.test(before) || (CONTENTS_OF.test(before) && DENIED.test(after)) || (bareDenial(after) && !paperBefore)
    || DENIED_HI.test(after)
}
// The key of a Hindi paper named before the reference, or null when it is this paper's own kind.
const hiBeforeOther = (before: string, draftKind: string | null): string | null => {
  const hit = BEFORE_JUDGMENT.exec(before)
  if (!hit) return null
  const kind = HI_PAPER_KINDS[paperKey(hit[1] ?? '')]
  if (kind && (draftKind === kind || (kind === 'petition' && draftKind === null))) return null
  return hit[1] ?? null
}

// A named case before the reference ("In Ram Prasad v. Mohan, para 17", "Ram Prasad v. Mohan (supra), para 17"):
// the paragraph named there is that judgment's, not this paper's.
const NAMED_CASE_BEFORE = /[\p{L}][\p{L}\p{M}.']*(?:\s+[\p{L}][\p{L}\p{M}.']*){0,4}\s+(?:v\.?|vs\.?|versus)\s+[\p{L}][\p{L}\p{M}.']*(?:\s+[\p{L}][\p{L}\p{M}.']*){0,5}\s*(?:\(\s*supra\s*\))?,?\s*$/iu
// A pointing word right after the reference ("In Ram v. Mohan, para 1 above is correct") makes it this paper's own.
const OWN_POINTING_AFTER = /^[,\s]*(?:(?:above|below|herein|hereinabove|hereinbefore|hereof|aforesaid|aforementioned)\b|of\s+(?:this|the\s+(?:present|instant))\s+(?:petition|plaint|application|affidavit|appeal|reply|rejoinder|memorandum|counter)\b|(?:ऊपर|उपर्युक्त|पूर्वोक्त|उपरोक्त)(?![\p{L}\p{M}])|(?:इस|इसी|वर्तमान|प्रस्तुत)\s+(?:\S+\s+){0,2}(?:याचिका|अर्जी|दस्तावेज़|दस्तावेज|शपथपत्र|कथन|पत्र)\s*(?:के|की|का|में))/iu

// Whether a paragraph reference belongs to this paper ('own'), to a cited judgment or another paper ('other'),
// or the sentence leaves it open ('open').
const standingOf = (scan: LineScan, at: number, end: number, draftKind: string | null = null): 'own' | 'other' | 'open' => {
  const safe = scan.safe
  const after = safe.slice(end)
  if (afterOtherPaperKeyEn(after, draftKind) || afterOtherPaperKeyHi(after)) return 'other'
  const bounds = sentenceAround(scan, at, end)
  const flags = sentenceFlags(scan, bounds)
  const before = safe.slice(Math.max(0, at - 70), at)
  const ownBefore = OWN_PAPER.test(before) || OWN_PAPER_EN.test(before)
  if (!ownBefore && (hiBeforeOther(before, draftKind) !== null || beforeOtherPaperKeyEn(before, safe.slice(bounds.at, at), draftKind, after))) return 'other'
  if (!ownBefore && isAnswered(safe, at, end, draftKind)) return 'other'
  if (!ownBefore && NAMED_CASE_BEFORE.test(before) && !OWN_POINTING_AFTER.test(after)) return 'other'
  if (flags.ownSentence) return 'own'
  const citations = scan.citations
  const prior = citations.filter((cite) => cite.start >= bounds.at && cite.end <= at)
  const closest = prior[prior.length - 1]
  const gap = closest ? safe.slice(closest.end, at) : ''
  // A paragraph named behind a law report citation is that judgment's, even beside aforesaid or ऊपर.
  if (flags.ownPointing) {
    if (IMMEDIATE_POINTING.test(after.slice(0, 24)) || POINTING_BEFORE.test(before)) return 'own'
    if (!closest) return flags.aboveEn || flags.aboveHi ? 'other' : 'own'
    if (CITE_BEHIND.test(gap)) return 'other'
  }
  const nextCite = citations.find((cite) => cite.start >= end && cite.end <= bounds.end)
  if (nextCite && /^\s*(?:of|in|from|at|के|की|का|में)?\s*$/iu.test(safe.slice(end, nextCite.start))) return 'other'
  if (closest) {
    if (CITE_GAP.test(gap) || ATTR_CUE.test(gap) || ATTR_CUE.test(safe.slice(bounds.at, at))) return 'other'
    return 'open'
  }
  return 'own'
}

// The key of the other paper a paragraph reference belongs to, as found by standingOf.
const otherPaperKey = (scan: LineScan, at: number, end: number, draftKind: string | null = null): string | null => {
  const safe = scan.safe
  const after = safe.slice(end)
  const afterKey = afterOtherPaperKeyEn(after, draftKind) ?? afterOtherPaperKeyHi(after)
  if (afterKey) return afterKey
  const bounds = sentenceAround(scan, at, end)
  const before = safe.slice(Math.max(0, at - 70), at)
  if (OWN_PAPER.test(before) || OWN_PAPER_EN.test(before)) return null
  const beforeHi = hiBeforeOther(before, draftKind)
  if (beforeHi) return beforeHi
  return beforeOtherPaperKeyEn(before, safe.slice(bounds.at, at), draftKind, after)
}

interface OtherReferencePool {
  papers: Set<string>
  seen: Set<string>
}

// A reply may call the other paper's paragraph अनुच्छेद. The word also names an article of the Constitution, so these are
// only compared between the two texts and never looked for among this paper's own paragraphs.
const ARTICLE = /(?<![\p{L}\p{M}])अनुच्छेद\s*(?:(?:संख्या|सं\.?|क्रमांक)\s*)?[0-9\u0966-\u096F]+(?:\s*(?:,|&|-|–|(?<=\s)(?:और|एवं|तथा|व|से)(?=\s))\s*[0-9\u0966-\u096F]+)*/gu
const OF_CONSTITUTION = /^\s*(?:(?:के|का)\s+(?:अधीन|अंतर्गत|अन्तर्गत|तहत|अनुसार|उल्लंघन|हनन|अतिक्रमण)|(?:of\s+)?(?:भारत\S*\s+के\s+)?संविधान)/u
// Words that most answers share, so they say nothing about which old line a changed line was.
const SET_WORDS = new Set(('that the of in to is are be as it and or for not a an by on was were contents content para paras paragraph paragraphs reply '
  + 'denied deny stated submitted wrong false wholly यह कि के की का को में से है हैं था थे कथन पैरा प्रस्तर अनुच्छेद असत्य अस्वीकार स्वीकार गलत तथा एवं और नहीं').split(' '))
const contentWords = (text: string): Set<string> =>
  new Set((text.toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? []).filter((word) => word.length > 1 && !SET_WORDS.has(word)).map((word) => word.slice(0, 6)))

// Which draft line each edited line was: a line untouched at its own number, then the same wording apart from numbers first, then the best shared content words,
// with the place between the lines already paired deciding ties. A new line has none.
const pairLines = (draft: ReadLine[], edited: ReadLine[]): Map<number, number> => {
  const pairs = new Map<number, number>()
  const taken = new Set<number>()
  const pair = (e: number, d: number): void => { if (!pairs.has(e) && !taken.has(d)) { pairs.set(e, d); taken.add(d) } }
  const standing = new Map<string, number[]>()
  draft.forEach((line, d) => standing.set(line.safe, [...(standing.get(line.safe) ?? []), d]))
  edited.forEach((line, e) => {
    if ((line.safe.match(/[\p{L}\p{M}]+/gu) ?? []).length === 1) return
    const d = standing.get(line.safe)?.shift()
    if (d !== undefined) pair(e, d)
  })
  const grouped = (lines: ReadLine[], done: (at: number) => boolean): Map<string, number[]> => {
    const map = new Map<string, number[]>()
    lines.forEach((line, at) => {
      if (done(at)) return
      const key = line.norm.replace(NUMBER, '#')
      const list = map.get(key)
      if (list) list.push(at)
      else map.set(key, [at])
    })
    return map
  }
  const old = grouped(draft, (d) => taken.has(d))
  for (const [key, mine] of grouped(edited, (e) => pairs.has(e))) {
    const theirs = old.get(key) ?? []
    if (theirs.length === mine.length) mine.forEach((e, at) => pair(e, theirs[at] as number))
    else {
      const same = new Map<string, number[]>()
      for (const d of theirs) same.set((draft[d] as ReadLine).norm, [...(same.get((draft[d] as ReadLine).norm) ?? []), d])
      for (const e of mine) { const d = same.get((edited[e] as ReadLine).norm)?.shift(); if (d !== undefined) pair(e, d) }
    }
  }
  const words = draft.map((line, d) => (taken.has(d) ? new Set<string>() : contentWords(line.norm)))
  const index = new Map<string, number[]>()
  words.forEach((set, d) => { for (const word of set) { const list = index.get(word); if (list) list.push(d); else index.set(word, [d]) } })
  const next: number[] = []
  for (let e = edited.length - 1, after = draft.length; e >= 0; e -= 1) { next[e] = after; after = pairs.get(e) ?? after }
  const options: { e: number; d: number; rank: number; stray: number; inGap: number; far: number }[] = []
  const refers = (line: ReadLine): boolean => /para|पैरा|प्रस्तर|अनुच्छेद/iu.test(line.safe)
  const numbers = (line: ReadLine): string[] => asAscii(line.norm).match(/\d+/g) ?? []
  for (let e = 0, last = -1, since = 1; e < edited.length; e += 1, since += 1) {
    const anchor = pairs.get(e)
    if (anchor !== undefined) { last = anchor; since = 0; continue }
    const mine = contentWords((edited[e] as ReadLine).norm)
    const near = new Set<number>()
    for (let d = last + 1; d < (next[e] as number) && d <= last + 50; d += 1) if (!taken.has(d)) near.add(d)
    for (const word of mine) { const list = index.get(word); if (list && list.length <= 50) for (const d of list) near.add(d) }
    for (const d of near) {
      const theirs = words[d] as Set<string>
      let common = 0
      for (const word of mine) if (theirs.has(word)) common += 1
      const score = common === 0 ? 0 : (2 * common) / (mine.size + theirs.size)
      const inGap = d > last && d < (next[e] as number) ? 1 : 0
      const mineRefers = refers(edited[e] as ReadLine)
      const theirsRefers = refers(draft[d] as ReadLine)
      // When the wording ties or nearly ties, the old line with the same kind of content and the same number wins.
      const theirNumbers = numbers(draft[d] as ReadLine)
      const rank = score + (mineRefers === theirsRefers ? 0.2 : 0) + (numbers(edited[e] as ReadLine).some((n) => theirNumbers.includes(n)) ? 0.1 : 0)
      // An old line with a reference goes to the half of a split line that still has one.
      const stray = theirsRefers && !mineRefers ? 1 : 0
      if (inGap || score >= 0.3) options.push({ e, d, rank, stray, inGap, far: Math.abs(d - last - since) })
    }
  }
  options.sort((a, b) => a.stray - b.stray || b.rank - a.rank || b.inGap - a.inGap || a.far - b.far)
  for (const one of options) pair(one.e, one.d)
  return pairs
}

// Words before or after a number that make it this paper's own paragraph: "for the reasons given in para 10".
const OWN_CUE = /\b(?:stated|submitted|given|mentioned|explained|set\s+out|discussed|detailed|narrated|shown|reasons?)\b[^.;]{0,30}\b(?:in|at)\s+$/iu
const OWN_CUE_HI = /^\s*में\s+(?:\S+\s+){0,2}?(?:दिए|दिये|दिया|कहा|बताए|बताया|वर्णित|उल्लिखित|स्पष्ट|कथित)(?![\p{L}\p{M}])/u
// ... unless the line answers what is stated there: "the facts stated in para 12 are denied", "in reply to ...".
const ANSWERS_IT = /\b(?:denied|disputed|admitted|incorrect|false|wrong|untrue|baseless|misconceived|misleading|matters?\s+of\s+record)\b|असत्य|अस्वीकार|स्वीकार|इनकार|इन्कार|गलत|ग़लत|मिथ्या|निराधार|खंडन|खण्डन|अभिलेख/iu
const REPLYING_TO = /\b(?:reply|response|answer)\s+to\b[^.;]*$/iu
// The other side's paragraph is not a paragraph of a judgment or an order that the line cites.
const CITED_BEFORE = /(?:\b(?:judge?ment|order|award|decree|report)\b|\b(?:v|vs|versus)\.?\s|\b(?:AIR|SCC|SCR|ILR|LJ|MANU)\b)[^.;]{0,25}$/iu
const CITED_AFTER = /^\s+of\s+(?!(?:the\s+)?(?:said\s+)?(?:writ\s+)?(?:petition|plaint|appeal|application|counter|rejoinder|affidavit))/iu

interface ParagraphRef { asked: boolean; mine: boolean; sub: string; words: string; at: number; written: number[]; numbers: number[]; answered: boolean; pointsHere: boolean }

// The paragraph references of a line with ranges widened to their numbers. "Answered" ones are the other paper's.
// A sub-paragraph list written "para 15(a) and 15(b)" reads both of its numbers.
const refsOf = (safe: string, draftKind: string | null): ParagraphRef[] => {
  interface RefHit { text: string; at: number; end: number; article: boolean; sub: string; groupAt: number; groupEnd: number }
  const items: RefHit[] = []
  const hits = [...safe.matchAll(REFERENCE)]
  const SUB_ITEM = /^\s*(?:,|&|and|और|एवं|तथा|व)\s*((?:paragraphs?|paras?|पैराग्राफ|पैरा|प्रस्तर)\.?\s*)?[0-9\u0966-\u096F]+\s*\([\p{L}\p{M}]{1,2}\)/iu
  let claimedUntil = -1
  for (let i = 0; i < hits.length; i += 1) {
    const hit = hits[i] as RegExpExecArray
    const at = hit.index ?? 0
    if (at < claimedUntil) continue
    const end = at + hit[0].length
    const firstSub = /^\s*\(([\p{L}\p{M}]{1,2})\)/u.exec(safe.slice(end))
    const group: RefHit[] = [{ text: hit[0], at, end, article: false, sub: firstSub?.[1] ?? '', groupAt: at, groupEnd: end }]
    if (firstSub) {
      let cursor = end + firstSub[0].length
      let groupEnd = cursor
      let next = i + 1
      for (;;) {
        const extra = SUB_ITEM.exec(safe.slice(cursor))
        if (!extra) break
        const finish = cursor + extra[0].lastIndexOf(')') + 1
        const sub = /\(([\p{L}\p{M}]{1,2})\)/u.exec(extra[0])?.[1] ?? ''
        if (extra[1] !== undefined) {
          // A sub-paragraph with the stem repeated ("and para 15(b)") is a reference match of its own: read it once,
          // in this group, rather than as a second reference beside its list.
          const stemAt = cursor + extra[0].indexOf(extra[1])
          while (next < hits.length && ((hits[next] as RegExpExecArray).index ?? 0) < stemAt) next += 1
          const own = hits[next]
          if (own === undefined || (own.index ?? 0) > finish) break
          const ownAt = own.index ?? 0
          group.push({ text: own[0], at: ownAt, end: ownAt + own[0].length, article: false, sub, groupAt: at, groupEnd: 0 })
          next += 1
        } else {
          const start = extra[0].search(/[0-9\u0966-\u096F]/u)
          group.push({ text: extra[0].slice(start, finish - cursor), at: cursor + start, end: finish, article: false, sub, groupAt: at, groupEnd: 0 })
        }
        cursor = finish
        groupEnd = cursor
      }
      for (const one of group) one.groupEnd = groupEnd
      claimedUntil = groupEnd
    }
    items.push(...group)
  }
  for (const hit of safe.matchAll(ARTICLE)) {
    const at = hit.index ?? 0
    items.push({ text: hit[0], at, end: at + hit[0].length, article: true, sub: '', groupAt: at, groupEnd: at + hit[0].length })
  }
  if (items.length === 0) return []
  items.sort((a, b) => a.at - b.at)
  const scan = scanLine(safe)
  return items.flatMap((item) => {
    const { at, end, article } = item
    const answered = isAnswered(safe, item.groupAt, item.groupEnd, draftKind)
    if (article && !answered && OF_CONSTITUTION.test(safe.slice(end))) return []
    const written = (item.text.match(NUMBER) ?? []).map((digits) => Number(asAscii(digits)))
    const numbers = [...written]
    for (const range of asAscii(item.text).matchAll(RANGE_STEP)) {
      for (let n = Number(range[1]) + 1; n < Number(range[2]) && n < Number(range[1]) + 200; n += 1) numbers.push(n)
    }
    const pointsHere = POINTS_HERE.test(safe.slice(end, end + 30)) || POINTS_HERE.test(safe.slice(Math.max(0, at - 20), at))
    const other = answered || (!article && standingOf(scan, at, end, draftKind) === 'other')
    const before = safe.slice(Math.max(0, at - 70), at)
    const answersIt = ANSWERS_IT.test(/^[^.;।]*/u.exec(safe.slice(end))?.[0] ?? '') || REPLYING_TO.test(before)
    const mine = !other && (pointsHere || (!answersIt && (OWN_CUE.test(before) || OWN_CUE_HI.test(safe.slice(end)))))
    // A paragraph of a cited judgment or order is neither asked nor answered: it is no paragraph of the other side.
    // A cited judgment near the reference is a judgment or law report word, "v.", or a citation the reader knows.
    const citesBefore = CITED_BEFORE.test(before) || scan.citations.some((cite) => cite.end <= at && at - cite.end <= 25
      && !/[.;।]/u.test(safe.slice(cite.end, at)))
    const cited = CITED_AFTER.test(safe.slice(end)) || citesBefore || /(?:निर्णय|आदेश|रिपोर्ट)\s+के\s+$/u.test(before)
    const answeredOther = other && !cited
    return [{ asked: answeredOther, mine, sub: item.sub, words: item.text, at, written, numbers, pointsHere, answered: answeredOther }]
  })
}

interface LineAnswers { changed: FinalWordFinding[]; kept: Set<number> }

// For each edited line of a reply: the references whose answered number changed from the old line, and those that keep
// an answered number however the line was reworded, joined or split.
const compareAnswers = (draft: ReadLine[], edited: ReadLine[], draftKind: string, renumber: Map<number, number>, pairs: Map<number, number>): LineAnswers[] => {
  const before = draft.map((line) => refsOf(line.safe, draftKind))
  const all = before.flat()
  const answeredAnywhere = new Set(all.filter((ref) => ref.answered).flatMap((ref) => ref.numbers))
  const own = new Set(all.filter((ref) => !ref.answered).flatMap((ref) => ref.numbers))
  const paired = new Set(pairs.values())
  const loose = new Set(before.filter((_, d) => !paired.has(d)).flat().flatMap((ref) => ref.numbers))
  const after = edited.map((line) => refsOf(line.safe, draftKind))
  const results = edited.map((line, e) => {
    const refs = after[e] as ParagraphRef[]
    const partner = pairs.get(e)
    const old = partner === undefined ? [] : (before[partner] as ParagraphRef[])
    const was = new Set(old.flatMap((ref) => ref.numbers))
    const now = new Set(refs.flatMap((ref) => ref.numbers))
    const joined = [...was].every((n) => now.has(n)) && [...now].every((n) => was.has(n) || loose.has(n))
    const wasAnswered = old.some((ref) => ref.answered)
    const answers: LineAnswers = { changed: [], kept: new Set() }
    const renumbered = (ref: ParagraphRef, from: number, to: number | undefined): boolean => !ref.answered && renumber.get(from) === to
    // A number added beside the old ones is no change: one of the line's old numbers has to be gone from it.
    const still = new Set(refs.flatMap((ref) => ref.written))
    const left = old.some((ref) => ref.written.some((n) => !still.has(n) && ![...still].some((m) => renumbered(ref, n, m))))
    for (const ref of refs) {
      // A number put into the answered list itself is a change even though the old ones stay.
      const grown = ref.answered && ref.written.some((n) => was.has(n)) && ref.written.some((n) => !was.has(n))
      const moved = (left || grown) && !joined && ref.numbers.some((n) => !was.has(n) && (wasAnswered || ref.answered || answeredAnywhere.has(n))
        && !(!ref.answered && old.some((one) => one.numbers.some((m) => renumbered(one, m, n)))))
      const same = old.filter((one) => one.written.join() === ref.written.join())
      const relettered = ref.sub !== '' && same.length > 0 && same.every((one) => one.sub !== '' && one.sub !== ref.sub)
      if (moved || relettered) answers.changed.push({ kind: 'reference', words: ref.words, line: line.display })
      else if (!ref.pointsHere && !ref.mine && ref.numbers.every((n) => (partner === undefined ? answeredAnywhere.has(n) && !own.has(n)
        : old.some((one) => one.answered && one.numbers.includes(n)) || (joined && loose.has(n) && answeredAnywhere.has(n))))) answers.kept.add(ref.at)
    }
    return answers
  })
  // A paragraph that no line answers any more may be read as admitted: the line it left is named. A deleted line is not,
  // as removed paragraphs are not compared.
  const still = new Set(after.flat().filter((ref) => !ref.mine).flatMap((ref) => ref.numbers))
  const editedAt = new Map([...pairs].map(([e, d]) => [d, e]))
  before.forEach((old, d) => {
    const gone = old.find((ref) => ref.asked && ref.numbers.some((n) => !still.has(n)))
    if (!gone) return
    const list = new Set(old.filter((ref) => ref.asked).flatMap((ref) => ref.numbers))
    const holds = (e: number): boolean => (after[e] as ParagraphRef[]).some((ref) => !ref.mine && ref.numbers.some((n) => list.has(n)))
    const pieces = edited.map((_, e) => e).filter((e) => !pairs.has(e) && holds(e))
    const e = editedAt.get(d)
    // The partner is the line it left when it still names a paragraph or still says what the old line said.
    const words = contentWords((draft[d] as ReadLine).norm)
    const partner = e !== undefined && ((after[e] as ParagraphRef[]).some((ref) => !ref.mine)
      || [...contentWords((edited[e] as ReadLine).norm)].filter((word) => words.has(word)).length * 2 >= Math.max(1, words.size)) ? [e] : []
    // A piece of a split line that also holds a number the draft never answered is where the wrong one went.
    const wrong = pieces.filter((one) => (after[one] as ParagraphRef[]).some((ref) => ref.numbers.some((n) => !answeredAnywhere.has(n))))
    const targets = partner.length + wrong.length > 0 ? [...partner, ...wrong] : pieces.slice(0, 1)
    for (const at of targets) {
      const answers = results[at] as LineAnswers
      const named = (after[at] as ParagraphRef[]).find((ref) => !ref.mine)
      if (answers.changed.length === 0) answers.changed.push({ kind: 'reference', words: (named ?? gone).words, line: (edited[at] as ReadLine).display })
    }
  })
  return results
}

// A line that names a paragraph of this paper or of another.
const NAMES_PARAGRAPH = /para|पैरा|प्रस्तर|अनुच्छेद/iu
// A line that names this paper's own paragraph, reworded, with another number in its place. A number added beside
// the old one is no change, and a renumbered paragraph is followed through the renumbering.
const ownMovedFindings = (draft: ReadLine[], edited: ReadLine[], draftKind: string | null, renumber: Map<number, number>, pairs: Map<number, number>): FinalWordFinding[] => {
  const found: FinalWordFinding[] = []
  for (const [e, d] of pairs) {
    const oldLine = draft[d] as ReadLine
    const newLine = edited[e] as ReadLine
    if (!NAMES_PARAGRAPH.test(oldLine.safe) && !NAMES_PARAGRAPH.test(newLine.safe)) continue
    const oldOwn = refsOf(oldLine.safe, draftKind).filter((ref) => ref.mine && !ref.answered)
    if (oldOwn.length === 0) continue
    const newOwn = refsOf(newLine.safe, draftKind).filter((ref) => ref.mine && !ref.answered)
    if (newOwn.length === 0) continue
    const oldParts = oldOwn.flatMap((ref) => ref.numbers.map((n) => ({ n, sub: ref.sub.toLowerCase() })))
    const newParts = newOwn.flatMap((ref) => ref.numbers.map((n) => ({ n, sub: ref.sub.toLowerCase() })))
    const gone = oldParts.some((old) => !newParts.some((nw) => nw.n === old.n && nw.sub === old.sub)
      && !newParts.some((nw) => renumber.get(old.n) === nw.n && nw.sub === old.sub))
    if (!gone) continue
    for (const ref of newOwn) {
      const sub = ref.sub.toLowerCase()
      const added = ref.numbers.some((n) => !oldParts.some((old) => old.n === n && old.sub === sub)
        && !oldOwn.some((one) => one.sub.toLowerCase() === sub && one.numbers.some((m) => renumber.get(m) === n)))
      if (added) found.push({ kind: 'reference', words: ref.sub !== '' ? `${ref.words}(${ref.sub})` : ref.words, line: newLine.display })
    }
  }
  return found
}

interface ReferenceContext {
  draftLines: Map<string, number[][]>
  renumber: Map<number, number>
}

const refSkeleton = (norm: string): string => norm.replace(REFERENCE, '#')

const referencesIn = (safe: string, display: string, carried: Set<number>, changedOther?: OtherReferencePool, draftKind: string | null = null, context?: ReferenceContext, answers?: LineAnswers): FinalWordFinding[] => {
  const found: FinalWordFinding[] = [...(answers?.changed ?? [])]
  const hits = [...safe.matchAll(REFERENCE)]
  if (hits.length === 0) return found
  const scan = scanLine(safe)
  const own: { hit: RegExpExecArray; numbers: number[] }[] = []
  for (const hit of hits) {
    const at = hit.index ?? 0
    const end = at + hit[0].length
    // Already reported as a changed answer, or an answered paragraph that the reworded line still names.
    if (answers && (answers.kept.has(at) || answers.changed.some((one) => one.words === hit[0]))) continue
    const standing = standingOf(scan, at, end, draftKind)
    if (standing === 'other') {
      if (changedOther) {
        const paper = otherPaperKey(scan, at, end, draftKind)
        if (paper && changedOther.papers.has(paper)) {
          const numbers = (hit[0].match(NUMBER) ?? []).map((digits) => asAscii(digits)).join(',')
          const key = `${paper}\u0000${numbers}`
          if (!changedOther.seen.has(key)) found.push({ kind: 'reference', words: hit[0], line: display })
        }
      }
      continue
    }
    own.push({ hit, numbers: (hit[0].match(NUMBER) ?? []).map((digits) => Number(asAscii(digits))) })
  }
  if (own.length === 0) return found
  const lineNorm = norm(safe)
  const key = refSkeleton(lineNorm)
  const draftNums = context?.draftLines.get(key)
  const allNums = own.flatMap((one) => one.numbers)
  const explained = (n: number, draft: number[]): boolean =>
    draft.some((old) => (context?.renumber.has(old) ? context.renumber.get(old) === n : old === n))
  if (draftNums && draftNums.some((draft) => {
    if (allNums.some((n) => !carried.has(n))) return false
    if (allNums.some((n) => !explained(n, draft))) return false
    return true
  })) return found
  for (const one of own) {
    if (one.numbers.some((number) => !carried.has(number))) {
      found.push({ kind: 'reference', words: one.hit[0], line: display })
    } else if (draftNums) {
      const draft = draftNums[0] ?? []
      if (one.numbers.some((number) => !explained(number, draft))) found.push({ kind: 'reference', words: one.hit[0], line: display })
    }
  }
  return found
}

/** True when a reported paragraph reference was left open by its sentence, so the panel asks about it. */
export const referenceIsQuestion = (line: string, words: string): boolean => {
  const read = readLine(line)
  const scan = scanLine(read.safe)
  for (const hit of read.safe.matchAll(REFERENCE)) {
    const at = hit.index ?? 0
    if (hit[0] === words && standingOf(scan, at, at + hit[0].length) === 'open') return true
  }
  return false
}

const words = (line: string): string[] => [...new Set(line.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [])]

// Words that stand in more than this many edited lines are too common to point at one line, and are skipped.
const COMMON_LINES = 50

// True when fewer than three in ten draft lines stand in the edited text, by line or by most of their words.
const isUnlike = (draftNorms: string[], editedNorms: string[]): boolean => {
  if (draftNorms.length === 0) return false
  const editedSet = new Set(editedNorms)
  let stands = 0
  const rest: { line: string; at: number }[] = []
  for (let at = 0; at < draftNorms.length; at += 1) {
    const line = draftNorms[at] as string
    if (line !== '' && editedSet.has(line)) {
      stands += 1
      if (stands * 10 >= draftNorms.length * 3) return false
    } else {
      rest.push({ line, at })
    }
  }
  if (rest.length === 0) return stands * 10 < draftNorms.length * 3
  const editedAt = editedNorms.map((line) => words(line))
  const allWords = new Map<string, number[]>()
  editedAt.forEach((list, at) => {
    for (const word of list) {
      const found = allWords.get(word)
      if (found) found.push(at)
      else allWords.set(word, [at])
    }
  })
  // A word that stands on too many lines cannot pair two lines; it is dropped only when pairing large files.
  const skipCommon = editedNorms.length > 1000
  if (!skipCommon) {
    // For a file of this size the words of every edited line stay in the index, so the shared words are counted in a
    // typed array and read out as soon as one edited line shares enough of them.
    const counts = new Uint32Array(editedNorms.length)
    const touched: number[] = []
    for (const entry of rest) {
      const own = words(entry.line)
      if (own.length === 0) continue
      const need = Math.floor((own.length * 7 + 9) / 10)
      let touchedCount = 0
      let enough = false
      for (const word of own) {
        const list = allWords.get(word)
        if (!list) continue
        for (const at of list) {
          const count = (counts[at] as number) + 1
          counts[at] = count
          if (count === 1) touched[touchedCount++] = at
          if (count >= need) { enough = true; break }
        }
        if (enough) break
      }
      for (let at = 0; at < touchedCount; at += 1) counts[touched[at] as number] = 0
      if (enough) {
        stands += 1
        if (stands * 10 >= draftNorms.length * 3) return false
      }
    }
    return stands * 10 < draftNorms.length * 3
  }
  const index = new Map<string, number[]>()
  for (const [word, list] of allWords) {
    if (list.length > COMMON_LINES) continue
    index.set(word, list)
  }
  for (const entry of rest) {
    const own = words(entry.line)
    if (own.length === 0) continue
    const hits = new Map<number, number>()
    for (const word of own) {
      const list = index.get(word)
      if (!list) continue
      for (const at of list) hits.set(at, (hits.get(at) ?? 0) + 1)
    }
    let best = 0
    for (const count of hits.values()) if (count > best) best = count
    // When common words are not indexed, lines are also compared at the same place in each text.
    if (skipCommon && best * 10 < own.length * 7) {
      const span = Math.max(0, editedAt.length - 1)
      const guess = draftNorms.length <= 1 ? 0 : Math.round(entry.at * span / (draftNorms.length - 1))
      const spots = new Set([entry.at, guess, entry.at - 1, entry.at + 1, guess - 1, guess + 1])
      for (const spot of spots) {
        if (spot < 0 || spot >= editedAt.length) continue
        const theirs = new Set(editedAt[spot])
        let common = 0
        for (const word of own) if (theirs.has(word)) common += 1
        if (common > best) best = common
      }
    }
    if (best * 10 >= own.length * 7) stands += 1
  }
  return stands * 10 < draftNorms.length * 3
}

interface NumberedLine {
  number: number
  norm: string
  words: Set<string>
}

const numberedOf = (lines: ReadLine[]): NumberedLine[] => {
  const out: NumberedLine[] = []
  for (const line of lines) {
    const typed = TYPED.exec(line.safe)
    if (!typed) continue
    const tokens = (line.norm.match(/[\p{L}\p{M}]+/gu) ?? [])
      .filter((word) => word.length > 1).map((word) => word.toLowerCase())
    out.push({ number: Number(Number(asAscii(typed[1] ?? ''))), norm: line.norm, words: new Set(tokens) })
  }
  return out
}

const alikeLines = (a: NumberedLine, b: NumberedLine): boolean => {
  if (a.norm === b.norm) return true
  if (a.words.size === 0 || b.words.size === 0) return false
  let common = 0
  for (const word of a.words) if (b.words.has(word)) common += 1
  const union = a.words.size + b.words.size - common
  return common * 2 >= union
}

// Pairs the numbered paragraphs of the two texts in order, allowing inserted and removed paragraphs.
const pairNumbers = (draft: ReadLine[], edited: ReadLine[]): [number, number][] => {
  const left = numberedOf(draft)
  const right = numberedOf(edited)
  const pairs: [number, number][] = []
  let i = 0
  let j = 0
  const ahead = 8
  while (i < left.length && j < right.length) {
    const a = left[i] as NumberedLine
    const b = right[j] as NumberedLine
    if (alikeLines(a, b)) {
      pairs.push([a.number, b.number])
      i += 1
      j += 1
      continue
    }
    let nextRight = -1
    for (let k = j + 1; k < right.length && k <= j + ahead; k += 1) {
      if (alikeLines(a, right[k] as NumberedLine)) { nextRight = k; break }
    }
    if (nextRight !== -1) { j = nextRight; continue }
    let nextLeft = -1
    for (let k = i + 1; k < left.length && k <= i + ahead; k += 1) {
      if (alikeLines(left[k] as NumberedLine, b)) { nextLeft = k; break }
    }
    if (nextLeft !== -1) { i = nextLeft; continue }
    i += 1
    j += 1
  }
  return pairs
}

// The larger check, with its blank and paragraph reference readers, kept for later and not called by the screen.
export const checkFinalWordFull: CheckFinalWord = (draft, edited) => {
  const draftClean = cleanLines(draft)
  const bare = bareNumbering(draftClean)
  const draftLines = withNumberedLabels(draftClean, bare).map(readLine)
  const editedLines = withNumberedLabels(cleanLines(edited), bare).map(readLine)
  // A file far too long to compare in the panel's time is refused at once, rather than a freeze; nothing is checked.
  if (draftLines.length + editedLines.length > 40000) {
    return { findings: [], unlike: false, referencesChecked: false, tooLong: true }
  }
  const draftNorms = draftLines.map((line) => line.norm)
  const editedNorms = editedLines.map((line) => line.norm)
  const findings = valueFindings(readValues(draftLines), readValues(editedLines), new Set(draftNorms), new Set(editedNorms),
    KINDS, undefined, draftLines, editedLines)
  let quoteOpen = false
  let ownNumber = 0
  const numberOf = (line: ReadLine): number | null => {
    const typed = TYPED.exec(line.safe)
    return typed ? Number(asAscii(typed[1] ?? '')) : null
  }
  // A numbered list that starts again inside an open quotation belongs to the quoted text, if the quotation is closed
  // before this paper's own next number or a heading.
  const quotedList = (from: number): boolean => {
    for (let at = from; at < editedLines.length && at < from + 60; at += 1) {
      const line = editedLines[at] as ReadLine
      const number = numberOf(line)
      if (isHeadingLine(line.display) || (number !== null && number > ownNumber)) return false
      if (!leavesQuoteOpen(line.display, true)) return true
    }
    return false
  }
  for (const [at, line] of editedLines.entries()) {
    const number = numberOf(line)
    if (quoteOpen && (isHeadingLine(line.display) || (isNumberedParagraph(line.display) && !quotedList(at)))) quoteOpen = false
    if (!quoteOpen && number !== null) ownNumber = number
    findings.push(...blanksIn(line.display, quoteOpen))
    quoteOpen = leavesQuoteOpen(line.display, quoteOpen)
  }
  // References are checked only when the edited paragraphs carry typed numbers.
  const carried = new Set<number>()
  let numbered = 0
  for (const line of editedLines) {
    const typed = TYPED.exec(line.safe)
    if (!typed) continue
    numbered++
    carried.add(Number(asAscii(typed[1] ?? '')))
  }
  const referencesChecked = numbered >= 3
  if (referencesChecked) {
    const draftKind = draftKindOf(draftLines)
    const changedOther: OtherReferencePool = { papers: new Set(), seen: new Set() }
    const draftLinesByKey = new Map<string, number[][]>()
    for (const line of draftLines) {
      if (!/para|पैरा|प्रस्तर/iu.test(line.safe)) continue
      const hits = [...line.safe.matchAll(REFERENCE)]
      if (hits.length === 0) continue
      const scan = scanLine(line.safe)
      const ownNumbers: number[] = []
      for (const hit of hits) {
        const at = hit.index ?? 0
        const end = at + hit[0].length
        const numbers = (hit[0].match(NUMBER) ?? []).map((digits) => Number(asAscii(digits)))
        if (standingOf(scan, at, end, draftKind) === 'other') {
          const paper = otherPaperKey(scan, at, end, draftKind)
          if (paper) {
            changedOther.papers.add(paper)
            changedOther.seen.add(`${paper}\u0000${numbers.join(',')}`)
          }
          continue
        }
        ownNumbers.push(...numbers)
      }
      if (ownNumbers.length === 0) continue
      const key = refSkeleton(line.norm)
      const list = draftLinesByKey.get(key)
      if (list) list.push(ownNumbers)
      else draftLinesByKey.set(key, [ownNumbers])
    }
    const renumber = new Map<number, number>()
    for (const [oldNumber, newNumber] of pairNumbers(draftLines, editedLines)) {
      if (newNumber !== oldNumber) renumber.set(oldNumber, newNumber)
    }
    const context: ReferenceContext = { draftLines: draftLinesByKey, renumber }
    let pairs: Map<number, number> | undefined
    const getPairs = (): Map<number, number> => {
      if (!pairs) pairs = pairLines(draftLines, editedLines)
      return pairs
    }
    const answers = draftKind !== null && REPLY_KINDS.has(draftKind) ? compareAnswers(draftLines, editedLines, draftKind, renumber, getPairs()) : []
    for (const [at, line] of editedLines.entries()) findings.push(...referencesIn(line.safe, line.display, carried, changedOther, draftKind, context, answers[at]))
    // A changed reference to this paper's own paragraph is compared whatever words stand around it.
    if (draftLines.some((line) => NAMES_PARAGRAPH.test(line.safe)) || editedLines.some((line) => NAMES_PARAGRAPH.test(line.safe))) {
      for (const move of ownMovedFindings(draftLines, editedLines, draftKind, renumber, getPairs())) {
        if (!findings.some((one) => one.kind === move.kind && one.words === move.words && one.line === move.line)) findings.push(move)
      }
    }
  }
  return { findings, unlike: isUnlike(draftNorms, editedNorms), referencesChecked }
}

// The smaller first version an advocate can trust: it reports only the kinds in REPORTED_KINDS (citations, dates and
// amounts) and a leftover name code, which comes first and is never listed as a number. Blanks, other numbers and
// paragraph references are read above but not reported here.
export const checkFinalWord: CheckFinalWord = (draft, edited) => {
  const draftClean = cleanLines(draft)
  const bare = bareNumbering(draftClean)
  const draftLines = withNumberedLabels(draftClean, bare).map(readLine)
  const editedLines = withNumberedLabels(cleanLines(edited), bare).map(readLine)
  // A file far too long to compare in the panel's time is refused at once, rather than a freeze; nothing is checked.
  if (draftLines.length + editedLines.length > 40000) {
    return { findings: [], unlike: false, referencesChecked: false, tooLong: true }
  }
  const draftNorms = draftLines.map((line) => line.norm)
  const editedNorms = editedLines.map((line) => line.norm)
  const standing = standingLines(draftLines, editedLines)
  const findings: FinalWordFinding[] = [
    ...nameCodeFindings(editedLines, draftLines),
    ...valueFindings(readValues(draftLines, true), readValues(editedLines, true), new Set(draftNorms), new Set(editedNorms),
      REPORTED_KINDS, standing, draftLines, editedLines),
  ]
  return { findings, unlike: isUnlike(draftNorms, editedNorms), referencesChecked: true }
}
