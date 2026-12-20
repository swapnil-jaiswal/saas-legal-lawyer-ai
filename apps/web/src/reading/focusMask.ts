// P7 FOCUS: the optional focus of a summary, masked with the same map as the document and read for the warnings
// only the advocate can judge: doubtful words, name parts still visible, phone and Aadhaar-like numbers.
//
// The panel shows this full result and waits for its tick; the client sends only the masked text and refuses an
// unmasked hit or a masked focus past MAX_FOCUS_CHARS; the hook puts the same result in the ticked snapshot.
import type { MaskMap } from '@arzi/core/masking'
import { findUnmasked, previewMask, visibleNameParts } from '@arzi/core/masking'
import { MAX_FOCUS_CHARS } from '@arzi/core/reading/contract'
import { maskQuestion } from '@arzi/core/reading/docMask'

export interface FocusMask {
  /** The focus exactly as it would be sent, with every word that could be hidden already hidden. */
  masked: string
  /** Words left as typed because two parties share them or they are ordinary words of a name. */
  doubtful: string[]
  /** Parts of a party's name still visible in the masked focus, spelled as the register spells them. */
  visibleParts: string[]
  /** Kinds of number that look like a phone or an Aadhaar number, never the digits. */
  warnings: ('phone' | 'aadhaar_like')[]
  /** Registered names the guard can still read in the masked focus. */
  unmaskedHits: string[]
  /** True when masking expanded the focus past MAX_FOCUS_CHARS, which the relay would refuse. */
  tooLong: boolean
}

const partiesOfMap = (map: MaskMap): { id: string; name: string; aliases: string[]; hidden?: true }[] =>
  map.entries.flatMap((entry, index) => {
    if (typeof entry.original !== 'string' || entry.original.trim() === '') return []
    return [{
      id: `${entry.token}:${String(index)}`, name: entry.original, aliases: [] as string[],
      ...(entry.hidden === true ? { hidden: true as const } : {}),
    }]
  })

export const maskFocus = (focus: string, map: MaskMap): FocusMask => {
  const question = maskQuestion(focus, map)
  const visibleParts = [...new Set(visibleNameParts(question.text, partiesOfMap(map)).map((part) => part.word))]
  const warnings = previewMask(question.text, map).warnings
  const unmaskedHits = findUnmasked(question.text, map)
  return {
    masked: question.text,
    doubtful: question.doubtful,
    visibleParts,
    warnings,
    unmaskedHits,
    tooLong: question.text.length > MAX_FOCUS_CHARS,
  }
}
