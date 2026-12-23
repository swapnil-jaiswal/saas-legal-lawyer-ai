// Rough sound keys for a person's name word, so a name written in Devanagari is found in Latin text and a Latin name
// is found in Devanagari text without listing every spelling. A small two-way table of common Indian surnames and
// first names carries the usual spellings no sound rule gives (Singh/सिंह, Iyer/अय्यर, Nair/नायर).
//
// The key is a phoneme string: vowel length is dropped (ि and ी are one i), the retroflex and dental letters of one
// sound are one phoneme (ट/त are t), the nukta letters read as their plain sound in this key (ज़ is j, क़ is k), and
// the aspirates keep their h (kh, gh, th, dh, bh, ph, jh). Two keys match when the keys are equal, or when the keys
// with the short a between two consonants dropped are equal and long enough not to meet an ordinary word by chance.
const DEVANAGARI = /[\u0900-\u097F]/u
const LATIN_WORD = /^[A-Za-z]+$/u
const VOWEL_TOKENS = new Set(['a', 'i', 'u', 'e', 'o', 'A', 'I', 'U', 'E', 'O', 'AI', 'AU', 'ri'])
const isConsonant = (phoneme: string): boolean => !VOWEL_TOKENS.has(phoneme)

const DEV_CONSONANT: Readonly<Record<string, string>> = {
  '\u0915': 'k', '\u0916': 'kh', '\u0917': 'g', '\u0918': 'gh', '\u0919': 'n',
  '\u091A': 'ch', '\u091B': 'chh', '\u091C': 'j', '\u091D': 'jh', '\u091E': 'n',
  '\u091F': 't', '\u0920': 'th', '\u0921': 'd', '\u0922': 'dh', '\u0923': 'n',
  '\u0924': 't', '\u0925': 'th', '\u0926': 'd', '\u0927': 'dh', '\u0928': 'n',
  '\u092A': 'p', '\u092B': 'ph', '\u092C': 'b', '\u092D': 'bh', '\u092E': 'm',
  '\u092F': 'y', '\u0930': 'r', '\u0932': 'l', '\u0935': 'v', '\u0936': 'sh',
  '\u0937': 'sh', '\u0938': 's', '\u0939': 'h',
}
const NUKTA_CONSONANT: Readonly<Record<string, string>> = {
  '\u0958': 'k', '\u0959': 'kh', '\u095A': 'g', '\u095B': 'j',
  '\u095C': 'd', '\u095D': 'dh', '\u095E': 'ph', '\u095F': 'y',
}
const DEV_VOWEL_SIGN: Readonly<Record<string, readonly string[]>> = {
  '\u093E': ['a'], '\u093F': ['i'], '\u0940': ['i'], '\u0941': ['u'], '\u0942': ['u'], '\u0943': ['r', 'i'],
  '\u0944': ['r', 'i'], '\u0947': ['e'], '\u0948': ['a', 'i'], '\u094B': ['o'], '\u094C': ['a', 'u'],
  '\u0945': ['e'], '\u0949': ['o'], '\u094A': ['o'], '\u0946': ['e'],
}
const DEV_VOWEL_SIGN_LONG: Readonly<Record<string, readonly string[]>> = {
  '\u093E': ['A'], '\u093F': ['i'], '\u0940': ['I'], '\u0941': ['u'], '\u0942': ['U'], '\u0943': ['r', 'i'],
  '\u0944': ['r', 'i'], '\u0947': ['E'], '\u0948': ['AI'], '\u094B': ['O'], '\u094C': ['AU'],
  '\u0945': ['E'], '\u0949': ['O'], '\u094A': ['O'], '\u0946': ['E'],
}
const DEV_VOWEL_FREE: Readonly<Record<string, readonly string[]>> = {
  '\u0904': ['a'], '\u0905': ['a'], '\u0906': ['a'], '\u0907': ['i'], '\u0908': ['i'], '\u0909': ['u'],
  '\u090A': ['u'], '\u090B': ['r', 'i'], '\u090F': ['e'], '\u0910': ['a', 'i'], '\u0913': ['o'],
  '\u0914': ['a', 'u'], '\u090D': ['e'], '\u0911': ['o'], '\u0912': ['o'],
}
const DEV_VOWEL_FREE_LONG: Readonly<Record<string, readonly string[]>> = {
  '\u0904': ['a'], '\u0905': ['a'], '\u0906': ['A'], '\u0907': ['i'], '\u0908': ['I'], '\u0909': ['u'],
  '\u090A': ['U'], '\u090B': ['r', 'i'], '\u090F': ['E'], '\u0910': ['AI'], '\u0913': ['O'],
  '\u0914': ['AU'], '\u090D': ['E'], '\u0911': ['O'], '\u0912': ['O'],
}
const HALANT = '\u094D'
const nuktaBase = (char: string): string => NUKTA_CONSONANT[char] ?? char

const devanagariPhonemes = (word: string, marked = false, rVowel: 'i' | 'u' = 'i', flapAsR = false): string[] => {
  const chars = Array.from(word.normalize('NFC'))
  const signs = marked ? DEV_VOWEL_SIGN_LONG : DEV_VOWEL_SIGN
  const freeSigns = marked ? DEV_VOWEL_FREE_LONG : DEV_VOWEL_FREE
  const out: string[] = []
  let at = 0
  while (at < chars.length) {
    let char = chars[at] as string
    at += 1
    if (char === '\u093C') continue
    // ज्ञ is one conjunct sound in names (gy) and takes the vowel sign that follows it.
    if ((char === '\u091C' || char === '\u095B') && chars[at] === HALANT && chars[at + 1] === '\u091E') {
      out.push('g', 'y')
      at += 2
      if (chars[at] === HALANT) { at += 1; continue }
      let sign = chars[at] as string | undefined
      if (sign === '\u093C' && at + 1 < chars.length) sign = chars[at + 1] as string
      if (sign === '\u0943' || sign === '\u0944') {
        out.push('r', rVowel)
        at += sign === chars[at] ? 1 : 2
        continue
      }
      const vowel = sign === undefined ? undefined : signs[sign]
      if (vowel !== undefined) {
        out.push(...vowel)
        at += sign === chars[at] ? 1 : 2
      } else {
        out.push('a')
      }
      continue
    }
    // ड़ is a flap: it reads d in the older key and may read r in a Latin spelling (Rathor for राठौड़).
    if (flapAsR && (char === '\u095C' || (char === '\u0921' && chars[at] === '\u093C'))) {
      out.push('r')
      if (char === '\u0921') at += 1
      if (chars[at] === HALANT) { at += 1; continue }
      let sign = chars[at] as string | undefined
      if (sign === '\u093C' && at + 1 < chars.length) sign = chars[at + 1] as string
      const vowel = sign === undefined ? undefined : signs[sign]
      if (vowel !== undefined) { out.push(...vowel); at += sign === chars[at] ? 1 : 2 } else out.push('a')
      continue
    }
    let consonant = DEV_CONSONANT[char] ?? NUKTA_CONSONANT[char]
    if (consonant === undefined && chars[at] === '\u093C') {
      consonant = DEV_CONSONANT[nuktaBase(char)]
      if (consonant !== undefined) at += 1
    }
    if (consonant !== undefined) {
      out.push(consonant)
      if (chars[at] === HALANT) { at += 1; continue }
      let sign = chars[at] as string | undefined
      if (sign === '\u093C' && at + 1 < chars.length) sign = chars[at + 1] as string
      if (sign === '\u0943' || sign === '\u0944') {
        out.push('r', rVowel)
        at += sign === chars[at] ? 1 : 2
        continue
      }
      const vowel = sign === undefined ? undefined : signs[sign]
      if (vowel !== undefined) {
        out.push(...vowel)
        at += sign === chars[at] ? 1 : 2
      } else {
        out.push('a')
      }
      continue
    }
    char = char.normalize('NFC')
    if (char === '\u090B' || char === '\u0960') { out.push('r', rVowel); continue }
    const free = freeSigns[char]
    if (free !== undefined) { out.push(...free); continue }
    if (char === '\u0901' || char === '\u0902') { out.push('n'); continue }
    if (char === '\u0903') { out.push('h'); continue }
    // Joiners, avagraha, digits and punctuation carry no sound.
  }
  return out
}
// A sound written with its breath (ख, घ, थ, ठ, ध, भ, झ, छ, श) may be written without it in a Latin spelling of a
// name (Sekhar/Sekar, Ghulam/Gulam, Shankar/Sankar, Sridevi/Sridevi), and the other way round.
const SOFTEN: Readonly<Record<string, string>> = {
  kh: 'k', gh: 'g', chh: 'ch', jh: 'j', th: 't', dh: 'd', bh: 'b', sh: 's',
}
const MAX_SOFTEN = 32
const softenedLists = (lists: readonly string[][]): string[][] => {
  const out: string[][] = []
  const seen = new Set<string>()
  const queue = lists.map((list) => [...list])
  while (queue.length > 0 && out.length < MAX_SOFTEN) {
    const list = queue.shift() as string[]
    const id = list.join('|')
    if (seen.has(id)) continue
    seen.add(id)
    out.push(list)
    for (let i = 0; i < list.length && out.length + queue.length < MAX_SOFTEN * 2; i += 1) {
      const token = list[i] as string
      const plain = SOFTEN[token]
      if (plain !== undefined) {
        const next = [...list]
        next.splice(i, 1, plain)
        if (!seen.has(next.join('|'))) queue.push(next)
      }
    }
  }
  return out
}
// ृ is written ri (Krishna, Rishi) or ru (Trupti, Mrityunjay) in Latin names; both readings are keys of the word.
const devanagariPhonemeLists = (word: string, marked = false): string[][] => {
  const seeds: string[][] = [devanagariPhonemes(word, marked, 'i')]
  if (/[\u0943\u0944\u090B\u0960]/u.test(word)) {
    const second = devanagariPhonemes(word, marked, 'u')
    if (JSON.stringify(seeds[0]) !== JSON.stringify(second)) seeds.push(second)
  }
  if (/\u095C|\u0921\u093C/u.test(word)) seeds.push(devanagariPhonemes(word, marked, 'i', true))
  // व्ह and the like: the h of a conjunct is silent in a Latin spelling (Chavan/चव्हाण, Gavhane/गव्हाणे).
  for (const list of [...seeds]) {
    const dropped = list.filter((token, i) => !(token === 'h' && i > 0 && i + 1 < list.length
      && isConsonant(list[i - 1] as string) && !isConsonant(list[i + 1] as string)))
    if (dropped.length !== list.length) seeds.push(dropped)
  }
  return softenedLists(seeds)
}

const LATIN_CONSONANT: Readonly<Record<string, string>> = {
  b: 'b', c: 'k', d: 'd', f: 'ph', g: 'g', h: 'h', j: 'j', k: 'k', l: 'l', m: 'm', n: 'n',
  p: 'p', q: 'k', r: 'r', s: 's', t: 't', v: 'v', w: 'v', x: 'ks', y: 'y', z: 'j',
}
const DIGRAPH_CONSONANT: Readonly<Record<string, readonly string[]>> = {
  chh: ['chh'], ch: ['ch'], sh: ['sh'], kh: ['kh'], gh: ['gh'], th: ['th'], dh: ['dh'], ph: ['ph'], bh: ['bh'],
  jh: ['jh'], zh: ['j'], ks: ['k', 's'], gy: ['g', 'y'], gn: ['g', 'n'], ksh: ['k', 'sh'], tch: ['ch'],
}
const VOWEL_RUN: Readonly<Record<string, readonly string[]>> = {
  aa: ['a'], ee: ['i'], ii: ['i'], oo: ['u'], uu: ['u'], ai: ['a', 'i'], au: ['a', 'u'], ou: ['a', 'u'], ow: ['a', 'u'],
}
const VOWEL_RUN_LONG: Readonly<Record<string, readonly string[]>> = {
  aa: ['A'], ee: ['I'], ii: ['I'], oo: ['U'], uu: ['U'], ai: ['AI'], au: ['AU'], ou: ['AU'], ow: ['AU'],
}
const latinPhonemes = (word: string, marked = false): string[] => {
  const vowelRun = marked ? VOWEL_RUN_LONG : VOWEL_RUN
  let lower = word.toLowerCase()
  if (lower.length > 4 && lower.endsWith('the')) lower = lower.slice(0, -1)
  let suffix: string[] = []
  // A Hindi name ending is often written with a Latin ending: "Rao" is राव, "Dubey" is दुबे.
  if (lower.length > 2 && lower.endsWith('ao')) {
    suffix = marked ? ['a', 'v'] : ['a', 'v']
    lower = lower.slice(0, -2)
  } else if (lower.length > 2 && lower.endsWith('ey')) {
    suffix = marked ? ['E'] : ['e']
    lower = lower.slice(0, -2)
  }
  const out: string[] = []
  let at = 0
  while (at < lower.length) {
    const part3 = lower.slice(at, at + 3)
    const digraph3 = part3.length === 3 ? DIGRAPH_CONSONANT[part3] : undefined
    if (digraph3 !== undefined) {
      out.push(...digraph3)
      at += 3
      continue
    }
    const part2 = lower.slice(at, at + 2)
    const digraph2 = part2.length === 2 ? DIGRAPH_CONSONANT[part2] : undefined
    if (digraph2 !== undefined) {
      out.push(...digraph2)
      at += 2
      continue
    }
    const vowels = part2.length === 2 ? vowelRun[part2] : undefined
    if (vowels !== undefined) {
      out.push(...vowels)
      at += 2
      continue
    }
    const char = lower.charAt(at)
    at += 1
    // A y between two consonants (Smythe, Rhythm) or at the end after a consonant (Sanjay) reads as the vowel i.
    if (char === 'y') {
      const last = out[out.length - 1]
      const nextChar = lower.charAt(at)
      if (last !== undefined && isConsonant(last)
        && (at === lower.length || (nextChar !== '' && !'aiueo'.includes(nextChar)))) {
        out.push('i')
        continue
      }
    }
    const consonant = LATIN_CONSONANT[char]
    if (consonant !== undefined) { out.push(...consonant.split('')); continue }
    if ('aiueo'.includes(char)) {
      out.push(marked ? (char === 'e' ? 'E' : char === 'o' ? 'O' : char) : char)
      continue
    }
  }
  out.push(...suffix)
  return out
}

// Fold one phoneme list to one key: a doubled consonant is one, a y between two vowels may be no sound, an m before
// another consonant (but not before n or m) is the nasal n, a final a is silent, and the short a between two
// consonants may be dropped. Schwa dropping runs before the nasal rule so a Latin "Kamlesh" and a Devanagari "कमलेश"
// give the same fold. The y option gives both readings (Priya/प्रिया and Dhananjay/धनंजय).
const foldPhonemes = (phonemes: readonly string[], dropY: boolean, reduce: boolean): string => {
  let list: string[] = []
  for (let i = 0; i < phonemes.length; i += 1) {
    const phoneme = phonemes[i] as string
    const prev = phonemes[i - 1]
    const next = phonemes[i + 1]
    if (dropY && phoneme === 'y' && prev !== undefined && next !== undefined
      && !isConsonant(prev) && !isConsonant(next)) continue
    if (isConsonant(phoneme) && list.length > 0 && list[list.length - 1] === phoneme) continue
    list.push(phoneme)
  }
  if (reduce) {
    const reduced: string[] = []
    for (let i = 0; i < list.length; i += 1) {
      const phoneme = list[i] as string
      const prev = list[i - 1]
      const next = list[i + 1]
      if (phoneme === 'a' && prev !== undefined && next !== undefined && isConsonant(prev) && isConsonant(next)) continue
      reduced.push(phoneme)
    }
    list = reduced
  }
  const nasal: string[] = []
  for (let i = 0; i < list.length; i += 1) {
    const phoneme = list[i] as string
    const next = list[i + 1]
    if (phoneme === 'm' && next !== undefined && isConsonant(next) && next !== 'n' && next !== 'm') {
      nasal.push('n')
      continue
    }
    nasal.push(phoneme)
  }
  list = nasal
  if (list.length > 1 && list[list.length - 1] === 'a') list.pop()
  if (list.length > 1 && list[list.length - 1] === 'y' && !isConsonant(list[list.length - 2] as string)) {
    list[list.length - 1] = 'i'
  }
  return list.join('')
}
const keyVariants = (phonemes: readonly string[]): string[] => {
  const keys: string[] = []
  const hasY = phonemes.some((phoneme, i) => phoneme === 'y' && i > 0 && i + 1 < phonemes.length
    && !isConsonant(phonemes[i - 1] as string) && !isConsonant(phonemes[i + 1] as string))
  for (const dropY of hasY ? [false, true] : [false]) {
    const base = foldPhonemes(phonemes, dropY, false)
    if (base !== '' && !keys.includes(base)) keys.push(base)
    const reduced = foldPhonemes(phonemes, dropY, true)
    if (reduced !== base && reduced.length >= 3 && !keys.includes(reduced)) keys.push(reduced)
  }
  return keys
}
// Every phoneme list of a Latin word: a leading hr/rh may lose its h (Hrishikesh/ऋषिकेश, Rhythm), th may read as the
// unaspirated t (Karthik/कार्तिक, Thakur/ठाकुर), dh may carry the doubled conjunct d+dh (Anirudh/अनिरुद्ध), and ai
// may read as a+i (Jai/जय) or as e (Sohail/सोहेल).
const latinPhonemeLists = (word: string, marked = false): string[][] => {
  const lower = word.toLowerCase()
  const words = [lower]
  if (lower.includes('ai')) {
    words.push(lower.replace(/ai/gu, 'e'))
    // आय- is written ai- in many Indian Latin spellings (Naik/नायक, Gaikwad/गायकवाड़).
    words.push(lower.replace(/ai/gu, 'aya'))
  }
  if (lower.includes('ea')) words.push(lower.replace(/ea/gu, 'ia'))
  if (lower.includes('gn')) words.push(lower.replace(/gn/gu, 'gy'))
  // Tirkey/तिर्की: a final -ey is written -i as often as -e (Dubey/दुबे).
  if (lower.length > 3 && lower.endsWith('ey')) words.push(`${lower.slice(0, -2)}i`)
  // a final h after a vowel is silent (Baruah/बरुआ).
  if (lower.length > 2 && /[aeiou]h$/u.test(lower)) words.push(lower.slice(0, -1))
  // a final e is silent in English names (George, Joyce) and -er is written -ar (Balwinder/बलविंदर).
  if (lower.length > 3 && lower.endsWith('e') && !lower.endsWith('ee')) words.push(lower.slice(0, -1))
  if (lower.length > 3 && lower.endsWith('er')) words.push(`${lower.slice(0, -2)}ar`)
  const seeds: string[][] = []
  for (const word of words) {
    seeds.push(latinPhonemes(word, marked))
    if (word.length > 2 && word.startsWith('hr')) seeds.push(latinPhonemes(word.slice(1), marked))
    else if (word.length > 2 && word.startsWith('rh')) seeds.push(latinPhonemes(word.charAt(0) + word.slice(2), marked))
  }
  const out: string[][] = []
  const seen = new Set<string>()
  const queue = [...seeds]
  const replacements: Readonly<Record<string, readonly (readonly string[])[]>> = {
    th: [['t']], dh: [['d'], ['d', 'dh']], kh: [['k']], gh: [['g']], chh: [['ch']], jh: [['j']], bh: [['b']],
    sh: [['s']], AI: [['a', 'i'], ['E']], O: [['A', 'U']], o: [['a', 'u']],
  }
  while (queue.length > 0 && out.length < 64) {
    const list = queue.shift() as string[]
    const key = JSON.stringify(list)
    if (seen.has(key)) continue
    seen.add(key)
    out.push(list)
    for (let i = 0; i < list.length && out.length + queue.length < 96; i += 1) {
      const token = list[i] as string
      const alternatives = replacements[token]
      if (alternatives !== undefined) {
        for (const replacement of alternatives) {
          const next = [...list]
          next.splice(i, 1, ...replacement)
          if (!seen.has(JSON.stringify(next))) queue.push(next)
        }
      }
    }
  }
  return out
}

// ---- The two-way table of common surnames and first names -------------------------------------------------------
// Each line: Latin spellings, a bar, Devanagari spellings. Both sides carry one table key, so a surname written in
// either script or in one of its usual spellings meets the same person's other spelling.
const COMMON_NAME_ROWS = `
Sharma|शर्मा
Verma,Varma,Barma|वर्मा
Gupta|गुप्ता
Singh,Sing|सिंह,सिंघ
Kumar|कुमार
Yadav|यादव
Mishra,Misra|मिश्रा
Tiwari,Tewari,Tiwary|तिवारी
Pandey,Panday|पांडे,पाण्डे,पांडेय
Chauhan,Chohan|चौहान
Rathore,Rathor|राठौर
Rajput|राजपूत
Mehta|मेहता
Shah,Sah|शाह
Patel,Patil|पटेल
Joshi|जोशी
Nair,Nayar|नायर,नैर
Iyer,Aiyer|अय्यर,आयर
Iyengar|अय्यंगर,आयंगार
Reddy,Reddi|रेड्डी,रेडी
Rao,Rav|राव
Kulkarni|कुलकर्णी
Desai,Deshai|देसाई
Shetty,Shetti|शेट्टी,शेट्टि
Dubey,Dube|दुबे
Bhatia,Bhatiya|भाटिया
Chopra|चोपड़ा,चोपरा
Agarwal,Aggarwal,Agrawal,Agarwala|अग्रवाल,अगरवाल
Srivastava,Shrivastava,Srivastav|श्रीवास्तव
Qureshi,Quraishi,Kureshi|कुरैशी,क़ुरैशी
Khan|खान
Ansari|अंसारी
Siddiqui|सिद्दीकी,सिद्दीक़ी
Malik|मलिक
Kapoor,Kapur|कपूर
Khanna|खन्ना
Sethi,Seti|सेठी
Arora|अरोड़ा,अरोरा
Batra|बत्रा
Saxena|सक्सेना
Trivedi|त्रिवेदी
Pandit|पंडित
Tripathi|त्रिपाठी
Shukla|शुक्ल
Bansal|बंसल
Jain|जैन
Goyal,Goel|गोयल,गोएल
Mittal,Mital|मित्तल
Bhargava,Bhargav|भार्गव
Bhatnagar|भटनागर
Mathur|माथुर
Nigam|निगम
Mehrotra|मेहरोत्रा
Mukherjee,Mukherji|मुखर्जी
Chatterjee,Chatterji|चटर्जी
Banerjee,Banerji|बनर्जी
Ghosh|घोष
Bose,Basu|बोस,बसु
Dutta,Dutt|दत्ता,दत्त
Sen|सेन
Das|दास
Roy,Ray|रॉय,राय
Sarkar|सरकार
Myra|मायरा
Chakraborty,Chakrabarti|चक्रवर्ती
Rhythm|रिदम
Thakur|ठाकुर
Rana|राणा,राना
Negi|नेगी
Rawat|रावत
Bisht|बिष्ट
Dwivedi|द्विवेदी
Chaturvedi|चतुर्वेदी
Upadhyay,Upadhyaya|उपाध्याय
Pathak|पाठक
Soni|सोनी
Khandelwal|खंडेलवाल
Maheshwari|माहेश्वरी
Jaiswal|जायसवाल
Prasad,Persad|प्रसाद
Saini|सैनी
Prajapati|प्रजापति
Pal|पाल
Nambiar|नंबियार
Menon|मेनन
Pillai,Pillay|पिल्लै,पिल्लई
Naidu|नायडू
Chowdary,Choudhary,Chaudhary,Chaudhry|चौधरी
Hegde|हेगड़े
Gowda|गौड़ा
Kamath|कामथ
Bhat,Bhatt|भट,भट्ट
Pai|पाई,पाय
Shenoy|शेनोय
Dave|दवे
Parikh|पारिख
Modi|मोदी
Gandhi|गांधी
Amin|अमीन
Kaur|कौर
Gill|गिल
Sandhu|संधू
Grewal|ग्रेवाल
Dhillon|ढिल्लों
Bains|बैंस
Chadha|चड्ढा
Duggal|दुग्गल
Malhotra|मल्होत्रा
Mehra|मेहरा
Tandon|टंडन
Talwar|तलवार
Vohra|वोहरा
Sheikh,Shaikh|शेख,शेख़
Hussain,Husain|हुसैन
Ali|अली
Ahmed,Ahmad|अहमद
Farooqui,Farooqi|फारूकी,फ़ारूक़ी
Hashmi|हाशमी
Beg,Baig|बेग
Kaushik|कौशिक
George|जॉर्ज
John|जॉन
Peter|पीटर
Mathew,Matthew|मैथ्यू
Annie|एनी
Rosy|रोज़ी
David|डेविड
Stephen|स्टीफन
Thomas,Tom|थॉमस
James|जेम्स
Mary|मैरी
Joseph|जोसेफ
Michael|माइकल
Daniel|डैनियल
Samuel|सैमुअल
Sarah|सारा
Elizabeth|एलिजाबेथ
Richard|रिचर्ड
Robert|रॉबर्ट
William|विलियम
Charles|चार्ल्स
Henry|हेनरी
Edward|एडवर्ड
Francis|फ्रांसिस
Patrick|पैट्रिक
Anthony|एंथनी
Paul|पॉल
Simon|साइमन
Philip|फिलिप
Andrew|एंड्रयू
Mark|मार्क
Luke|ल्यूक
Christina|क्रिस्टीना
Maria|मारिया
Anna|अन्ना
Susan|सुज़ैन
Helen|हेलेन
Grace|ग्रेस
Joyce|जॉयस
Mercy|मर्सी
Lily|लिली
Rose|रोज़
Ruby|रूबी
Peter|पीटर
Ayesha,Aisha|आयशा,आइशा,आयेशा
Farida|फरीदा
Nasreen|नसरीन
Salma|सलमा
Rukhsana|रुखसाना
Shabana|शबाना
Tabassum|तबस्सुम
Rizwan|रिज़वान
Subramanian,Subramaniam|सुब्रमण्यम
Johnson|जॉनसन
Fernandes|फर्नांडीस
Pereira|पेरेरा
Rodrigues|रॉड्रिग्स
Pinto|पिंटो
Lakra|लकड़ा
Ekka|एक्का
Toppo|टोप्पो
Minz|मिंज
Kujur|कुजूर
Imran|इमरान
Salman|सलमान
Arif|आरिफ
Aarav,Arav|आरव
Vivaan,Vivan|विवान
Aditya|आदित्य
Vikram,Bikram|विक्रम
Rohan|रोहन
Arjun|अर्जुन
Karan,Karran|करण
Nikhil|निखिल
Rahul|राहुल
Sanjay|संजय
Manish|मनीष
Deepak,Dipak|दीपक
Suresh|सुरेश
Ramesh|रमेश
Amit|अमित
Anil|अनिल
Pooja,Puja|पूजा
Neha|नेहा
Priya|प्रिया
Anita|अनीता,अनिता
Meera,Mira|मीरा
Kavita|कविता
Sunita|सुनीता
Rekha|रेखा
Asha|आशा
Nisha|निशा
Rita|रीता
Seema|सीमा
Geeta,Gita|गीता
Lata|लता
Mohan|मोहन
Sohan|सोहन
Rakesh|राकेश
Mukesh|मुकेश
Rajesh|राजेश
Dinesh|दिनेश
Mahesh|महेश
Yogesh|योगेश
Harish|हरीश
Girish|गिरीश
Kamal|कमल
Vimal|विमल
Kunal|कुणाल
Arun|अरुण
Varun|वरुण
Tarun|तरुण
Navin,Naveen|नवीन
Praveen,Pravin|प्रवीण
Sachin|सचिन
Nitin|नितिन
Ajay|अजय
Vijay|विजय
Ravi|रवि
Ashok|अशोक
Vinod|विनोद
Pankaj|पंकज
Rajiv,Rajeev|राजीव
Sanjeev|संजीव
Ajit,Ajeet|अजीत
Alok|अलोक
Aman|अमन
Ankit|अंकित
Ankur|अंकुर
Anup,Anoop|अनूप
Abhishek|अभिषेक
Akash,Aakash|आकाश
Chandan|चंदन
Chetan|चेतन
Ganesh|गणेश
Gaurav|गौरव
Harsh|हर्ष
Kapil|कपिल
Kartik,Karthik|कार्तिक
Kishore|किशोर
Manoj|मनोज
Mohit|मोहित
Naresh|नरेश
Pawan|पवन
Pramod|प्रमोद
Pranav|प्रणव
Prashant|प्रशांत
Prem|प्रेम
Puneet,Punit|पुनीत
Raghav|राघव
Rajat|रजत
Rohit|रोहित
Sagar|सागर
Sameer,Samir|समीर
Sandeep|संदीप
Santosh|संतोष
Satish|सतीश
Shankar|शंकर
Siddharth|सिद्धार्थ
Sumit|सुमित
Sunil|सुनील
Suraj|सूरज
Surendra|सुरेंद्र
Tejas|तेजस
Umesh|उमेश
Vikas|विकास
Vinay|विनय
Vineet,Vinit|विनीत
Vishal|विशाल
Vivek|विवेक
Yash|यश
Vandana|वंदना
Vidya|विद्या
Kumari|कुमारी
Devi|देवी
Diya|दिया
`

const devTableKey = (word: string): string => {
  let out = ''
  for (const char of word.normalize('NFC')) {
    if (char === '\u093C') continue
    out += fromPrecomposed(char)
  }
  return out
}
const fromPrecomposed = (char: string): string => {
  const table: Readonly<Record<string, string>> = {
    '\u0958': '\u0915', '\u0959': '\u0916', '\u095A': '\u0917', '\u095B': '\u091C',
    '\u095C': '\u0921', '\u095D': '\u0922', '\u095E': '\u092B', '\u095F': '\u092F',
  }
  return table[char] ?? char
}
const latinTable = new Map<string, string[]>()
const devTable = new Map<string, string[]>()
const addTo = (map: Map<string, string[]>, key: string, id: string): void => {
  if (key === '') return
  const held = map.get(key)
  if (held === undefined) map.set(key, [id])
  else if (!held.includes(id)) held.push(id)
}
const TABLE_ROWS = COMMON_NAME_ROWS.trim().split('\n').filter((line) => line.includes('|'))
for (const line of TABLE_ROWS) {
  const [latinPart, devPart] = line.trim().split('|')
  if (latinPart === undefined || devPart === undefined) continue
  const id = latinPart.split(',')[0] as string
  for (const latin of latinPart.split(',')) addTo(latinTable, latin.trim().toLowerCase(), id)
  for (const dev of devPart.split(',')) {
    addTo(devTable, dev.trim().normalize('NFC'), id)
    addTo(devTable, devTableKey(dev.trim()), id)
  }
}
/** How many common surnames and first names the two-way table holds. */
export const COMMON_NAME_COUNT = TABLE_ROWS.length
const tableIdsOf = (word: string): string[] => {
  const ids: string[] = []
  if (LATIN_WORD.test(word)) {
    for (const id of latinTable.get(word.toLowerCase()) ?? []) if (!ids.includes(id)) ids.push(id)
  } else if (DEVANAGARI.test(word)) {
    for (const key of [word.normalize('NFC'), devTableKey(word)]) {
      for (const id of devTable.get(key) ?? []) if (!ids.includes(id)) ids.push(id)
    }
  }
  return ids
}

const keyCache = new Map<string, string[]>()
const MAX_KEY_CACHE = 200_000
/** The rough sound keys of a name word, and its common-name table keys: two words match when they share a key. */
export const soundKeysOf = (word: string): string[] => {
  if (typeof word !== 'string' || word === '') return []
  const held = keyCache.get(word)
  if (held !== undefined) return held
  const keys: string[] = []
  if (LATIN_WORD.test(word)) {
    for (const list of latinPhonemeLists(word, false)) {
      for (const key of keyVariants(list)) if (!keys.includes(key)) keys.push(key)
    }
  } else if (DEVANAGARI.test(word) && !/[A-Za-z]/.test(word)) {
    for (const list of devanagariPhonemeLists(word, false)) {
      for (const key of keyVariants(list)) if (!keys.includes(key)) keys.push(key)
    }
  }
  for (const id of tableIdsOf(word)) keys.push(`t:${id}`)
  if (keyCache.size < MAX_KEY_CACHE) keyCache.set(word, keys)
  return keys
}

// The strict keys keep the vowel length: a long ा/ी/ू is A/I/U, and a single a/i/u of a Latin spelling may be either
// the short or the long vowel, while a double ee/oo/aa is long. A close pair (Meera/मिरा) does not meet here; the
// close-spelling rule of caseWords decides those apart.
const strictCache = new Map<string, string[]>()
const expandLatin = (phonemes: readonly string[]): string[][] => {
  let lists: string[][] = [[]]
  for (const phoneme of phonemes) {
    const options = phoneme === 'a' ? ['a', 'A'] : phoneme === 'i' ? ['i', 'I'] : phoneme === 'u' ? ['u', 'U'] : [phoneme]
    const grown: string[][] = []
    for (const base of lists) for (const option of options) {
      if (grown.length >= 32) break
      grown.push([...base, option])
    }
    lists = grown
  }
  return lists
}
/** The strict sound keys of a word (vowel length kept), with its common-name table keys. */
export const strictSoundKeysOf = (word: string): string[] => {
  if (typeof word !== 'string' || word === '') return []
  const held = strictCache.get(word)
  if (held !== undefined) return held
  const keys: string[] = []
  if (LATIN_WORD.test(word)) {
    for (const list of latinPhonemeLists(word, true)) {
      for (const expanded of expandLatin(list)) {
        for (const key of keyVariants(expanded)) if (!keys.includes(key)) keys.push(key)
      }
    }
  } else if (DEVANAGARI.test(word) && !/[A-Za-z]/.test(word)) {
    for (const list of devanagariPhonemeLists(word, true)) {
      for (const key of keyVariants(list)) if (!keys.includes(key)) keys.push(key)
    }
  }
  for (const id of tableIdsOf(word)) keys.push(`t:${id}`)
  if (strictCache.size < MAX_KEY_CACHE) strictCache.set(word, keys)
  return keys
}

/** Whether a word is listed in the two-way common-name table in either script. */
export const isCommonTableName = (word: string): boolean => tableIdsOf(word).length > 0
