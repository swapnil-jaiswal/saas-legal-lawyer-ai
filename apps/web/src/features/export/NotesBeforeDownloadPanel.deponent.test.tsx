// The deponent-particulars note in the download panel, in English and in Hindi: one sentence per missing particular,
// with the register row the blank is filled in at. Invented words only.
import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { DownloadNote } from '@arzi/core/notesBeforeDownload'
import { UiLangProvider } from '../../i18n/language'
import { NotesBeforeDownloadPanel } from './NotesBeforeDownloadPanel'

const note = (detail: 'name' | 'age' | 'parentage' | 'address'): DownloadNote => ({
  key: ['deponent_particulars', 'party_register', 'd-1', detail].join('|'),
  kind: 'deponent_particulars', place: 'Party register, row 3', sectionId: 'party_register', itemId: 'd-1',
  detail, fingerprint: '0123456789abcdef', document: 'petition',
})

const draw = (lang: 'en' | 'hi'): string => {
  const notes = [note('age'), note('parentage'), note('address')]
  const { unmount } = render(
    <UiLangProvider value={lang}>
      <NotesBeforeDownloadPanel notes={notes} left={[]} onOpen={vi.fn()} onLeave={vi.fn()} onRestore={vi.fn()} />
    </UiLangProvider>,
  )
  const text = screen.getByRole('list', { name: lang === 'hi' ? 'बातें' : 'Notes' }).textContent ?? ''
  unmount()
  return text
}

describe('the notes before a download: a blank deponent particular', () => {
  it('says each missing particular in English', () => {
    const text = draw('en')
    expect(text).toContain("The deponent's age is blank in the affidavit's opening line.")
    expect(text).toContain("The deponent's parentage is blank in the affidavit's opening line.")
    expect(text).toContain("The deponent's address is blank in the affidavit's opening line.")
    expect(text).toContain('Party register, row 3')
  })

  it('says the deponent name is blank in English and in Hindi', () => {
    const text = (lang: 'en' | 'hi'): string => {
      const { unmount } = render(
        <UiLangProvider value={lang}>
          <NotesBeforeDownloadPanel notes={[note('name')]} left={[]} onOpen={vi.fn()} onLeave={vi.fn()} onRestore={vi.fn()} />
        </UiLangProvider>,
      )
      const out = screen.getByRole('list', { name: lang === 'hi' ? 'बातें' : 'Notes' }).textContent ?? ''
      unmount()
      return out
    }
    expect(text('en')).toContain("The deponent's name is blank in the affidavit's opening line.")
    expect(text('hi')).toContain('शपथपत्र की शुरुआती पंक्ति में शपथकर्ता का नाम खाली है।')
  })

  it('says each missing particular in Hindi, with the row named in Hindi as well', () => {
    const text = draw('hi')
    expect(text).toContain('शपथपत्र की शुरुआती पंक्ति में शपथकर्ता की आयु खाली है।')
    expect(text).toContain('शपथपत्र की शुरुआती पंक्ति में शपथकर्ता के माता-पिता का नाम खाली है।')
    expect(text).toContain('शपथपत्र की शुरुआती पंक्ति में शपथकर्ता का पता खाली है।')
    expect(text).toContain('पक्षकार रजिस्टर, पंक्ति 3')
    expect(text).not.toContain('Party register')
  })
})
