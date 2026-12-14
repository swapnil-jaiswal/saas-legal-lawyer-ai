// Finding 4: a hidden 12-digit identity number must never be read as a different phone number, and the small
// number-shape gaps around country codes and spaced Aadhaar groups. Every number and name is invented, built from
// pieces so no source line carries a telephone number.
import { describe, expect, it } from 'vitest'
import type { Party } from './matter'
import { addHiddenWord, hiddenWordsOf } from './hiddenWords'
import { buildMaskMapFromParties, mask, previewMask, unmask } from './masking'

const REGISTER: readonly Party[] = [
  { id: 'p1', role: 'petitioner', order: 1, name: 'Zorvan Quillfeather', aliases: [], description: '' },
  { id: 'p2', role: 'respondent', order: 2, name: 'Mirel Tandakar', aliases: [], description: '' },
]
const emptyMap = { entries: [] }
let serial = 0
const newId = (): string => `h-${String(++serial)}`
const add = (parties: readonly Party[], text: string): ReturnType<typeof addHiddenWord> =>
  addHiddenWord(parties, text, newId)

const AADHAAR = ['9198', '7654', '3210'].join(' ')
const MOBILE = ['98765', '43210'].join(' ')
const ACCOUNT = ['9123', '4567', '8901'].join(' ')
const OTHER_TEN = ['2345', '678901'].join(' ')

describe('a 12-digit hidden number is not a phone with country code', () => {
  it('lets a distinct mobile be hidden after an Aadhaar-like number, each with its own token', () => {
    const first = add(REGISTER, AADHAAR)
    expect(first.ok).toBe(true)
    if (!first.ok) return
    const second = add(first.parties, MOBILE)
    expect(second.ok).toBe(true)
    if (!second.ok) return
    const map = buildMaskMapFromParties([...second.parties])
    const aadhaarToken = map.entries.find((entry) => entry.original === AADHAAR)?.token
    const mobileToken = map.entries.find((entry) => entry.original === MOBILE)?.token
    expect(aadhaarToken).toBe('[[PARTY_3]]')
    expect(mobileToken).toBe('[[PARTY_4]]')

    const mobileText = `Call ${MOBILE}.`
    expect(mask(mobileText, map)).toBe('Call [[PARTY_4]].')
    expect(unmask(mask(mobileText, map), map)).toBe(mobileText)
    const aadhaarText = `Call ${AADHAAR}.`
    expect(mask(aadhaarText, map)).toBe('Call [[PARTY_3]].')
    expect(unmask(mask(aadhaarText, map), map)).toBe(aadhaarText)
    expect(previewMask(mobileText, map).unmaskedHits).toEqual([])
    expect(previewMask(aadhaarText, map).unmaskedHits).toEqual([])
  })

  it('keeps every digit of an account number in the duplicate check', () => {
    const first = add(REGISTER, ACCOUNT)
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(add(first.parties, OTHER_TEN).ok).toBe(true)
  })

  it('never refuses one distinct value because another is already hidden', () => {
    const pairs = [
      [AADHAAR, MOBILE],
      [ACCOUNT, OTHER_TEN],
      [['9123', '4567', '89'].join(' '), ['2345', '6789012'].join(' ')],   // 11 vs 12 digits
    ]
    for (const [one, two] of pairs) {
      const first = add(REGISTER, one as string)
      expect(first.ok, one).toBe(true)
      if (!first.ok) continue
      expect(add(first.parties, two as string).ok, `${one} then ${two}`).toBe(true)
    }
  })
})

// A hundred pairs or more of invented values from a fixed seed: each value gets its own placeholder, the two never
// share one, and unmask gives back exactly the text that was written.
const nextRandom = (() => {
  let seed = 20261215
  return (n: number): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648
    return Math.floor(seed / 65536) % n
  }
})()
const randomDigits = (length: number): string => {
  let out = ''
  for (let i = 0; i < length; i += 1) out += String(nextRandom(10))
  return out
}
const mobileValue = (): string => {
  const digits = `${String(6 + nextRandom(4))}${randomDigits(9)}`
  const first = digits.slice(0, 5)
  const last = digits.slice(5)
  const forms = [
    `${first} ${last}`, `${first}-${last}`, `+91 ${first} ${last}`, `0091 ${digits}`,
    `91-${first} ${last}`, `+91 (0) ${first} ${last}`, digits,
    `${first}.${last}`, `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`,
    `${digits.slice(0, 2)}-${digits.slice(2, 6)}.${digits.slice(6)}`,
  ]
  return forms[nextRandom(forms.length)] as string
}
const aadhaarValue = (): string => {
  const digits = `${String(1 + nextRandom(9))}${randomDigits(11)}`
  const forms = [
    `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8)}`,
    `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8)}`,
    digits,
    `${digits.slice(0, 4)}.${digits.slice(4, 8)}.${digits.slice(8)}`,
    `${digits.slice(0, 4)}.${digits.slice(4, 8)}-${digits.slice(8)}`,
  ]
  return forms[nextRandom(forms.length)] as string
}
const landlineValue = (): string => {
  const digits = `0${String(1 + nextRandom(5))}${randomDigits(9)}`
  const forms = [
    `${digits.slice(0, 4)} ${digits.slice(4)}`,
    `(${digits.slice(0, 4)}) ${digits.slice(4)}`,
    `${digits.slice(0, 4)}-${digits.slice(4)}`,
    `+91 ${digits}`,
    `+91 (0) ${digits.slice(1, 4)} ${digits.slice(4)}`,
    digits,
    `+91-${digits.slice(0, 4)}-${digits.slice(4)}`,
    `${digits.slice(0, 4)}.${digits.slice(4)}`,
    `${digits.slice(0, 4)}-${digits.slice(4, 7)}-${digits.slice(7)}`,
    `${digits.slice(0, 4)} ${digits.slice(4, 7)}-${digits.slice(7)}`,
  ]
  return forms[nextRandom(forms.length)] as string
}
const accountValue = (): string => {
  const digits = `${String(1 + nextRandom(9))}${randomDigits(11 + nextRandom(3))}`
  const forms = [
    digits,
    `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8)}`,
    `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8)}`,
    `91 ${digits.slice(2, 6)} ${digits.slice(6)}`,
    `${digits.slice(0, 4)}.${digits.slice(4, 8)} ${digits.slice(8)}`,
    `${digits.slice(0, 4)}-${digits.slice(4, 8)}.${digits.slice(8)}`,
  ]
  return forms[nextRandom(forms.length)] as string
}
const valueFor = (kind: number): string =>
  (kind === 0 ? mobileValue() : kind === 1 ? aadhaarValue() : kind === 2 ? landlineValue() : accountValue())
const digitsOf = (text: string): string => text.replace(/[^0-9]/gu, '')

describe('a property of 320 invented pairs', () => {
  it('gives each value its own placeholder and unmasks exactly what was written', () => {
    const failures: string[] = []
    let pairs = 0
    for (let round = 0; round < 320; round += 1) {
      const kind = nextRandom(4)
      const first = valueFor(kind)
      let second = valueFor(kind)
      for (let tries = 0; tries < 100 && digitsOf(second) === digitsOf(first); tries += 1) second = valueFor(kind)
      const one = add(REGISTER, first)
      if (!one.ok) { failures.push(`first refused: ${one.problem}: ${first}`); continue }
      const two = add(one.parties, second)
      if (!two.ok) { failures.push(`second refused: ${two.problem}: ${first} / ${second}`); continue }
      const map = buildMaskMapFromParties([...two.parties])
      const hidden = hiddenWordsOf(two.parties)
      const entryOf = (text: string): { original: string; token: string } | undefined => {
        const index = hidden.findIndex((party) => party.name === text.replace(/\s+/gu, ' ').trim())
        return index < 0 ? undefined : map.entries.find((entry) => entry.original === hidden[index]?.name)
      }
      const firstEntry = entryOf(first)
      const secondEntry = entryOf(second)
      if (firstEntry === undefined || secondEntry === undefined) {
        failures.push(`entry missing: ${first} / ${second}`)
        continue
      }
      if (firstEntry.token === secondEntry.token) {
        failures.push(`shared token ${firstEntry.token}: ${first} / ${second}`)
        continue
      }
      for (const [value, entry] of [[first, firstEntry], [second, secondEntry]] as const) {
        const written = `Call ${value} today.`
        const masked = mask(written, map)
        if (masked !== `Call ${entry.token} today.`) failures.push(`masked wrong: ${JSON.stringify({ value, masked })}`)
        if (unmask(masked, map) !== written) failures.push(`round trip: ${JSON.stringify({ value, back: unmask(masked, map) })}`)
      }
      const both = `Contact ${first} or ${second} now.`
      const maskedBoth = mask(both, map)
      if (!maskedBoth.includes(firstEntry.token) || !maskedBoth.includes(secondEntry.token)) {
        failures.push(`two tokens missing: ${JSON.stringify({ both, maskedBoth })}`)
      }
      if (unmask(maskedBoth, map) !== both) {
        failures.push(`both round trip: ${JSON.stringify({ both, back: unmask(maskedBoth, map) })}`)
      }
      pairs += 1
    }
    expect(failures).toEqual([])
    expect(pairs).toBe(320)
  }, 30_000)
})

describe('the known small number gaps', () => {
  it('hides a mobile written with +91 (0) and warns when it is not hidden', () => {
    const typed = `+91 (0) ${MOBILE}`
    const added = add(REGISTER, typed)
    expect(added.ok).toBe(true)
    if (!added.ok) return
    const map = buildMaskMapFromParties(added.parties)
    const token = map.entries.find((entry) => entry.original === typed)?.token
    expect(token).toBe('[[PARTY_3]]')
    for (const written of [typed, `+91 ${MOBILE}`, MOBILE, `+91 (0) ${MOBILE.replace(' ', '')}`]) {
      const text = `Call ${written} now.`
      expect(mask(text, map), written).toBe(`Call ${token} now.`)
      expect(previewMask(text, map).unmaskedHits, written).toEqual([])
    }
    expect(previewMask(`Call ${typed} now.`, emptyMap).warnings).toContain('phone')
  })

  it('hides a landline written after +91 and warns about every everyday form', () => {
    const parts = ['11', '2345', '6789']
    const typed = `+91 ${parts.join(' ')}`
    const added = add(REGISTER, typed)
    expect(added.ok).toBe(true)
    if (!added.ok) return
    const map = buildMaskMapFromParties(added.parties)
    const token = map.entries.find((entry) => entry.original === typed)?.token
    expect(token).toBe('[[PARTY_3]]')
    for (const written of [`+91 ${parts.join(' ')}`, `+91 (0) ${parts.join(' ')}`, `011 ${parts.slice(1).join(' ')}`,
      `11 ${parts.slice(1).join(' ')}`]) {
      const text = `Ph ${written}.`
      expect(mask(text, map), written).toBe(`Ph ${token}.`)
      expect(previewMask(text, map).unmaskedHits, written).toEqual([])
    }
    for (const written of [`+91 ${parts.join(' ')}`, `+91 (0) ${parts.join(' ')}`, `+91-011-${parts[1]}${parts[2]}`]) {
      expect(previewMask(`Ph ${written}.`, emptyMap).warnings, written).toContain('phone')
    }
  })

  it('hides an Aadhaar-like number with double spaces and warns about it', () => {
    const doubleSpaced = ['2345', '6789', '0123'].join('  ')
    const added = add(REGISTER, doubleSpaced)
    expect(added.ok).toBe(true)
    if (!added.ok) return
    const map = buildMaskMapFromParties(added.parties)
    const text = `ID ${doubleSpaced} was given.`
    const masked = mask(text, map)
    expect(masked).toContain('[[PARTY_3]]')
    expect(masked).not.toMatch(/[0-9]{4}/u)
    expect(previewMask(text, map).unmaskedHits).toEqual([])
    expect(previewMask(text, emptyMap).warnings).toContain('aadhaar_like')
  })

  it('gives no warning for diary, case or section numbers', () => {
    for (const text of ['Diary No. 678901/2024', 'Case No. 7654/2024', 'W.P.(C) 7654/2024',
      'Sections 302, 307, 323 and 34 IPC', 'Section 12 of the Act of 2023', 'The order is dated 6/12/2026.']) {
      expect(previewMask(`It is stated that ${text} is on the record.`, emptyMap).warnings, text).toEqual([])
    }
  })

  it('warns on a slash-grouped mobile only when it has exactly ten digits', () => {
    expect(previewMask(`Mobile ${['98', '76', '54', '32', '10'].join('/')}.`, emptyMap).warnings).toContain('phone')
    expect(previewMask('Mobile 98765/4321.', emptyMap).warnings).toEqual([])
  })

  it('counts Windows line ends like any other line end between groups', () => {
    expect(previewMask(['Aadhaar', AADHAAR.replace(/ /gu, '\r\n')].join(' '), emptyMap).warnings).toContain('aadhaar_like')
    expect(previewMask(`Mobile ${MOBILE.replace(' ', '\r\n')}`, emptyMap).warnings).toContain('phone')
  })
})

describe('a hidden landline and its local number', () => {
  const mapOf = (name: string): ReturnType<typeof buildMaskMapFromParties> =>
    buildMaskMapFromParties([{ id: 'h', name, aliases: [], order: 1, hidden: true }])

  it('hides the local part alone and leaves it alone behind a different area code', () => {
    const hiddenLine = ['011', '23456789'].join('-')
    const map = mapOf(hiddenLine)
    const local = ['2345', '6789'].join(' ')
    expect(mask(`Ph: ${local}`, map)).toBe('Ph: [[PARTY_1]]')
    const other = `Call ${['022', local].join('-')}.`
    expect(mask(other, map)).toBe(other)
    expect(unmask(mask(other, map), map)).toBe(other)
    expect(previewMask(other, map).unmaskedHits).toEqual([])
  })

  it.each([
    [['011', '23456789'].join('-'), ['2345', '6789'].join(' ')],
    [['0522', '2345678'].join('-'), '2345678'],
    [['01482', '234567'].join('-'), '234567'],
  ])('hides a bare local number of a hidden %s in %s', (hiddenLine, local) => {
    const map = mapOf(hiddenLine)
    expect(mask(`Ph: ${local}`, map)).toBe('Ph: [[PARTY_1]]')
    expect(previewMask(`Ph: ${local}`, map).unmaskedHits).toEqual([])
  })

  it('hides only the full number of a landline hidden with no separator and warns about its bare end', () => {
    const hiddenLine = ['011', '23456789'].join('')
    const map = mapOf(hiddenLine)
    expect(mask(`Ph: ${hiddenLine}`, map)).toBe('Ph: [[PARTY_1]]')
    expect(previewMask(`Ph: ${hiddenLine}`, map).warnings).toEqual([])
    for (const local of [['456', '789'].join(''), ['345', '6789'].join(''), ['2345', '6789'].join('')]) {
      const text = `Invoice ${local}.`
      expect(mask(text, map), local).toBe(text)
      expect(unmask(mask(text, map), map), local).toBe(text)
      expect(previewMask(text, map).unmaskedHits, local).toEqual([])
      expect(previewMask(text, map).warnings, local).toContain('phone')
    }
    for (const [left, right] of [['2345', '6789'], ['234', '56789']] as const) {
      for (const gap of [' ', '-', '.', '\n']) {
        const grouped = `${left}${gap}${right}`
        const text = `Call ${grouped} today.`
        expect(mask(text, map), grouped).toBe(text)
        expect(unmask(mask(text, map), map), grouped).toBe(text)
        expect(previewMask(text, map).warnings, grouped).toContain('phone')
      }
    }
    for (const innocent of ['12.03.2026', 'Diary No. 23456789/2024', 'Ref 912345678901', 'Ref 2345 67890',
      'Ref 12345 6789']) {
      expect(previewMask(`It is stated that ${innocent} is on the record.`, map).warnings, innocent).not.toContain('phone')
    }
    const other = `Call ${['022', ['2345', '6789'].join('-')].join('-')}.`
    expect(mask(other, map)).toBe(other)
  })

  it('warns on a grouped date-like end only when it is not a date or a case number with a year', () => {
    const map = mapOf('01112032026')
    expect(previewMask('It is stated that 12.03.2026 is on the record.', map).warnings).not.toContain('phone')
    expect(previewMask('Diary No. 12032026/2024', map).warnings).not.toContain('phone')
    expect(previewMask('Call 1203 2026 today.', map).warnings).toContain('phone')
    expect(previewMask('Call 12032026 today.', map).warnings).toContain('phone')
  })
})

describe('finding 2: a bare 91 is a country code only with a separator that shows one', () => {
  const mapOf = (name: string): ReturnType<typeof buildMaskMapFromParties> =>
    buildMaskMapFromParties([{ id: 'h', name, aliases: [], order: 1, hidden: true }])
  const ID = ['91', '9876', '543210'].join(' ')
  const MOBILE_TEN = ['98765', '43210'].join(' ')

  it('keeps a 12-digit ID apart from a mobile in both orders', () => {
    const first = add(REGISTER, ID)
    expect(first.ok).toBe(true)
    if (!first.ok) return
    const second = add(first.parties, MOBILE_TEN)
    expect(second.ok).toBe(true)
    if (!second.ok) return
    const map = buildMaskMapFromParties([...second.parties])
    const idToken = map.entries.find((entry) => entry.original === ID)?.token
    const mobileToken = map.entries.find((entry) => entry.original === MOBILE_TEN)?.token
    expect(idToken).toBe('[[PARTY_3]]')
    expect(mobileToken).toBe('[[PARTY_4]]')
    const text = `Call ${MOBILE_TEN}.`
    const masked = mask(text, map)
    expect(masked).toBe(`Call ${mobileToken}.`)
    expect(unmask(masked, map)).toBe(text)
    const idText = `ID ${ID}.`
    expect(mask(idText, map)).toBe(`ID ${idToken}.`)
    expect(unmask(mask(idText, map), map)).toBe(idText)
  })

  it('keeps every alternative of the landline pattern inside the digit boundaries', () => {
    const hiddenLine = ['011', '23456789'].join('-')
    const map = mapOf(hiddenLine)
    const longer = `Account ${['011', '23456789', '0'].join('')}.`
    expect(mask(longer, map)).toBe(longer)
    expect(unmask(mask(longer, map), map)).toBe(longer)
    expect(previewMask(longer, map).unmaskedHits).toEqual([])
    const local = `Ph: ${['2345', '6789'].join(' ')}`
    expect(mask(local, map)).toBe('Ph: [[PARTY_1]]')
  })
})

describe('order of a hidden mobile and a hidden identity number', () => {
  it('hides the 12-digit number after the mobile just as the other order does', () => {
    const first = add(REGISTER, MOBILE)
    expect(first.ok).toBe(true)
    if (!first.ok) return
    const second = add(first.parties, AADHAAR)
    expect(second.ok).toBe(true)
    if (!second.ok) return
    const map = buildMaskMapFromParties([...second.parties])
    const mobileToken = map.entries.find((entry) => entry.original === MOBILE)?.token
    const aadhaarToken = map.entries.find((entry) => entry.original === AADHAAR)?.token
    expect(mobileToken).toBe('[[PARTY_3]]')
    expect(aadhaarToken).toBe('[[PARTY_4]]')
    const mobileText = `Call ${MOBILE}.`
    const aadhaarText = `ID ${AADHAAR}.`
    expect(mask(mobileText, map)).toBe('Call [[PARTY_3]].')
    expect(mask(aadhaarText, map)).toBe('ID [[PARTY_4]].')
    expect(unmask(mask(mobileText, map), map)).toBe(mobileText)
    expect(unmask(mask(aadhaarText, map), map)).toBe(aadhaarText)
  })
})
