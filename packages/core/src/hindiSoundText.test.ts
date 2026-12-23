// Piece S4B-2: a whole field by sound, the caret and the forms of a word. Fails today: hindiSoundText.ts is a stub.
import { describe, expect, it } from 'vitest'
import { hindiSoundWord } from './hindiSound'
import { convertHindiSound, hindiSoundEdit, hindiWordChoices } from './hindiSoundText'

describe('a whole field by sound', () => {
  it('converts the words of a sentence and keeps its stops and spaces', () => {
    // A long aa is typed as aa: jaanaa is जाना, and jaana would be जान (the scheme's own rule, stated in the test of
    // hindiSound.ts: kaa is का, kal is कल).
    expect(convertHindiSound('kal ghar jaanaa.')).toBe('कल घर जाना.')
    expect(convertHindiSound('nyayalaya kal band rahega')).not.toContain('nyayalaya')
  })

  it('never touches a mask, a placeholder or a file name', () => {
    const text = '[[PARTY_1]] ne [PARTY_1] ko orders.docx bheja'
    const out = convertHindiSound(text)
    expect(out).toContain('[[PARTY_1]]')
    expect(out).toContain('[PARTY_1]')
    expect(out).toContain('orders.docx')
    expect(out).toContain(' भेज')
  })

  it('leaves an email address and a web address as they are', () => {
    const text = 'mail advocate@example.com or see https://example.com/a?b=1'
    const out = convertHindiSound(text)
    // The two addresses are copied exactly; the words around them are words, and they are read like any other word
    // (the mask test above expects exactly that of the words beside a mask).
    expect(out).toContain('advocate@example.com')
    expect(out).toContain('https://example.com/a?b=1')
    expect(out).not.toContain('mail ')
    expect(out).not.toContain('or see')
  })

  it('leaves a word with a capital letter in English', () => {
    expect(convertHindiSound('IPC Section 106')).toBe('IPC Section 106')
    expect(convertHindiSound('kal')).toBe('कल')
    expect(convertHindiSound('Kal')).toBe('Kal')
  })

  it('keeps a capitalised word with an apostrophe whole', () => {
    expect(convertHindiSound("Hon'ble Court")).toBe("Hon'ble Court")
    expect(convertHindiSound("Sharma's")).toBe("Sharma's")
    expect(convertHindiSound("Petitioner's")).toBe("Petitioner's")
    expect(convertHindiSound("State's")).toBe("State's")
  })

  it('follows the draft for the digits and leaves them alone by default', () => {
    expect(convertHindiSound('din 3')).toBe('दिन 3')
    expect(convertHindiSound('din 3', { digits: 'devanagari' })).toBe('दिन ३')
    expect(convertHindiSound('din 3', { digits: 'latin' })).toBe('दिन 3')
    // A year inside an address or a file name is part of that run and is not touched.
    expect(convertHindiSound('a2026.docx', { digits: 'devanagari' })).toBe('a2026.docx')
  })

  it('writes the danda for a typed bar', () => {
    expect(convertHindiSound('kal | aaj')).toContain('।')
  })

  it('is idempotent on its own output, so a field converted twice does not move', () => {
    const once = convertHindiSound('nyayalaya kal band rahega')
    expect(convertHindiSound(once)).toBe(once)
  })

  it('never throws on hostile input', () => {
    const hostile = ['', ' ', '\u0000', '[[', ']]', '[[PARTY_', '@', 'http://', 'a.b', 'क', 'न्याय', '{{name}}',
      'x'.repeat(2000), '<b>nyayalaya</b>', '\\u0000kal', '**kal**']
    for (const text of hostile) expect(() => convertHindiSound(text), JSON.stringify(text.slice(0, 16))).not.toThrow()
    expect(convertHindiSound('')).toBe('')
    expect(convertHindiSound(' ')).toBe(' ')
    expect(convertHindiSound('क')).toBe('क')
  })
})

describe('one typing step and the caret', () => {
  it('puts the caret at the end of the converted text before it', () => {
    // 'kal ' is four letters, and कल with its space is three places.
    const after = hindiSoundEdit('kal ', 4)
    expect(after.text).toBe('कल ')
    expect(after.caret).toBe(3)
  })

  it('keeps the text after the caret and converts the whole word once', () => {
    const after = hindiSoundEdit('kalam', 3)
    expect(after.text).toBe('कलम')
    // कल is two places, so the caret stands after the ल.
    expect(after.caret).toBe(2)
    expect(after.text.slice(0, after.caret)).toBe('कल')
  })

  it('brings a caret outside the field to the nearer end', () => {
    expect(hindiSoundEdit('kal', -3)).toEqual({ text: 'कल', caret: 0 })
    expect(hindiSoundEdit('kal', 99)).toEqual({ text: 'कल', caret: 2 })
  })

  it('never throws on hostile input', () => {
    for (const caret of [Number.NaN, -1, 0, 5, 1e9]) {
      expect(() => hindiSoundEdit('kal', caret), String(caret)).not.toThrow()
    }
    const nan = hindiSoundEdit('kal', Number.NaN)
    expect(nan.text).toBe('कल')
    expect(Number.isInteger(nan.caret)).toBe(true)
  })
})

describe('the forms of one word', () => {
  it('offers the form the scheme gives first and the long vowels beside it', () => {
    const choices = hindiWordChoices('kal')
    expect(choices[0]).toEqual({ id: 'as_typed', devanagari: 'कल' })
    expect(choices.map((choice) => choice.devanagari)).toContain('काल')
    expect(choices.map((choice) => choice.id)).toContain('long')
  })

  it('offers the halant at the end, the anusvara and the chandrabindu', () => {
    const ids = hindiWordChoices('kam').map((choice) => choice.id)
    expect(ids).toContain('halant')
    expect(ids).toContain('anusvara')
    expect(ids).toContain('chandrabindu')
    const halant = hindiWordChoices('kam').find((choice) => choice.id === 'halant')
    expect(halant?.devanagari.endsWith('\u094D')).toBe(true)
    const anusvara = hindiWordChoices('kam').find((choice) => choice.id === 'anusvara')
    expect(anusvara?.devanagari).toContain('\u0902')
    const chandrabindu = hindiWordChoices('kam').find((choice) => choice.id === 'chandrabindu')
    expect(chandrabindu?.devanagari).toContain('\u0901')
  })

  it('offers the retroflex letters and the nukta', () => {
    const retro = hindiWordChoices('tal').find((choice) => choice.id === 'retroflex')
    expect(retro?.devanagari.startsWith('ट')).toBe(true)
    const nukta = hindiWordChoices('kagaz').find((choice) => choice.id === 'nukta')
    expect(nukta?.devanagari).toContain('\u093C')
  })

  it('lists every form once, all of them Devanagari and different from the first', () => {
    const choices = hindiWordChoices('nyayalaya')
    const forms = choices.map((choice) => choice.devanagari)
    expect(new Set(forms).size).toBe(forms.length)
    expect(choices[0]?.devanagari).toBe(hindiSoundWord('nyayalaya'))
    for (const choice of choices.slice(1)) expect(choice.devanagari).not.toBe(choices[0]?.devanagari)
  })

  it('gives the word alone for a word it never converts', () => {
    expect(hindiWordChoices('SHARMA')).toEqual([{ id: 'as_typed', devanagari: 'SHARMA' }])
    expect(hindiWordChoices('[[PARTY_1]]')).toEqual([{ id: 'as_typed', devanagari: '[[PARTY_1]]' }])
    expect(hindiWordChoices('')).toEqual([{ id: 'as_typed', devanagari: '' }])
  })

  it('never throws on hostile input', () => {
    for (const text of ['', '\u0000', 'a'.repeat(500), 'कल', '{{x}}', '||']) {
      expect(() => hindiWordChoices(text), JSON.stringify(text.slice(0, 12))).not.toThrow()
    }
  })
})
