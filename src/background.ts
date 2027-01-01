import { generateSecretKey, getPublicKey } from 'nostr-tools/pure'
import { act, readBackup, readKey, writeBackup, writeKey } from './keys'
import { isStrong, SHORTEST } from './passphrase'
import {
  compare,
  describe,
  hasToAsk,
  isGoodOrigin,
  isOwnName,
  learn,
  readRequest,
  remember
} from './rules'
import type { TAnswer, TAsk, TBook, TCommand, TPrefs, TState } from './types'
import {
  fromBase64,
  lockWith,
  newVaultKey,
  openWith,
  seal,
  toBase64,
  unseal,
  type TLock,
  type TSealed
} from './vault'

const PREFS: TPrefs = {
  lockAfter: 60,
  lockWithScreen: true,
  openLinksInHalo: false
}
const EMPTY: TBook = { identities: [], current: null, sites: {}, log: [], seen: {} }
const HOUR = 3600
const LOG_SIZE = 200
const MAX_ASKS_PER_SITE = 20
const HOME = new URL(chrome.runtime.getURL('')).origin

const now = () => Math.floor(Date.now() / 1000)
const text = { to: new TextEncoder(), from: new TextDecoder() }
/** Shown to the person or the page as it is. Anything else that goes wrong stays inside. */
class Refusal extends Error {}

// Neither the page nor the script hal adds to it can look into either storage.
const isGuarded = Promise.all([
  chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }),
  chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })
])

// --- The vault -------------------------------------------------------------------------------

type TStored = {
  lock?: TLock
  secrets?: Record<string, TSealed>
  book?: TSealed
  prefs?: TPrefs
  blocked?: string[]
}
const stored = async () => {
  await isGuarded
  return (await chrome.storage.local.get()) as TStored
}
const getPrefs = async () => ({ ...PREFS, ...(await stored()).prefs })

/**
 * The open vault key lives in the browser's memory only, and is gone when it closes. The time is
 * looked at here as well as by the alarm, which comes late when the computer was asleep.
 */
async function getVaultKey() {
  await isGuarded
  const { vaultKey, touchedAt } = await chrome.storage.session.get(['vaultKey', 'touchedAt'])
  if (typeof vaultKey !== 'string') return undefined
  const { lockAfter } = await getPrefs()
  if (lockAfter && now() - Number(touchedAt ?? 0) >= lockAfter * 60) {
    await lock()
    return undefined
  }
  return fromBase64(vaultKey)
}
const needVaultKey = async () => {
  const key = await getVaultKey()
  if (!key) throw new Refusal('hal is locked')
  return key
}
const open = (key: Uint8Array) =>
  chrome.storage.session.set({ vaultKey: toBase64(key), touchedAt: now(), misses: 0 })

async function lock() {
  await chrome.storage.session.remove('vaultKey')
  changed()
}

async function readBook(key?: Uint8Array): Promise<TBook> {
  const { book } = await stored()
  if (!book) return structuredClone(EMPTY)
  const data = await unseal(key ?? (await needVaultKey()), book, 'book')
  return { ...EMPTY, ...JSON.parse(text.from.decode(data)) }
}

let queue: Promise<unknown> = Promise.resolve()
/** One change at a time, so two sites asking at once can't undo each other. */
function change<T>(edit: (book: TBook, key: Uint8Array) => T | Promise<T>): Promise<T> {
  const next = queue.then(async () => {
    const key = await needVaultKey()
    const book = await readBook(key)
    const result = await edit(book, key)
    await chrome.storage.local.set({
      book: await seal(key, text.to.encode(JSON.stringify(book)), 'book')
    })
    changed()
    return result
  })
  queue = next.catch(() => undefined)
  return next
}

async function withSecret<T>(pubkey: string, use: (secret: Uint8Array) => T) {
  const key = await needVaultKey()
  const one = (await readBook(key)).identities.find((one) => one.pubkey === pubkey)
  const slot = one?.slot ?? pubkey
  const sealed = one && (await stored()).secrets?.[slot]
  if (!sealed) throw new Refusal('This identity is no longer in hal')
  const secret = await unseal(key, sealed, `key ${slot}`)
  try {
    return use(secret)
  } finally {
    secret.fill(0)
  }
}

/**
 * The first version kept each key under its public name, so a copy of the files showed which
 * identities belong together. This gives those keys random names. Keys and book are written in one
 * go, and only after every key was opened and checked, so nothing can get lost halfway.
 */
function nameSlots() {
  const next = queue.then(async () => {
    const key = await needVaultKey()
    const book = await readBook(key)
    if (book.identities.every(({ slot }) => slot)) return
    const secrets = { ...(await stored()).secrets }
    for (const one of book.identities) {
      if (one.slot) continue
      const secret = await unseal(key, secrets[one.pubkey], `key ${one.pubkey}`)
      if (getPublicKey(secret) !== one.pubkey) throw new Error('A key is not what it should be')
      const slot = crypto.randomUUID()
      secrets[slot] = await seal(key, secret, `key ${slot}`)
      secret.fill(0)
      delete secrets[one.pubkey]
      one.slot = slot
    }
    await chrome.storage.local.set({
      secrets,
      book: await seal(key, text.to.encode(JSON.stringify(book)), 'book')
    })
  })
  queue = next.catch(() => undefined)
  return queue
}

/** Checks a passphrase. Every miss after the fifth makes the next try wait longer. */
async function tryPassphrase(passphrase: string) {
  const { lock: saved } = await stored()
  if (!saved) throw new Refusal('hal isn’t set up yet')
  const { misses = 0, waitUntil = 0 } = (await chrome.storage.session.get([
    'misses',
    'waitUntil'
  ])) as { misses?: number; waitUntil?: number }
  if (waitUntil > now()) throw new Refusal(`Wait ${waitUntil - now()} seconds, then try again`)
  const key = await openWith(passphrase, saved)
  if (key) {
    await chrome.storage.session.set({ misses: 0, waitUntil: 0 })
    return key
  }
  await chrome.storage.session.set({
    misses: misses + 1,
    waitUntil: misses >= 5 ? now() + Math.min(300, 2 ** (misses - 3)) : 0
  })
  throw new Refusal('That isn’t it')
}

// --- Asking ----------------------------------------------------------------------------------

type TPending = { ask: TAsk; answer: (answer: TAnswer) => void; result: Promise<TAnswer> }
const pending = new Map<string, TPending>()
let askWindow: number | undefined
let opening: Promise<unknown> | undefined
let closing: ReturnType<typeof setTimeout> | undefined

const ASK_SIZE = { width: 380, height: 620 }

async function showAskWindow() {
  if (askWindow !== undefined) {
    await chrome.windows.update(askWindow, { focused: true, drawAttention: true }).catch(() => {
      askWindow = undefined
    })
    if (askWindow !== undefined) return
  }
  const place: { left?: number; top?: number } = {}
  try {
    const { left = 0, top = 0, width = 0, height = 0 } = await chrome.windows.getLastFocused()
    place.left = Math.max(0, Math.round(left + (width - ASK_SIZE.width) / 2))
    place.top = Math.max(0, Math.round(top + (height - ASK_SIZE.height) / 3))
  } catch {
    // The browser picks a place.
  }
  const wanted = { url: 'ask.html', type: 'popup', ...ASK_SIZE } as const
  // Browsers refuse a place that is mostly off the screen.
  const created = await chrome.windows
    .create({ ...wanted, ...place })
    .catch(() => chrome.windows.create(wanted))
  askWindow = created?.id
}

function ask(wanted: Omit<TAsk, 'id'>): Promise<TAnswer> {
  // One unlock is enough for everybody, and one introduction for each site.
  if (wanted.need !== 'approve') {
    for (const { ask: other, result } of pending.values()) {
      if (other.need !== wanted.need) continue
      if (wanted.need === 'unlock' || other.origin === wanted.origin) return result
    }
  }
  const fromHere = [...pending.values()].filter(({ ask: { origin } }) => origin === wanted.origin)
  if (fromHere.length >= MAX_ASKS_PER_SITE) throw new Refusal('Too many requests at once')

  const id = crypto.randomUUID()
  let answer!: (answer: TAnswer) => void
  const result = new Promise<TAnswer>((resolve) => (answer = resolve))
  pending.set(id, { ask: { ...wanted, id }, answer, result })
  clearTimeout(closing)
  opening = (opening ?? Promise.resolve()).then(showAskWindow).catch(refuseAll)
  changed()
  return result
}

function settle(answer: TAnswer) {
  const entry = pending.get(answer.id)
  if (!entry) return
  pending.delete(answer.id)
  entry.answer(answer)
  changed()
  // The same site often has its next question ready. Close only when it doesn't.
  clearTimeout(closing)
  closing = setTimeout(() => {
    if (!pending.size && askWindow !== undefined)
      void chrome.windows.remove(askWindow).catch(() => undefined)
  }, 350)
}

/** Three noes within a minute, and a site has to be quiet for the next one. */
const noes = new Map<string, number[]>()
const saidNo = (origin: string) => noes.set(origin, [...(noes.get(origin) ?? []), now()])
function isNagging(origin: string) {
  const recent = (noes.get(origin) ?? []).filter((at) => now() - at < 60)
  noes.set(origin, recent)
  return recent.length >= 3
}

const refuseAll = () => [...pending.keys()].forEach((id) => settle({ id, yes: false }))

chrome.windows.onRemoved.addListener((id) => {
  if (id !== askWindow) return
  askWindow = undefined
  refuseAll()
})

// --- Requests from pages -----------------------------------------------------------------------

async function note(book: TBook, origin: string, pubkey: string, what: string, yes: boolean) {
  const [last] = book.log
  const isSame =
    last?.origin === origin && last.pubkey === pubkey && last.what === what && last.yes === yes
  if (isSame && now() - last.at < HOUR) {
    last.at = now()
    last.times++
    return
  }
  book.log.unshift({ at: now(), origin, pubkey, what, yes, times: 1 })
  book.log.length = Math.min(book.log.length, LOG_SIZE)
}

const block = async (origin: string) => {
  const { blocked = [] } = await stored()
  await chrome.storage.local.set({ blocked: [...new Set([...blocked, origin])] })
  for (const [id, { ask: waiting }] of pending) {
    if (waiting.origin === origin) settle({ id, yes: false })
  }
}

/** Halo on the web, and Halo running on this computer while it is being made. */
const HALO = ['https://haloapp.fyi', 'http://localhost:5181']

/** Which identity each tab was last told it is. Switching doesn't change what a page believes. */
async function tell(tab: number | undefined, origin: string, pubkey: string) {
  if (tab === undefined) return
  const name = `tab ${tab}`
  await chrome.storage.session.set({ [name]: `${origin} ${pubkey}` })
}
async function believesOther(tab: number | undefined, origin: string, pubkey: string) {
  if (tab === undefined) return false
  const name = `tab ${tab}`
  const believed = (await chrome.storage.session.get(name))[name]
  return (
    typeof believed === 'string' &&
    believed.startsWith(`${origin} `) &&
    believed !== `${origin} ${pubkey}`
  )
}
chrome.tabs.onRemoved.addListener((tab) => void chrome.storage.session.remove(`tab ${tab}`))

async function answerPage(
  origin: string,
  method: unknown,
  params: unknown,
  tab: number | undefined
) {
  if (method === 'opensLinks') return (await getPrefs()).openLinksInHalo
  const { lock: isSetUp, blocked = [] } = await stored()
  if (blocked.includes(origin)) throw new Refusal('You blocked this site')

  if (method === 'peekPublicKey') {
    const key = await getVaultKey()
    const pubkey = (key && (await readBook(key)).sites[origin]?.pubkey) ?? ''
    if (pubkey) await tell(tab, origin, pubkey)
    return pubkey
  }

  // Names stay in hal, except that Halo may offer one to somebody who has no profile yet.
  if (method === 'peekIdentity') {
    const key = HALO.includes(origin) && (await getVaultKey())
    if (!key) return null
    const book = await readBook(key)
    const one = book.identities.find(({ pubkey }) => pubkey === book.sites[origin]?.pubkey)
    return one ? { pubkey: one.pubkey, name: isOwnName(one.name) ? one.name : '' } : null
  }

  const { author, ...request } = readRequest(method, params)
  if (!isSetUp) {
    void chrome.runtime.openOptionsPage()
    throw new Refusal('hal isn’t set up yet')
  }
  // The text of a private message isn't shown, so it doesn't travel to the window either.
  const { text: _, ...shown } = request
  const about = { origin, request: shown }
  if (isNagging(origin)) throw new Refusal('You said no a few times. Try again in a minute')
  const refuse = async (answer: TAnswer, pubkey = '') => {
    saidNo(origin)
    if (answer.block) await block(origin)
    if (await getVaultKey()) {
      await change((book) => note(book, origin, pubkey, describe(request, pubkey).does, false))
    }
    throw new Refusal('You said no')
  }

  /** The identity somebody said yes for, this once. */
  let agreed: string | undefined
  // After each answer everything is looked at again: hal may be locked or switched by then.
  for (;;) {
    if (!(await getVaultKey())) {
      const answer = await ask({ ...about, need: 'unlock' })
      if (!answer.yes) {
        saidNo(origin)
        throw new Refusal('hal is locked')
      }
      continue
    }
    const book = await readBook()
    if (!book.identities.length) {
      void chrome.runtime.openOptionsPage()
      throw new Refusal('There is no identity in hal yet')
    }

    const site = book.sites[origin]
    if (!site) {
      const answer = await ask({ ...about, need: 'connect', pubkey: book.current ?? undefined })
      if (!answer.yes) await refuse(answer)
      await change((book) => {
        const pubkey = book.identities.find((one) => one.pubkey === answer.pubkey)?.pubkey
        if (!pubkey) throw new Refusal('This identity is no longer in hal')
        book.sites[origin] = {
          pubkey,
          connectedAt: now(),
          usedAt: now(),
          trust: answer.trust === 'all' ? 'all' : 'usual',
          known: []
        }
        void note(book, origin, pubkey, describe({ method: 'getPublicKey' }).did, true)
      })
      continue
    }

    const { pubkey } = site
    // Signing it as somebody else would publish it under the wrong name.
    if (
      author
        ? author !== pubkey
        : method !== 'getPublicKey' && (await believesOther(tab, origin, pubkey))
    ) {
      throw new Refusal(
        'This site is using another identity. Pick that one in hal, or log in there again.'
      )
    }
    const seen = book.seen[pubkey]
    if (agreed !== pubkey && hasToAsk(site, request, seen)) {
      const answer = await ask({
        ...about,
        need: 'approve',
        pubkey,
        ...compare(request.event, seen)
      })
      if (!answer.yes) await refuse(answer, pubkey)
      agreed = pubkey
      await change((book) => {
        const site = book.sites[origin]
        if (site?.pubkey === pubkey) learn(site, request)
      })
      continue
    }

    // Only now is the key touched.
    const result = await withSecret(pubkey, (secret) => act(secret, request))
    if (method === 'getPublicKey') await tell(tab, origin, pubkey)
    else {
      await change((book) => {
        if (book.sites[origin]) book.sites[origin].usedAt = now()
        book.seen[pubkey] = remember(request.event, book.seen[pubkey], agreed === pubkey)
        void note(book, origin, pubkey, describe(request, pubkey).did, true)
      })
    }
    return result
  }
}

// --- hal's own screens ---------------------------------------------------------------------------

async function getState(): Promise<TState> {
  const { lock: isSetUp, blocked = [] } = await stored()
  const key = await getVaultKey()
  return {
    status: !isSetUp ? 'new' : key ? 'open' : 'locked',
    book: key ? await readBook(key) : undefined,
    prefs: await getPrefs(),
    blocked,
    asks: [...pending.values()].map(({ ask: waiting }) => waiting)
  }
}

const needStrong = (passphrase: string) => {
  if (passphrase.length < SHORTEST) throw new Refusal(`Make it at least ${SHORTEST} characters`)
  if (!isStrong(passphrase)) throw new Refusal('That is too easy to guess')
}
const clean = (name: string) => name.replace(/\s+/g, ' ').trim().slice(0, 40)

async function obey(command: TCommand): Promise<unknown> {
  switch (command.do) {
    case 'state':
      return getState()
    case 'touch':
      if (await getVaultKey()) await chrome.storage.session.set({ touchedAt: now() })
      return
    case 'setUp': {
      if ((await stored()).lock) throw new Refusal('hal is set up already')
      needStrong(command.passphrase)
      const key = newVaultKey()
      await chrome.storage.local.set({
        lock: await lockWith(command.passphrase, key),
        secrets: {},
        book: await seal(key, text.to.encode(JSON.stringify(EMPTY)), 'book')
      })
      await open(key)
      return changed()
    }
    case 'unlock': {
      await open(await tryPassphrase(command.passphrase))
      for (const [id, { ask: waiting }] of pending) {
        if (waiting.need === 'unlock') settle({ id, yes: true })
      }
      await nameSlots()
      return changed()
    }
    case 'lock':
      return lock()
    case 'add': {
      const typed = command.value === undefined ? undefined : readKey(command.value)
      let secret: Uint8Array
      if (!typed) secret = generateSecretKey()
      else if (typed.is === 'key') secret = typed.secret
      else if (typed.is === 'backup') {
        try {
          secret = readBackup(command.value!, command.password ?? '')
        } catch {
          throw new Refusal('That password doesn’t open this backup')
        }
      } else throw new Refusal('That isn’t a private key')
      const pubkey = getPublicKey(secret)
      await change(async (book, key) => {
        if (book.identities.some((one) => one.pubkey === pubkey)) {
          throw new Refusal('This identity is in hal already')
        }
        const { secrets = {} } = await stored()
        const slot = crypto.randomUUID()
        secrets[slot] = await seal(key, secret, `key ${slot}`)
        await chrome.storage.local.set({ secrets })
        book.identities.push({
          pubkey,
          slot,
          name: clean(command.name) || `Identity ${book.identities.length + 1}`,
          face: command.face,
          createdAt: now(),
          isBackedUp: !!typed
        })
        book.current = pubkey
      })
      secret.fill(0)
      return pubkey
    }
    case 'edit':
      return change((book) => {
        const one = book.identities.find(({ pubkey }) => pubkey === command.pubkey)
        if (!one) return
        one.name = clean(command.name) || one.name
        one.face = command.face
      })
    case 'remove': {
      await tryPassphrase(command.passphrase)
      return change(async (book) => {
        const { secrets = {} } = await stored()
        const one = book.identities.find(({ pubkey }) => pubkey === command.pubkey)
        delete secrets[one?.slot ?? command.pubkey]
        await chrome.storage.local.set({ secrets })
        book.identities = book.identities.filter(({ pubkey }) => pubkey !== command.pubkey)
        for (const [origin, { pubkey }] of Object.entries(book.sites)) {
          if (pubkey === command.pubkey) delete book.sites[origin]
        }
        book.log = book.log.filter(({ pubkey }) => pubkey !== command.pubkey)
        delete book.seen[command.pubkey]
        if (book.current === command.pubkey) book.current = book.identities[0]?.pubkey ?? null
      })
    }
    case 'switch': {
      // The address is read from the browser, so a screen can't name a site that isn't there.
      const tab =
        command.tabId === undefined
          ? undefined
          : await chrome.tabs.get(command.tabId).catch(() => undefined)
      const origin = tab?.url ? new URL(tab.url).origin : undefined
      const isTold = await change((book) => {
        if (!book.identities.some(({ pubkey }) => pubkey === command.pubkey)) return false
        book.current = command.pubkey
        const site = origin ? book.sites[origin] : undefined
        if (!site || site.pubkey === command.pubkey) return false
        // What you allowed was for the other identity.
        site.pubkey = command.pubkey
        site.trust = 'usual'
        site.known = []
        return true
      })
      // Every open page of that site, whichever tab it is in. Only that site passes it on.
      if (isTold) {
        for (const { id } of await chrome.tabs.query({})) {
          if (id === undefined) continue
          void chrome.tabs
            .sendMessage(
              id,
              { to: 'page', origin, name: 'accountChanged', value: command.pubkey },
              { frameId: 0 }
            )
            .catch(() => undefined)
        }
      }
      return isTold
    }
    case 'reveal': {
      await tryPassphrase(command.passphrase)
      return withSecret(command.pubkey, (secret) =>
        command.as === 'backup' ? writeBackup(secret, command.passphrase) : writeKey(secret)
      )
    }
    case 'backedUp':
      return change((book) => {
        const one = book.identities.find(({ pubkey }) => pubkey === command.pubkey)
        if (one) one.isBackedUp = true
      })
    case 'trust':
      return change((book) => {
        const site = book.sites[command.origin]
        if (site) site.trust = command.trust === 'all' ? 'all' : 'usual'
      })
    case 'disconnect':
      return change((book) => void delete book.sites[command.origin])
    case 'unblock': {
      const { blocked = [] } = await stored()
      await chrome.storage.local.set({ blocked: blocked.filter((one) => one !== command.origin) })
      return changed()
    }
    case 'prefs':
      await chrome.storage.local.set({ prefs: { ...(await getPrefs()), ...command.prefs } })
      return changed()
    case 'passphrase': {
      needStrong(command.next)
      const key = await tryPassphrase(command.now)
      await chrome.storage.local.set({ lock: await lockWith(command.next, key) })
      return
    }
    case 'answer':
      return settle(command.answer)
    case 'refuseAll':
      return refuseAll()
    case 'startOver':
      refuseAll()
      await chrome.storage.local.clear()
      await chrome.storage.session.clear()
      return changed()
  }
}

// --- Wiring --------------------------------------------------------------------------------------

const screens = new Set<chrome.runtime.Port>()

function changed() {
  const count = pending.size
  void chrome.action.setBadgeText({ text: count ? String(count) : '' })
  screens.forEach((screen) => screen.postMessage('changed'))
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.sender?.id !== chrome.runtime.id || port.sender.origin !== HOME) return port.disconnect()
  screens.add(port)
  // Screens say hello now and then, which keeps the questions in memory while one is open.
  port.onMessage.addListener(() => undefined)
  port.onDisconnect.addListener(() => screens.delete(port))
})

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return
  const fail = (error: unknown) =>
    reply({
      error:
        error instanceof Refusal || message?.from === 'page'
          ? (error as Error).message
          : 'Something went wrong'
    })

  if (message?.from === 'page') {
    // Only the page in the address bar may ask: not an ad or another site inside it.
    if (sender.frameId !== 0 || !isGoodOrigin(sender.origin)) {
      return fail(new Refusal('hal doesn’t work on this kind of page'))
    }
    answerPage(sender.origin, message.method, message.params, sender.tab?.id).then(
      (result) => reply({ result }),
      fail
    )
    return true
  }
  if (sender.origin !== HOME) return
  obey(message as TCommand).then((result) => reply({ result }), fail)
  return true
})

chrome.action.setBadgeBackgroundColor({ color: '#ff6f57' }).catch(() => undefined)

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') void chrome.runtime.openOptionsPage()
})
// Made again whenever it is missing, for example after hal was switched off and on.
void chrome.alarms.get('watch').then((watch) => {
  if (!watch) void chrome.alarms.create('watch', { periodInMinutes: 1 })
})
// Looking at the key is enough: it goes when its time is up.
chrome.alarms.onAlarm.addListener(() => void getVaultKey())
chrome.idle.onStateChanged.addListener(async (state) => {
  if (state === 'locked' && (await getPrefs()).lockWithScreen) await lock()
})
