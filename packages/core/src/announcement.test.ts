// Admin page LATER item (12): the announcement check shared by relay and site. Contract tests (AL-0), red until
// AL-2 builds announcement.ts.
import { describe, expect, it } from 'vitest'
import { ANNOUNCEMENT_MAX_CHARS } from './apiAdminLater'
import { announcementId, announcementText } from './announcement'

describe('announcementText', () => {
  it('keeps plain one-line text, trimmed; empty stays empty', () => {
    expect(announcementText('  Office closed on Monday.  ')).toBe('Office closed on Monday.')
    expect(announcementText('')).toBe('')
    expect(announcementText('   ')).toBe('')
    expect(announcementText('सोमवार को कार्यालय बंद रहेगा।')).toBe('सोमवार को कार्यालय बंद रहेगा।')
    expect(announcementText('Fees revised: 10% off (till 5 pm).')).toBe('Fees revised: 10% off (till 5 pm).')
  })

  it('refuses links, markup, line breaks and control characters', () => {
    for (const bad of ['See https://example.com', 'HTTP://EXAMPLE.COM', 'go to www.example.com', 'javascript:alert(1)',
      'data:text/html,x', 'mailto:advocate@example.com', '<b>bold</b>', 'a > b', 'two\nlines', 'cr\rhere', 'tab\there',
      'nul\u0000x', 'bidi\u202ex']) {
      expect(announcementText(bad), JSON.stringify(bad)).toBeNull()
    }
  })

  it('refuses links, markup and invisible tricks in Unicode form (AR-opus H2 probes)', () => {
    const tricks = [
      'https\u200B://evil.example/x', // zero-width space inside the scheme
      'www\u2060.evil.example', // word joiner
      'ht\u00ADtps://x.example', // soft hyphen
      'ｈｔｔｐｓ：／／evil.example', // fullwidth link words
      '＜script＞x', // fullwidth markup
      'login at evil.example/arzi', // bare domain with a path
      'tag \u{E0041}\u{E0042}', // tag characters
      'Office \uFEFFclosed', // BOM inside the text
      'a' + '\u0336'.repeat(150), // stacked combining marks
      'h\u200Bttps://example.com',
      '\u200B',
    ]
    for (const bad of tricks) {
      expect(announcementText(bad), JSON.stringify(bad)).toBeNull()
    }
  })

  it('refuses real domains with a known TLD (LW-1 N2)', () => {
    for (const bad of ['evil.example/x', 'login at evil.example', 'www.x.in', 'site.co.in']) {
      expect(announcementText(bad), JSON.stringify(bad)).toBeNull()
    }
  })

  it('refuses short links, any TLD with a path, more TLDs, punctuation after a domain and other dots (LR reviews)', () => {
    for (const bad of [
      'bit.ly/x', 'goo.gl/x', 'evil.ru/x', 'evil.click/x', 'login at evil.co.uk', 'pay at bank.uk', 'pay at sbi.bank',
      'pay at upi.link', 'evil.shop', 'evil.ai', 'evil.top', 'visit evil.com.', 'pay at evil.com, today', '(evil.com)',
      'evil.com!', 'pay at bank.in.', 'evil.com.au', 'evil\u3002com/x', 'evil\uFF61com/x', 'evil.भारत', 'evil.рф',
      'evil.xn--p1ai', 'evil.com', 'x.co.in/a', 'pay at bank.in', 'evil.top?q=1', 'evil.example:8080',
      'rb.gy/x', 'is.gd/x', 'youtu.be/x', 'forms.gle/x', 'evil.win/x', 'evil.win?x', 'evil.win#x', 'evil.win:443',
      'evil.win\\pay', 'visit 203.0.113.5/pay', 'pay at 203.0.113.5:8080', 'pay at 203.0.113.5', 't.co/x',
      'evil.org.uk', 'M/s.ABC.com', 's.id/x', 'sh.st/x', 'file.io/x', 'pay at ref.top today', 'mr.com', 'no.com/x',
      'evil.no.com', 'app.x.com', 'go.x.com/pay', 'foo.t.co/x', 'mr.win/pay', 'S.ID/x', 'no.co:8080', 'smt.click',
      'सरकार.भारत/pay', 'пример.рф/x', 'пример.рф:8080', 'go 1.1.1.1/x',
    ]) {
      expect(announcementText(bad), JSON.stringify(bad)).toBeNull()
    }
  })

  it('keeps Indian-English abbreviations with no space after the dot (LW-1 N2)', () => {
    for (const ok of [
      'Mob.No:12345 for queries.',
      'Ct.No:5 from Monday.',
      'Ph.No:12-345 is the office line.',
      'Mr.Sharma/Ms.Verma will take questions.',
      'Dr.Sharma/Dr.Gupta on leave.',
      'File No.Admin/12/2026 is closed.',
      'Ref.No.Estt/45/2026 dated 01.01.2027.',
      'Crl.Rev/12/2026 is listed.',
      'P.S.Saket/New Delhi.',
      'Is Mr.Sharma?',
      'Who appears for Mr.Sharma?',
      'डॉ.शर्मा/श्री वर्मा उपलब्ध रहेंगे।',
      'Crl.App. No.12/2026 is listed.',
      'Crl.App.No.12/2026 is listed.',
      'Misc.App. 4/2026 is listed.',
      'Rev.Fr.Thomas will attend.',
      'Mr.De Souza will attend.',
      'Punjab Natl.Bank matter.',
      'The Delhi Co-op.Bank Ltd. matter.',
      'Adv.Pro bono panel.',
      'From 10.30 a.m.to 1 p.m.',
      'आदेश जारी हुआ है.भारत सरकार की अधिसूचना देखें।',
      'Sec.302 IPC, i.e. murder; viz. the charge.',
      "Hon'ble Court, O.A.No.12/2026 and W.P.(C) 123/2026 on 01.01.2027.",
      'Sec.to be read with Art.14.',
      'M/s.ABC/123 is the file.',
      'Para 4.1.2.3 of the order applies.',
      'Clause 12.3.4.5 is amended.',
      'Rule 3.1.2.4 r/w Rule 5.',
      'Item 1.1.1.1 on the list.',
      'As per para 10.2.3.4, file now.',
      'Sub-clause (iv) of 7.2.1.3 applies.',
      'सरकार.भारत',
      'See para 3.1.2.10 now.',
      'पैरा 4.1.2.3 देखें।',
      'Sr.No:12 is listed.',
      'Dy.No:1234/2026 is the diary number.',
      'Prof.Rao/Dr.Iyer will attend.',
      'Spl.Judge/CBI Court tomorrow.',
      'Vol.II/Part.III of the record.',
      'Sec.In force from today.',
      'F.No.TO/123/2026 is closed.',
      'Sh.Dev Kumar will attend.',
      'Mr.Sharma will take questions on Monday.',
      'Please read the S.No column carefully.',
      'No.of drafts per month is now 40.',
      'The rule applies w.e.f. 1 April.',
      'Fee is Rs.500 per draft.',
      'e.g. 5.30 p.m. at the office.',
      'Mr.Sharma: please call the office.',
      'Hearing at 10.30 a.m., Court No.4.',
    ]) {
      expect(announcementText(ok), JSON.stringify(ok)).toBe(ok)
    }
  })

  it('keeps explicit paragraph citations with a three-digit part, and still refuses a numeric host with a path or port', () => {
    for (const ok of [
      'See Para 101.1.2.3 of the order',
      'Paragraph 101.1.2.3 applies.',
      'See para. 101.1.2.3 now.',
      'Read ¶ 101.1.2.3 before the hearing.',
      'Read ¶101.1.2.3 before the hearing.',
    ]) {
      expect(announcementText(ok), JSON.stringify(ok)).toBe(ok)
    }
    for (const bad of ['Para 101.1.2.3/x', 'Para 101.1.2.3:8080', 'go 101.1.2.3/pay', 'pay at 203.0.113.5']) {
      expect(announcementText(bad), JSON.stringify(bad)).toBeNull()
    }
  })

  it('normalises with NFKC and returns the normalised text that was checked', () => {
    expect(announcementText('  Ｆees １０％ off  ')).toBe('Fees 10% off')
    expect(announcementText('\u3000Office closed.\u3000')).toBe('Office closed.')
  })

  it('keeps Hindi (Devanagari), including nukta letters with a vowel sign and anusvara (three marks after NFKC)', () => {
    for (const ok of ['क्षेत्र', 'हिंदी', 'सूचना', 'न्यायालय की अवकाश सूची।', 'कृपया सूचना ध्यान से पढ़ें।', 'ज़िंदगी', 'बढ़ें', 'पड़ें', 'प\u093C\u0947\u0902']) {
      expect(announcementText(ok), JSON.stringify(ok)).toBe(ok)
    }
  })

  it('keeps ordinary English, digits, dates, rupee amounts and punctuation', () => {
    for (const ok of [
      'Office closed on Monday.',
      'Court closed 25 Dec; filings resume 26 Dec.',
      'Fee: ₹500 from 1 Jan 2027 (No. 12).',
      'Office 101, Sector 12; 9 am to 5 pm.',
    ]) {
      expect(announcementText(ok), JSON.stringify(ok)).toBe(ok)
    }
  })

  it('counts code points, not UTF-16 halves', () => {
    expect(announcementText('x'.repeat(ANNOUNCEMENT_MAX_CHARS))).toHaveLength(ANNOUNCEMENT_MAX_CHARS)
    expect(announcementText('x'.repeat(ANNOUNCEMENT_MAX_CHARS + 1))).toBeNull()
    const emoji = '\u{1F600}'.repeat(ANNOUNCEMENT_MAX_CHARS)
    expect(announcementText(emoji)).toBe(emoji)
    expect(announcementText(emoji + 'x')).toBeNull()
  })
})

describe('announcementId', () => {
  it('8 lowercase hex characters, stable, different for different text', () => {
    const a = announcementId('Office closed on Monday.')
    expect(a).toMatch(/^[0-9a-f]{8}$/)
    expect(announcementId('Office closed on Monday.')).toBe(a)
    expect(announcementId('Office closed on Tuesday.')).not.toBe(a)
    expect(announcementId('\u{1F600}')).toMatch(/^[0-9a-f]{8}$/)
  })

  it('is FNV-1a 32-bit of the UTF-8 bytes', () => {
    expect(announcementId('')).toBe('811c9dc5')
    expect(announcementId('a')).toBe('e40c292c')
  })
})

describe('announcementText edge cases', () => {
  it('reads only blanks as empty: spaces, tabs at the ends, no-break and ideographic spaces', () => {
    for (const raw of ['', ' ', '\t', ' \t ', '\u00A0', '\u3000', ' \u00A0\u3000 ']) expect(announcementText(raw), JSON.stringify(raw)).toBe('')
  })

  it('trims blanks at the ends but refuses a tab or a line break inside the line', () => {
    expect(announcementText('\t Office closed on Monday. \u00A0')).toBe('Office closed on Monday.')
    expect(announcementText('Office\tclosed')).toBeNull()
    expect(announcementText('Office\nclosed')).toBeNull()
    expect(announcementText('Office\r\nclosed')).toBeNull()
    expect(announcementText('Office\u2028closed')).toBeNull()
  })

  it('keeps a line of exactly the limit and refuses one character more, counted after trimming', () => {
    const full = 'a'.repeat(ANNOUNCEMENT_MAX_CHARS)
    expect(announcementText(full)).toBe(full)
    expect(announcementText(`   ${full}   `)).toBe(full)
    expect(announcementText(`${full}b`)).toBeNull()
    expect(announcementText('a'.repeat(ANNOUNCEMENT_MAX_CHARS * 50))).toBeNull()
  })

  it('counts Hindi by code points: a full line of Devanagari is kept, one more is refused', () => {
    const hindi = 'क'.repeat(ANNOUNCEMENT_MAX_CHARS)
    expect(announcementText(hindi)).toBe(hindi)
    expect(announcementText(`${hindi}क`)).toBeNull()
  })

  it('keeps a line that mixes English and Hindi, digits and a rupee amount', () => {
    const mixed = 'Office closed on Monday / सोमवार को कार्यालय बंद रहेगा। Fees ₹ 1,500 due by 05.01.2027.'
    expect(announcementText(mixed)).toBe(mixed)
    expect(announcementText(`  ${mixed}  `)).toBe(mixed)
  })

  it('still refuses a link or markup hidden in a mixed English and Hindi line', () => {
    expect(announcementText('सोमवार को कार्यालय बंद रहेगा, see evil.com/x')).toBeNull()
    expect(announcementText('सोमवार को <b>कार्यालय</b> बंद')).toBeNull()
  })
})
