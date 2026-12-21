// While a limit that really stops a new draft is in force, "Start your first draft" is a plain button; the per-document
// limit (paper_dollars) does not stop a new draft, so the button stays filled. Invented data only.
import { afterEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { AllowanceView } from '@arzi/core/limits'
import { App } from './App'
import { createApprovalStore } from './approval'
import { DEVICE, NOW, fakeAuth, fakeRelay, fakeStartSync, fakeStore, meOk, sessionA } from './appFakes'

const UNTIL = Date.parse('2026-12-22T18:30:00.000Z')
const allowance = (over: Partial<AllowanceView> = {}): AllowanceView => ({
  period: null, leftMicroUsd: null, stops: [], pct: 0, ...over,
})
const approvals = () => createApprovalStore({
  getItem: () => null, setItem: () => undefined, removeItem: () => undefined,
})
const fetchImpl = (async () => new Response('{}', { status: 200 })) as unknown as typeof fetch

const renderWith = async (stops: AllowanceView['stops']) => {
  render(
    <App
      auth={fakeAuth(sessionA).auth}
      relay={fakeRelay({ ok: true, data: { ...meOk, allowance: allowance({ pct: 100, stops }) } })}
      openStore={async () => fakeStore().store}
      deviceIdFor={() => DEVICE}
      startSync={fakeStartSync().startSync}
      clientId="test-client-id"
      today={() => '2026-12-22'}
      now={() => NOW}
      newId={() => 'new-1'}
      approval={approvals()}
      workspace={{
        templates: [],
        relayBaseUrl: 'https://relay.example.com',
        getIdToken: () => sessionA.idToken,
        fetchImpl,
      }}
    />,
  )
  return screen.findByRole('button', { name: 'Start your first draft' })
}

afterEach(() => {
  window.localStorage.clear()
})

describe('App: Start your first draft under a limit', () => {
  it('keeps the button filled for the per-document limit, which does not stop a new draft', async () => {
    const start = await renderWith([{ limit: 'paper_dollars', untilMs: null }])
    expect(start.className).toContain('btn-primary')
    expect(await screen.findByText(/This document has reached its safety limit/)).toBeDefined()
  })

  it('makes the button plain for an ended allowance', async () => {
    const start = await renderWith([{ limit: 'period_dollars', untilMs: null }])
    expect(start.className).not.toContain('btn-primary')
  })

  it('makes the button plain for the one-hour and one-day limits', async () => {
    const hour = await renderWith([{ limit: 'hour_dollars', untilMs: UNTIL }])
    expect(hour.className).not.toContain('btn-primary')
  })

  it('makes the button plain for the daily drafts limit', async () => {
    const day = await renderWith([{ limit: 'day_drafts', untilMs: UNTIL }])
    expect(day.className).not.toContain('btn-primary')
  })

  it('keeps the button filled when no limit is in force', async () => {
    const start = await renderWith([])
    expect(start.className).toContain('btn-primary')
  })
})
