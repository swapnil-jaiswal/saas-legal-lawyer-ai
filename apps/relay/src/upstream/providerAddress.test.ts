import { describe, expect, it } from 'vitest'
import { IK_PROVIDER_HOST, isProviderAddress, MODEL_PROVIDER_HOST } from './providerAddress'

describe('isProviderAddress', () => {
  it('takes the provider host over https', () => {
    expect(isProviderAddress(`https://${MODEL_PROVIDER_HOST}/v1/messages`, MODEL_PROVIDER_HOST)).toBe(true)
    expect(isProviderAddress(`https://${IK_PROVIDER_HOST}`, IK_PROVIDER_HOST)).toBe(true)
    expect(isProviderAddress(`https://${IK_PROVIDER_HOST}:443/`, IK_PROVIDER_HOST)).toBe(true)
  })

  it.each([
    `http://${MODEL_PROVIDER_HOST}/v1/messages`, `https://${MODEL_PROVIDER_HOST}:8443/v1/messages`,
    `https://${MODEL_PROVIDER_HOST}.invented.example/v1/messages`, `https://invented.example/${MODEL_PROVIDER_HOST}`,
    `https://${MODEL_PROVIDER_HOST}@invented.example/`, `https://a:b@${MODEL_PROVIDER_HOST}/`, `https://${IK_PROVIDER_HOST}/`,
    'https://api.example.com/v1/messages', 'not an address', '',
  ])('refuses %s', (address) => {
    expect(isProviderAddress(address, MODEL_PROVIDER_HOST)).toBe(false)
  })
})
