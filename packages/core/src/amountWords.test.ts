// The amount reader for the typed cheque amount, and the words the amount check shows.
import { describe, expect, it } from 'vitest'
import { UI_CATALOGUE } from './i18n'
import { readAmount } from './amountWords'

describe('amount reading', () => {
  it('reads only a whole figure in digits with the allowed wrappers', () => {
    expect(readAmount('Rs 5,00,000')).toEqual({ value: 500000, complete: true })
    expect(readAmount('5,00,000.25')).toEqual({ value: 500000.25, complete: true })
    expect(readAmount('Rupees 500000 only')).toEqual({ value: 500000, complete: true })
    expect(readAmount('रु. 5,00,000 मात्र')).toEqual({ value: 500000, complete: true })
    expect(readAmount('5,00,000/- केवल')).toEqual({ value: 500000, complete: true })
    expect(readAmount('रुपये 5,00,000')).toEqual({ value: 500000, complete: true })
    expect(readAmount('INR 1,25,000')).toEqual({ value: 125000, complete: true })
    expect(readAmount('Rs.\u00a01,25,000')).toEqual({ value: 125000, complete: true })
    expect(readAmount('रुपये\u00a05,00,000')).toEqual({ value: 500000, complete: true })
    expect(readAmount('1,25,000 only only')).toEqual({ value: null, complete: false })
    expect(readAmount('1,25,000 मात्र only')).toEqual({ value: null, complete: false })
    expect(readAmount('5,00,000 only (/-)')).toEqual({ value: 500000, complete: true })
    expect(readAmount('5,00,000 (/-) मात्र')).toEqual({ value: 500000, complete: true })
    expect(readAmount('5,00,000 (6,00,000)')).toEqual({ value: null, complete: false })
    expect(readAmount('5,00,000 (50,000)')).toEqual({ value: null, complete: false })
    expect(readAmount('5,00,000 (₹ 1,00,000)')).toEqual({ value: null, complete: false })
    expect(readAmount('5,00,000 (५,००,०००)')).toEqual({ value: null, complete: false })
    expect(readAmount('Rs\n50,000')).toEqual({ value: null, complete: false })
    expect(readAmount('₹5,00,000 (Rupees five lakh only)')).toEqual({ value: null, complete: false })
    expect(readAmount('Rs 50,000 (Rupees one lakh only)')).toEqual({ value: null, complete: false })
    expect(readAmount('5,00,000 (पाँच लाख)')).toEqual({ value: null, complete: false })
    expect(readAmount('5,00,000 (a) (b)')).toEqual({ value: null, complete: false })
    expect(readAmount('5,00,000 15 days')).toEqual({ value: null, complete: false })
  })

  it('reads a figure with a scale word as its exact value in rupees, or leaves it unread when unclear', () => {
    expect(readAmount('1.5 lakh')).toEqual({ value: 150000, complete: true })
    expect(readAmount('1.5 लाख रुपये')).toEqual({ value: 150000, complete: true })
    expect(readAmount('2.25 crore')).toEqual({ value: 22500000, complete: true })
    expect(readAmount('5 lakh')).toEqual({ value: 500000, complete: true })
    expect(readAmount('Rs. 1.5 lakh only')).toEqual({ value: 150000, complete: true })
    expect(readAmount('Rupees 2.25 crore/-')).toEqual({ value: 22500000, complete: true })
    expect(readAmount('1.125 lakh')).toEqual({ value: 112500, complete: true })
    expect(readAmount('1.5 thousand')).toEqual({ value: 1500, complete: true })
    expect(readAmount('2.5 करोड़')).toEqual({ value: 25000000, complete: true })
    expect(readAmount('1.23456789 lakh')).toEqual({ value: null, complete: false })
    expect(readAmount('1.5 lakhs 2')).toEqual({ value: null, complete: false })
    expect(readAmount('1.5 kind')).toEqual({ value: null, complete: false })
  })

  it('has the amount check words in English and Hindi through the catalogue', () => {
    for (const key of ['export_panel.detail.amount_check_demand', 'export_panel.detail.cheque_amount',
      'export_panel.detail.demand_amount', 'export_panel.places.cheque_demand_amount']) {
      const entry = UI_CATALOGUE[key]
      expect(entry, key).toBeDefined()
      expect(entry?.en, key).not.toBe('')
      expect(entry?.hi, key).toMatch(/[\u0900-\u097F]/)
    }
    expect(UI_CATALOGUE['export_panel.detail.amount_check_demand']?.en)
      .toBe('Check the amount in the demand yourself')
  })
})
