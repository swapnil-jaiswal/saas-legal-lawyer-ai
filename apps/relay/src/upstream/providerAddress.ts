// The only two hosts that may ever receive a provider key or the text of a request. The addresses come from the
// configuration, and a slip there would otherwise send the key and the masked text to a stranger's server.
export const MODEL_PROVIDER_HOST = 'api.anthropic.com'
export const IK_PROVIDER_HOST = 'api.indiankanoon.org'

/** True for an https address on exactly this host, with no other port and no name or password in it. */
export const isProviderAddress = (address: string, host: string): boolean => {
  try {
    const url = new URL(address)
    return url.protocol === 'https:' && url.host === host && url.username === '' && url.password === ''
  } catch {
    return false
  }
}
