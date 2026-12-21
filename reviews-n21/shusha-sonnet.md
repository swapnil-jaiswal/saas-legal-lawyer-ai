# Shusha typing review (claude-sonnet-5-5)

Branches: origin/n21/p8-shusha, origin/l2/hard-shusha (packages/core/src/hindiShusha.ts).

## Verdict: SHIP BEHIND "PREVIEW" LABEL (ship l2/hard-shusha, not p8)

## Sources opened
- sanskrit-coders Shusha-to-Unicode converter HTML (primary; fetched, UTF-16, array_one + post-rules).
- techwelkin.com page: prose only (curl 403, web_extract OK); no table. Credits the same converter.
- indiatyping Shusha.zip: Shusha.ttf rendered with pymupdf. q = half थ्, Q = ध्, [ = इ, `[-` = ई, `K,` = ख़, x = क्ष्: matches the repo. (The zip's keyboard PNG is only a logo.)
- hargup/unicode_to_shusha convert.py: 53 of 58 entries match the repo.

## Method
Ported the converter's array_one and post-rules to JS as an oracle; ran 79 probes through oracle, p8 and hard. 77 agree.
Unshifted+shifted letters (k K g G c C j J T z D Z t d q Q n p f b B m y r l v S s X Y h x L N), vowels (A Aa AaO Aao [ ] } ? e eo), matras (a I u U R o O ao aO M Ð ^), conjunct keys (& ~ E > w V W < _ + { $ ( ) @ # % *), nukta (k, K, ga, ja, D, Z, f,), halant, short-i reorder (ik -> कि, ist -> स्ति, ihndI -> हिन्दी), reph (kma- -> कर्म, xao~ -> क्षेत्र): all match.

## Words (typed Shusha-way), p8 = hard = oracle
- किताब      iktaba
- न्यायालय    nyaayaalaya
- प्रार्थना पत्र  Praqa-naa p~
- याचिका     yaaicaka
- शपथ पत्र    Sapqa p~
Note: half-letter keys need a trailing `a` for the full letter (y = य्, so याचिका needs `yaa`+`ica`+`ka`).

## Mismatches found (all minor, none in the five words)
1. `,` -> nukta (U+093C) and `.` -> । ; oracle leaves `,` as a comma. A literal comma, full stop, `?` (-> ऋ), `-` (reph), `(` `)` cannot be typed with normal keys; Shusha needs Alt codes (¸ comma, ³ ´ parens, Ñ !, À /). Example: `Ka,` -> खा़ in repo vs खा, in oracle. Inherent to the legacy layout, but a drafting user will hit it: the help table must say so.
2. `Aa^` -> ऑ in repo; oracle gives आॅ (its own ordering quirk). Repo is the better output; benign.
3. Nukta letters are emitted precomposed (U+0958-095F); NFC turns them into decomposed form, so exact-match/search on stored text may differ. Cosmetic.
4. hargup lists थ=q, ध=Q (full) and इ=`[-`; it contradicts the converter and font on q/Q (repo follows font) and has a duplicate-key bug on [ / [-. Not a repo defect.
5. Short-i: i before a non-consonant becomes ि with no reorder (same as oracle).

## Off by default / exclusion
- Off by default: hindiShushaStore.load() is true only if localStorage value is exactly 'on'; anything else/throws -> off. Separate storage key from sound.
- Exclusive: App.tsx setHindiShushaOn / setHindiSoundOn turn the other off. Gap (static read, not run): no reconcile at load; if both stored values are 'on' (two tabs, edited storage) both listeners start active. Fix: on init, if both on, keep one.

## Branch difference
hard-shusha = p8 + linear moveReph rewrite + hindiShusha.hostile.test.ts; same output on all probes.

## Not done
Did not run the repo test suite or the UI (no node_modules installed; 10-minute limit).
