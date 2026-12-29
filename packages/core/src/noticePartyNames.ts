// Is a party's name anywhere in the text of a notice? A notice prints no block of sender or addressee, so the drafted
// words are the only place a name can stand. This answers "no" only on a clear case: every doubt reads as "there".
// The name counts as there when any one telling word of it (or of an alias) is in the text, in any order, spelling of
// the same sound, or as initials. Where the text holds even one letter of another script than the name, nothing is
// said: the name may be written in that script, and no transliteration is attempted.

// Words that name nobody: courtesies, relations, the form of a firm and the office a notice goes through.
const EMPTY_WORDS = new Set(('shri shree sri smt mr mrs miss messrs dr prof adv advocate km kumari late son daughter wife widow '
  + 'the and of its his her through proprietor proprietress partner partners director managing manager authorised '
  + 'authorized signatory pvt private ltd limited llp company '
  + 'श्री श्रीमती सुश्री कुमारी डॉ स्व स्वर्गीय पुत्र पुत्री पत्नी विधवा मेसर्स मैसर्स और एवं तथा का की के द्वारा प्रबंधक निदेशक '
  + 'भागीदार प्राइवेट लिमिटेड कंपनी').split(' '))

const DEVANAGARI = /\p{Script=Devanagari}/u
const ANY_LETTER = /\p{L}/u
const LATIN_LETTERS = /\p{Script=Latin}/gu
const DEVANAGARI_LETTERS = /\p{Script=Devanagari}/gu

/** The script every letter of the value is in, or null where there is no letter or more than one script. */
const scriptOf = (value: string): 'latin' | 'devanagari' | null => {
  if (!ANY_LETTER.test(value)) return null
  if (!ANY_LETTER.test(value.replace(LATIN_LETTERS, ''))) return 'latin'
  return ANY_LETTER.test(value.replace(DEVANAGARI_LETTERS, '')) ? null : 'devanagari'
}

const wordsOf = (value: string): string[] => {
  // Plain letters of the English alphabet read the same without a pass of the normal form.
  const lowered = /^[\s\x20-\x7e]*$/.test(value)
    ? value.toLowerCase()
    : value.normalize('NFKD').replace(/[\u0300-\u036f\u093c]/g, '').toLowerCase()
  return (lowered.replace(/\bm\/s\b/g, ' ').replace(/['’]s(?!\p{L})/gu, '').replace(/['’]/g, '')
    .match(/[\p{L}\p{M}]+/gu) ?? []).map((word) => (word[0] === 'm' && /^(md|mohd|mohamm?[ae]d|muhamm?[ae]d)$/.test(word)
      ? 'mohammed' : word))
}

/** How a word sounds, roughly: Mohammed and Mohd, Aggarwal and Agrawal, Chaudhary and Choudhury read alike. */
const sound = (word: string): string => {
  if (DEVANAGARI.test(word)) {
    return word.replace(/[ङञणनम]\u094d/g, '').replace(/ेय$/, '').replace(/\p{M}/gu, '').replace(/[शष]/g, 'स')
      .replace(/ब/g, 'व').replace(/ण/g, 'न').replace(/(.)\1+/gu, '$1')
  }
  // The same readings of ph and x, then of ck, cq, z and b, one after another.
  let sounded = ''
  for (let at = 0; at < word.length; at += 1) {
    const letter = word[at]!
    if (letter === 'p' && word[at + 1] === 'h') { sounded += 'f'; at += 1 } else if (letter === 'x') sounded += 'ks'
    else sounded += letter
  }
  let middle = ''
  for (let at = 0; at < sounded.length; at += 1) {
    const letter = sounded[at]!
    if (letter === 'c' && sounded[at + 1] === 'k') { middle += 'k'; at += 1 } else if (letter === 'c' || letter === 'q') middle += 'k'
    else if (letter === 'z') middle += 'j'
    else if (letter === 'b') middle += 'v'
    else middle += letter
  }
  const head = middle.length > 0 && 'aeiou'.includes(middle[0]!) ? 'a' : middle.slice(0, 1)
  let kept = head
  for (let at = 1; at < middle.length; at += 1) {
    const letter = middle[at]!
    if (!'aeiouwyh'.includes(letter) && !kept.endsWith(letter)) kept += letter
  }
  return kept
}

/** Both readings of a "w": dropped as in "Choudhary", or the "v" it is as often written with ("Tiwari", "Tivari"). */
const sounds = (word: string): string[] => [...new Set([sound(word), sound(word.replace(/w/g, 'v'))])]

/** One letter added, dropped or changed at most. */
const oneApart = (a: string, b: string): boolean => {
  if (Math.abs(a.length - b.length) > 1) return false
  let at = 0
  while (at < a.length && at < b.length && a[at] === b[at]) at += 1
  return a.slice(at + 1) === b.slice(at + 1) || a.slice(at + 1) === b.slice(at) || a.slice(at) === b.slice(at + 1)
}

// A sound of one or two letters is shared by too many ordinary words ("Das" and "days"): only the word itself counts.
const soundsAlike = (name: string, word: string): boolean => (name.length >= 3 && word.startsWith(name)
  && word.length - name.length <= 2) || (Math.min(name.length, word.length) >= 5 && oneApart(name, word))

const joinedPairs = (words: readonly string[]): string[] => words.slice(1).map((word, at) => `${words[at] ?? ''}${word}`)

const COURTESIES = new Set('shri shree sri smt mr mrs ms miss messrs dr prof श्री श्रीमती सुश्री कुमारी डॉ मेसर्स मैसर्स'.split(' '))
// Short words of any notice that could pass for a name or for initials ("and" for Anand Narain Das).
const NO_INITIALS = new Set('the and for you your his her him has had was are not but any all our out who may per due its pay act she they them this that'.split(' '))
const LINKS = new Set(['of', 'and', 'the', 'for'])
// A bank or a corporation is written in Hindi by the names of its English letters ("एसबीआई"): not worked out here.
const HINDI_INSTITUTION = /बैंक|निगम|बीमा|बोर्ड|प्राधिकरण|परिषद|सरकार|कारपोरेशन|कॉरपोरेशन|कॉर्पोरेशन|कार्पोरेशन|रेलवे|आयोग|विभाग|समिति|संस्थान|विश्वविद्यालय/u

/** A courtesy followed by a word with the first letter of the name: "Mrs. Ray" for Anita Roy. */
const greetedAlike = (afterCourtesy: ReadonlySet<string>, telling: readonly string[]): boolean =>
  telling.some((one) => afterCourtesy.has(one[0] ?? ''))

/** The first letters of the words, in a row: they hold "sbi" where the text says "State Bank of India". */
const firstLetters = (words: readonly string[]): string => words.map((word) => word[0] ?? '').join('')

/** The runs of single letters in the text, joined: "R. K. S." reads "rks". */
const spelledOut = (words: readonly string[]): string[] =>
  words.map((word) => (/^\p{L}\p{M}*$/u.test(word) ? word : ' ')).join('').split(' ').filter((run) => run.length > 1)

// Short sounds with other vowels ("Gita", "Geeta"): alike only where both words are of four letters or more.
const longSounds = (list: readonly string[], of: (word: string) => string[] = sounds): string[] =>
  list.filter((one) => one.length >= 4).flatMap(of)

/** "LIC" for a name of four words, and "KESCO" with a letter or two more. */
const stoodFor = (initials: string, longWords: ReadonlySet<string>, shortWords: ReadonlySet<string>): boolean => {
  for (let at = 3; at <= initials.length; at += 1) if (longWords.has(initials.slice(0, at))) return true
  return shortWords.has(initials)
}

const readText = (text: string) => {
  const words = wordsOf(text)
  const pairs = joinedPairs(words)
  // The same word sounds the same every time it is asked: hold its sounds for the length of this text.
  const sounded = new Map<string, string[]>()
  const soundsOf = (word: string): string[] => {
    const known = sounded.get(word)
    if (known !== undefined) return known
    const fresh = sounds(word)
    sounded.set(word, fresh)
    return fresh
  }
  const longWords = new Set(words.filter((word) => word.length >= 3 && !NO_INITIALS.has(word)))
  // Each of those words cut short by a letter or two: the initials it could stand for.
  const shortWords = new Set<string>()
  for (const word of longWords) {
    shortWords.add(word)
    if (word.length > 3) shortWords.add(word.slice(0, -1))
    if (word.length > 4) shortWords.add(word.slice(0, -2))
  }
  // The first letters of the words that follow a courtesy ("Mrs. Ray" for Anita Roy).
  const afterCourtesy = new Set<string>()
  words.forEach((word, at) => {
    if (!COURTESIES.has(word)) return
    for (const next of words.slice(at + 1, at + 4)) if (next[0] !== undefined) afterCourtesy.add(next[0])
  })
  // A single letter and the first letter of the word after it: "S. Ray" for Suresh Rai.
  const initialPairs = new Set<string>()
  for (let at = 0; at + 1 < words.length; at += 1) {
    const word = words[at] ?? ''
    if (word.length === 1) initialPairs.add(`${word}${words[at + 1]?.[0] ?? ''}`)
  }
  return {
    script: scriptOf(text),
    said: new Set([...words, ...pairs]),
    heard: [...new Set(words.filter((word) => !NO_INITIALS.has(word)).flatMap(soundsOf))],
    // Two words read as one ("Ram Kumar", "Ramkumar") count only in full: a part of them is chance ("Sir/Madam").
    together: new Set(pairs.flatMap(soundsOf)),
    longHeard: new Set(longSounds(words, soundsOf)),
    letters: spelledOut(words),
    inFull: [firstLetters(words), firstLetters(words.filter((word) => !LINKS.has(word)))],
    longWords,
    shortWords,
    afterCourtesy,
    initialPairs,
  }
}
// The parties of one notice are looked for one after the other in the same text: it is read once for all of them.
let lastRead: { text: string; read: ReturnType<typeof readText> } | null = null
const heardIn = (text: string): ReturnType<typeof readText> => {
  if (lastRead?.text !== text) lastRead = { text, read: readText(text) }
  return lastRead.read
}

/**
 * True only when the text clearly does not hold this party's name. `names` is the name as typed and its aliases.
 * False for a name with no telling word, and for a text that is not wholly in the script of the name.
 */
export const nameIsMissingFrom = (names: readonly string[], text: string): boolean => {
  const read = heardIn(text)
  const { script, said, heard, together, longHeard, letters, inFull, longWords, shortWords, afterCourtesy,
    initialPairs } = read
  if (script === null) return false
  let told = false
  for (const name of names) {
    if (name.trim() === '') continue
    if (scriptOf(name) !== script) return false
    if (HINDI_INSTITUTION.test(name)) return false
    const own = wordsOf(name)
    // A name that is itself short for one: "SBI", "B.S.N.L.".
    const short = name.replace(/[^\p{L}]/gu, '')
    if (short.length >= 2 && short.length <= 6 && short === short.toUpperCase() && short !== short.toLowerCase()
      && inFull.some((letters) => letters.includes(short.toLowerCase()))) return false
    // A two-letter name ("Om") is too short to compare by sound, but the word itself in the text still counts.
    if (own.some((word) => word.length >= 2 && !EMPTY_WORDS.has(word) && said.has(word))) return false
    const telling = own.filter((word) => !EMPTY_WORDS.has(word) && word.length >= (script === 'latin' ? 3 : 2))
    if (telling.length === 0) continue
    if (greetedAlike(afterCourtesy, telling)) return false
    // One telling word alone ("Wasim", "गीता"), or only short ones ("Riya Roy"), have too many spellings to be missed
    // for certain.
    if (telling.length < 2 || !telling.some((word) => word.length >= (script === 'latin' ? 5 : 4))) continue
    // "S. Ray" for Suresh Rai: the first letter alone, and then a word with the first letter of another.
    if (telling.slice(1).some((one) => initialPairs.has(`${telling[0]?.[0] ?? ''}${one[0] ?? ''}`))) return false
    told = true
    const written = [...telling, ...joinedPairs(own)]
    if (written.some((one) => said.has(one))) return false
    if (written.flatMap(sounds).some((one) => heard.some((word) => soundsAlike(one, word))
      || (one.length >= 3 && together.has(one)))) return false
    if (longSounds(written).some((one) => one.length >= 2 && longHeard.has(one))) return false
    // Initials of the whole name, with and without its small words and the form of the firm.
    const forms = [own, own.filter((word) => !LINKS.has(word)), own.filter((word) => !EMPTY_WORDS.has(word))]
    for (const form of forms) {
      const initials = form.map((word) => word[0] ?? '').join('')
      // Some or all of the initials, spelt out: "L.I.C." for a name of four words.
      if (initials.length >= 2 && letters.some((run) => run.includes(initials)
        || (run.length >= 3 && initials.startsWith(run)))) return false
      // "LIC" for a name of four words, and "KESCO" with a letter or two more.
      if (initials.length >= 3 && stoodFor(initials, longWords, shortWords)) return false
    }
  }
  return told
}
