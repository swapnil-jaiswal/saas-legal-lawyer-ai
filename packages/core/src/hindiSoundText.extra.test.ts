// Extra tests of piece S4B-2, beside the planner's. The runs that are copied as they are, the damaged bracket, the
// caret in a protected run and the order of the forms are checked here; the planner's file checks the rest.
import { describe, expect, it } from 'vitest'
import { convertHindiSound, hindiSoundEdit, hindiWordChoices } from './hindiSoundText'

describe('the runs that are copied as they are', () => {
  it('copies a mask before the placeholder inside it, and a placeholder before its bracket', () => {
    expect(convertHindiSound('[[PARTY_1]]')).toBe('[[PARTY_1]]')
    expect(convertHindiSound('[PARTY_1]')).toBe('[PARTY_1]')
    expect(convertHindiSound('{name}')).toBe('{name}')
    // The inner placeholder is part of the mask, so nothing of it is read as a word.
    expect(convertHindiSound('[[[PARTY_1]]]')).toContain('[[[PARTY_1]]]')
  })

  it('copies an address and a file name of every ending the contract names', () => {
    for (const ending of ['docx', 'doc', 'pdf', 'txt', 'rtf', 'odt', 'xlsx', 'csv', 'png', 'jpg', 'jpeg']) {
      const name = `orders_2026.${ending}`
      expect(convertHindiSound(`bheja ${name} aaj`), name).toContain(name)
    }
    expect(convertHindiSound('see www.example.com/a today')).toContain('www.example.com/a')
    expect(convertHindiSound('see http://example.com today')).toContain('http://example.com')
    expect(convertHindiSound('mail advocate@example.com aaj')).toContain('advocate@example.com')
  })

  it('does not let a damaged bracket swallow the rest of the field', () => {
    for (const damaged of ['[[PARTY_1', '[[', ']]', '[PARTY_1', '{name', '[[[PARTY_1]']) {
      const field = `${damaged} kal ghar`
      expect(() => convertHindiSound(field), damaged).not.toThrow()
      expect(convertHindiSound(field), damaged).toContain('घर')
    }
    expect(convertHindiSound('[[', { digits: 'devanagari' })).toBe('[[')
    expect(convertHindiSound(']]')).toBe(']]')
  })

  it('never reads a bracket that runs across a line break as a run', () => {
    const field = '[PARTY_1\nkal] ghar'
    expect(convertHindiSound(field)).toContain('घर')
    expect(convertHindiSound(field)).toContain('[PARTY_1')
  })
})

describe('digits', () => {
  it('leaves a run of digits as typed and follows the draft when it asks for Devanagari', () => {
    expect(convertHindiSound('din 2026 kal')).toBe('दिन 2026 कल')
    expect(convertHindiSound('din 2026 kal', { digits: 'devanagari' })).toBe('दिन २०२६ कल')
  })

  it('never touches a digit that stands inside an address or a file name', () => {
    expect(convertHindiSound('a2026.docx', { digits: 'devanagari' })).toBe('a2026.docx')
    expect(convertHindiSound('https://example.com/2026', { digits: 'devanagari' })).toBe('https://example.com/2026')
    expect(convertHindiSound('advocate@example.com', { digits: 'devanagari' })).toBe('advocate@example.com')
  })

  it('turns the letters of a word that sits beside a run of digits, and the digits follow the draft', () => {
    expect(convertHindiSound('writ123')).toContain('123')
    expect(convertHindiSound('writ123', { digits: 'devanagari' })).toContain('१२३')
    expect(convertHindiSound('kal|3')).toBe('कल।3')
  })
})

describe('letters, capitals and stops', () => {
  it('keeps a word with a capital letter and turns its neighbour', () => {
    expect(convertHindiSound('Kal kal')).toBe('Kal कल')
    expect(convertHindiSound('nyayalaya Ghar')).toBe('न्यायालय Ghar')
  })

  it('turns only the letters of a word that mixes letters and punctuation', () => {
    expect(convertHindiSound('kal, ghar.')).toBe('कल, घर.')
    expect(convertHindiSound('(kal)')).toBe('(कल)')
  })

  it('writes one danda for one bar, two for two, and keeps a full stop', () => {
    expect(convertHindiSound('kal||ghar.')).toBe('कल।।घर.')
    expect(convertHindiSound('kal|ghar')).toBe('कल।घर')
  })
})

describe('a second run over its own output', () => {
  it('changes nothing', () => {
    const fields = [
      'kal ghar jaana.',
      '[[PARTY_1]] ne [PARTY_1] ko orders.docx bheja',
      'see https://example.com/a?b=1, then kal',
      'din 2026 | kal 7',
      'Kal | 3',
    ]
    for (const field of fields) {
      const once = convertHindiSound(field, { digits: 'devanagari' })
      expect(convertHindiSound(once, { digits: 'devanagari' }), field).toBe(once)
    }
  })
})

describe('the caret of one typing step', () => {
  it('leaves a caret inside a protected run where it was', () => {
    const field = '[[PARTY_1]] kal'
    const after = hindiSoundEdit(field, 5)
    expect(after.caret).toBe(5)
    expect(after.text.slice(0, after.caret)).toBe('[[PAR')
  })

  it('gives a whole number for every caret it is given', () => {
    for (const caret of [Number.NaN, Number.POSITIVE_INFINITY, -7, 0.4, 2.6, 1e12]) {
      const after = hindiSoundEdit('kal ghar', caret)
      expect(Number.isInteger(after.caret), String(caret)).toBe(true)
      expect(after.caret, String(caret)).toBeGreaterThanOrEqual(0)
      expect(after.caret, String(caret)).toBeLessThanOrEqual(after.text.length)
    }
    expect(hindiSoundEdit('kal ghar', 0).caret).toBe(0)
  })
})

describe('the forms of one word', () => {
  it('lists the forms in the order of the contract, the typed form first', () => {
    const order = ['as_typed', 'long', 'halant', 'anusvara', 'chandrabindu', 'nukta', 'retroflex'] as const
    const ids = hindiWordChoices('kataab').map((choice) => choice.id)
    expect(ids[0]).toBe('as_typed')
    expect(ids).toEqual(order.filter((id) => ids.includes(id)))
  })

  it('offers a nukta only for a sound that has one', () => {
    expect(hindiWordChoices('kal').map((choice) => choice.id)).not.toContain('nukta')
    expect(hindiWordChoices('tal').map((choice) => choice.id)).not.toContain('nukta')
    expect(hindiWordChoices('kagaz').map((choice) => choice.id)).toContain('nukta')
    expect(hindiWordChoices('faqir').map((choice) => choice.id)).toContain('nukta')
  })

  it('offers retroflex letters only for t, th, d, dh and n', () => {
    expect(hindiWordChoices('kam').map((choice) => choice.id)).not.toContain('retroflex')
    expect(hindiWordChoices('tal').map((choice) => choice.id)).toContain('retroflex')
    expect(hindiWordChoices('dhan').map((choice) => choice.id)).toContain('retroflex')
  })

  it('gives the word alone when the scheme has nothing else to offer', () => {
    expect(hindiWordChoices('Section')).toEqual([{ id: 'as_typed', devanagari: 'Section' }])
    expect(hindiWordChoices('advocate@example.com')).toEqual([
      { id: 'as_typed', devanagari: 'advocate@example.com' },
    ])
    expect(hindiWordChoices('2026')).toEqual([{ id: 'as_typed', devanagari: '2026' }])
  })

  it('never throws and never repeats itself on hostile input', () => {
    for (const word of ['', '\u0000', '\u094D', '[[', ']]', '||', 'aa'.repeat(400), '\u0915\u0932']) {
      const choices = hindiWordChoices(word)
      expect(choices[0]?.id, word.slice(0, 8)).toBe('as_typed')
      const forms = choices.map((choice) => choice.devanagari)
      expect(new Set(forms).size).toBe(forms.length)
    }
  })
})
