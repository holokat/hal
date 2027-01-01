// Carries messages between the page and hal's background. It knows no secrets and decides nothing:
// the background asks the browser which site a message came from.
const tell = (message: object) => window.postMessage(message, window.location.origin)

window.addEventListener('message', async ({ source, origin, data }) => {
  if (source !== window || origin !== window.location.origin || data?.hal !== 'ask') return
  const { id, method, params } = data
  try {
    const answer = await chrome.runtime.sendMessage({ from: 'page', method, params })
    tell({ hal: 'answer', id, ...answer })
  } catch {
    tell({ hal: 'answer', id, error: 'hal was updated or is restarting. Reload this page.' })
  }
})

chrome.runtime.onMessage.addListener((message) => {
  if (message?.to === 'page' && message.origin === window.location.origin)
    tell({ hal: 'event', name: message.name, value: message.value })
})

// nostr: links open in Halo, when that is switched on. The press asks, so the click knows.
const NOSTR_LINK = /^nostr:(npub|nprofile|note|nevent|naddr)1[a-z0-9]+$/
let opensInHalo = false
const linkAt = (event: Event) => {
  const link = (event.target as Element | null)
    ?.closest?.('a[href^="nostr:"]')
    ?.getAttribute('href')
  return event.isTrusted && link && NOSTR_LINK.test(link) ? link.slice('nostr:'.length) : undefined
}
document.addEventListener(
  'pointerdown',
  async (press) => {
    if (!linkAt(press)) return
    opensInHalo = !!(
      await chrome.runtime
        .sendMessage({ from: 'page', method: 'opensLinks' })
        .catch(() => undefined)
    )?.result
  },
  true
)
document.addEventListener(
  'click',
  (click) => {
    const code = opensInHalo && linkAt(click)
    if (!code) return
    click.preventDefault()
    const place = code.startsWith('np') ? 'users' : code.startsWith('naddr') ? 'articles' : 'notes'
    window.open(`https://haloapp.fyi/${place}/${code}`, '_blank', 'noopener')
  },
  true
)
