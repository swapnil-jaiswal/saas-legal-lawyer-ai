// The layout values nobody has confirmed stand in Settings, under their own heading; the Check and download page
// names the layout once and never lists them.
import { render, screen, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { renderHindi } from '../../i18n/testing'
import { UnconfirmedLayoutList } from './UnconfirmedLayoutList'

afterEach(cleanup)

describe('the unconfirmed layout values in Settings', () => {
  it('names each unconfirmed value under its heading', () => {
    render(<UnconfirmedLayoutList paths={['margins.topMm', 'body.fontFamily']} />)
    expect(screen.getByText('Not confirmed values')).toBeVisible()
    expect(screen.getByText('margins.topMm')).toBeVisible()
    expect(screen.getByText('body.fontFamily')).toBeVisible()
  })

  it('shows nothing when every value is confirmed', () => {
    const { container } = render(<UnconfirmedLayoutList paths={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('speaks Hindi on a Hindi screen', () => {
    renderHindi(<UnconfirmedLayoutList paths={['margins.topMm']} />)
    expect(screen.getByText('जो मान पुष्ट नहीं हैं')).toBeVisible()
  })
})
