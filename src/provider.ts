// Runs inside the page and gives it window.nostr (NIP-07). It holds nothing worth stealing: a page
// can change anything in here, and still only gets what hal's background says yes to.
type TWaiting = { resolve: (value: any) => void; reject: (error: Error) => void }

const waiting = new Map<string, TWaiting>()
const listeners = new Map<string, Set<(value: unknown) => void>>()

const call = (method: string, params: object = {}) =>
  new Promise<any>((resolve, reject) => {
    const id = crypto.randomUUID()
    waiting.set(id, { resolve, reject })
    window.postMessage({ hal: 'ask', id, method, params }, window.location.origin)
  })

window.addEventListener('message', ({ source, origin, data }) => {
  if (source !== window || origin !== window.location.origin) return
  if (data?.hal === 'event') listeners.get(data.name)?.forEach((listener) => listener(data.value))
  if (data?.hal !== 'answer') return
  const entry = waiting.get(data.id)
  if (!entry) return
  waiting.delete(data.id)
  if (data.error) entry.reject(new Error(`hal: ${data.error}`))
  else entry.resolve(data.result)
})

const secretCalls = (version: string) => ({
  encrypt: (peer: string, plaintext: string) => call(`${version}.encrypt`, { peer, plaintext }),
  decrypt: (peer: string, ciphertext: string) => call(`${version}.decrypt`, { peer, ciphertext })
})

;(window as any).nostr = {
  isHal: true,
  getPublicKey: () => call('getPublicKey'),
  /** The Account ID if this site is connected already. Never asks anything. */
  peekPublicKey: () => call('peekPublicKey'),
  /** In Halo only: who is connected, and what they are called in hal. Never asks anything. */
  peekIdentity: () => call('peekIdentity'),
  signEvent: (event: object) => call('signEvent', { event }),
  getRelays: async () => ({}),
  nip04: secretCalls('nip04'),
  nip44: secretCalls('nip44'),
  /** `accountChanged` is called when you switch identities for this site. */
  on(name: string, listener: (value: unknown) => void) {
    if (!listeners.has(name)) listeners.set(name, new Set())
    listeners.get(name)!.add(listener)
  },
  off: (name: string, listener: (value: unknown) => void) => listeners.get(name)?.delete(listener)
}
