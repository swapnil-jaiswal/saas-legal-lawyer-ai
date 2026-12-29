// The layout warning tells the advocate something they can do in this app; there is no template screen to confirm.
import { describe, expect, it } from 'vitest'
import { messageFor, messageIn } from './messages'

describe('the layout warning is not a dead end', () => {
  it('does not tell the advocate to confirm the format in a template', () => {
    expect(messageFor('format_unconfirmed')).not.toMatch(/confirm it in the template/i)
    expect(messageIn('hi', 'format_unconfirmed')).not.toMatch(/प्रारूप में उसकी पुष्टि करें/)
    expect(messageFor('format_unconfirmed')).toMatch(/printed file/i)
    expect(messageFor('template_unconfirmed')).not.toMatch(/confirm it in the template/i)
  })
})
