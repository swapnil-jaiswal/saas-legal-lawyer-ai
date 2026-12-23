import { describe, expect, it } from 'vitest'
import { CHEQUE_BOX_KEYS } from './contract'

describe('the cheque date box', () => {
  it('keeps both box dates, the bank information before the receipt', () => {
    expect(CHEQUE_BOX_KEYS).toEqual(['bank_information_date', 'notice_received_date'])
  })
})
