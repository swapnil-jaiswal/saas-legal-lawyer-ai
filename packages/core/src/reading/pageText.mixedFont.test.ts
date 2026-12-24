// A page typed in an old Hindi font stays unread when a stamp or a page number on it is in Unicode. Invented text only.
import { describe, expect, it } from 'vitest'
import { pageStatus } from './pageText'

const legacy = "bl U;k;ky; esa nk;j fd;k x;k ;kph i= ds vk/kkj ij ;g vkns'k ikfjr fd;k tkrk gSA "

describe('old font Hindi beside a little Unicode', () => {
  it('is not counted as read', () => {
    expect(pageStatus(`पृष्ठ १२\n${legacy.repeat(3)}`)).toBe('unreadable')
  })
  it('leaves a Unicode Hindi page with English words read', () => {
    expect(pageStatus('याचिकाकर्ता ने McKinsey, iPhone, WhatsApp, YouTube और LinkedIn का उल्लेख किया है।')).toBe('read')
  })
})
