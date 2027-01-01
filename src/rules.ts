import type { TEvent, TMethod, TRequest, TSeen, TSite } from './types'

/**
 * What a site asks for, in words. Without `ask` it is an everyday thing. `once` is asked about until
 * the first yes, and `always` every time. `isGrave` is money or the whole account: hal asks about
 * those even on a site that may sign everything.
 */
type TKind = { does: string; did: string; ask?: 'once' | 'always'; isGrave?: boolean }

const KINDS: Record<number, TKind> = {
  0: { does: 'change your profile', did: 'Changed your profile', ask: 'once' },
  1: { does: 'post a note', did: 'Posted a note' },
  3: { does: 'change who you follow', did: 'Changed who you follow' },
  4: { does: 'send a private message', did: 'Sent a private message' },
  5: { does: 'delete something you posted', did: 'Deleted something', ask: 'always' },
  6: { does: 'repost a note', did: 'Reposted a note' },
  7: { does: 'like a note', did: 'Liked a note' },
  13: { does: 'send a private message', did: 'Sent a private message' },
  14: { does: 'send a private message', did: 'Sent a private message' },
  16: { does: 'repost something', did: 'Reposted something' },
  20: { does: 'post a picture', did: 'Posted a picture' },
  21: { does: 'post a video', did: 'Posted a video' },
  22: { does: 'post a short video', did: 'Posted a short video' },
  62: {
    does: 'erase your account',
    did: 'Asked to erase your account',
    ask: 'always',
    isGrave: true
  },
  1018: { does: 'vote in a poll', did: 'Voted in a poll' },
  1063: { does: 'describe a file', did: 'Described a file' },
  1068: { does: 'post a poll', did: 'Posted a poll' },
  1111: { does: 'post a reply', did: 'Posted a reply' },
  1311: { does: 'chat in a live stream', did: 'Chatted in a live stream' },
  1984: { does: 'report someone', did: 'Reported someone' },
  9734: { does: 'ask for a zap invoice', did: 'Asked for a zap invoice' },
  10000: { does: 'change who you mute', did: 'Changed who you mute' },
  10001: { does: 'pin a note', did: 'Pinned a note' },
  10002: { does: 'change your relays', did: 'Changed your relays', ask: 'once' },
  10003: { does: 'save a note', did: 'Saved a note' },
  10050: {
    does: 'change where you get messages',
    did: 'Changed where you get messages',
    ask: 'once'
  },
  10019: {
    does: 'change where you get paid',
    did: 'Changed where you get paid',
    ask: 'always',
    isGrave: true
  },
  13194: { does: 'connect a wallet', did: 'Connected a wallet', ask: 'always', isGrave: true },
  17375: { does: 'change your wallet', did: 'Changed your wallet', ask: 'always', isGrave: true },
  22242: { does: 'log in to a relay', did: 'Logged in to a relay' },
  23194: { does: 'make a payment', did: 'Asked a wallet to pay', ask: 'always', isGrave: true },
  24133: { does: 'let another app sign as you', did: 'Signed for another app', ask: 'always' },
  24242: { does: 'upload a file', did: 'Uploaded a file' },
  27235: { does: 'log in to another website', did: 'Logged in to a website', ask: 'once' },
  30000: { does: 'change a list of people', did: 'Changed a list of people' },
  30023: { does: 'publish an article', did: 'Published an article' },
  30024: { does: 'save a draft article', did: 'Saved a draft article' },
  30078: { does: 'save app settings', did: 'Saved app settings' },
  31234: { does: 'save a draft', did: 'Saved a draft' }
}

export const UNFAMILIAR = 'sign something unfamiliar'
const WRITE: TKind = {
  does: 'write private messages as you',
  did: 'Wrote private messages',
  ask: 'once'
}
const READ: TKind = {
  does: 'read your private messages',
  did: 'Read private messages',
  ask: 'once'
}
// Mutes, saved notes and settings that an app keeps private are encrypted for the person's own key.
// Nobody else can ever get those, so writing them is an everyday thing. Reading them is not: some
// apps keep a wallet there.
const WRITE_OWN: TKind = {
  does: 'save something only you can read',
  did: 'Saved something private'
}
const READ_OWN: TKind = {
  does: 'open your private lists',
  did: 'Opened your private lists',
  ask: 'once'
}
const isReading = ({ method }: Pick<TRequest, 'method'>) => method.endsWith('decrypt')

const valuesOf = (event: TEvent | undefined, wanted: string) =>
  event?.tags.filter(([name]) => name === wanted).map(([, value]) => value) ?? []

const countDeleted = (event?: TEvent) =>
  new Set([...valuesOf(event, 'e'), ...valuesOf(event, 'a')]).size

/** The one website a pass is for. */
function passHost(event?: TEvent) {
  const addresses = valuesOf(event, 'u')
  try {
    return addresses.length === 1 ? new URL(addresses[0]).host : ''
  } catch {
    return ''
  }
}

/** Whether something is encrypted for the person's own key, and not for somebody else. */
export const isForSelf = ({ peer }: Pick<TRequest, 'peer'>, pubkey?: string) =>
  !!peer && peer === pubkey

/** `pubkey` is the identity that would do it. */
export function describe(
  { method, event, peer }: Pick<TRequest, 'method' | 'event' | 'peer'>,
  pubkey?: string
): TKind {
  if (method === 'getPublicKey') return { does: 'connect', did: 'Connected' }
  if (method !== 'signEvent') {
    if (isForSelf({ peer }, pubkey)) return isReading({ method }) ? READ_OWN : WRITE_OWN
    return isReading({ method }) ? READ : WRITE
  }
  const kind = event?.kind ?? -1
  const deleted = kind === 5 ? countDeleted(event) : 0
  if (deleted > 1) return { ...KINDS[5], does: `delete ${deleted} things you posted` }
  // A pass to get into another website. It is good for that website only, and so is a yes.
  if (kind === 27235) {
    const host = passHost(event)
    return host
      ? { does: `log in to ${host}`, did: `Logged in to ${host}`, ask: 'once' }
      : { ...KINDS[27235], ask: 'always' }
  }
  // The same kind of pass can upload a file, list files or delete one.
  if (kind === 24242 && valuesOf(event, 't').join() !== 'upload') {
    return { does: 'manage your files', did: 'Managed your files', ask: 'always' }
  }
  return (
    KINDS[kind] ?? {
      does: UNFAMILIAR,
      did: 'Signed something unfamiliar',
      ask: 'always'
    }
  )
}

const ruleOf = (request: TRequest, pubkey: string) => {
  const { method, event } = request
  if (method !== 'signEvent') {
    return (isReading(request) ? 'read' : 'write') + (isForSelf(request, pubkey) ? ' own' : '')
  }
  return event?.kind === 27235 ? `sign 27235 ${passHost(event)}` : `sign ${event?.kind}`
}

/** The people on a follow list, each shortened to what is enough to recognise them. */
export const followsIn = (event: TEvent) => [
  ...new Set(
    valuesOf(event, 'p')
      .filter(isPubkey)
      .map((pubkey) => pubkey.slice(0, 12))
  )
]

/** Where a profile asks for zaps to be sent. */
export function payToIn(event: TEvent) {
  try {
    const { lud16, lud06 } = JSON.parse(event.content)
    return [lud16, lud06].filter((one) => typeof one === 'string' && one).join(' ')
  } catch {
    return ''
  }
}

/**
 * What is wrong with this compared to the last one hal signed: many people gone from the follow
 * list, usually because an app failed to load it, or another address for zaps.
 */
export function compare(event: TEvent | undefined, seen: TSeen = {}) {
  if (event?.kind === 3) {
    const next = new Set(followsIn(event))
    if (!seen.follows) return { firstFollows: next.size }
    const before = seen.follows.length
    const left = seen.follows.filter((one) => next.has(one)).length
    if (before - left > 5 && left < before * 0.8) return { lost: { before, left } }
  }
  if (event?.kind === 0 && seen.payTo !== undefined && seen.payTo !== payToIn(event)) {
    return { payTo: { before: seen.payTo, now: payToIn(event) } }
  }
  return {}
}

/**
 * What to compare the next one with. People who went without hal asking stay on the list, so a
 * site can't take them away a few at a time. After a yes it starts again from the new list.
 */
export function remember(event: TEvent | undefined, seen: TSeen = {}, isAgreed: boolean): TSeen {
  if (event?.kind === 0) return { ...seen, payTo: payToIn(event) }
  if (event?.kind !== 3) return seen
  const next = followsIn(event)
  return { ...seen, follows: isAgreed ? next : [...new Set([...(seen.follows ?? []), ...next])] }
}

/** Whether hal has to stop and ask before it does this for a connected site. */
export function hasToAsk(site: TSite, request: TRequest, seen?: TSeen) {
  const { ask, isGrave } = describe(request, site.pubkey)
  const { lost, payTo, firstFollows } = compare(request.event, seen)
  if (isGrave || lost || payTo) return true
  const isNew = ask === 'once' && !site.known.includes(ruleOf(request, site.pubkey))
  // Signing everything is not the same as reading everything.
  if (site.trust === 'all') return isNew && isReading(request)
  return firstFollows !== undefined || ask === 'always' || isNew
}

/** A yes makes an unusual thing usual on this site, unless it has to be asked every time. */
export const learn = (site: TSite, request: TRequest) => {
  const rule = ruleOf(request, site.pubkey)
  if (describe(request, site.pubkey).ask === 'once' && !site.known.includes(rule))
    site.known.push(rule)
}

/**
 * A web address hal answers to: encrypted ones, and ones on this computer. The address comes from
 * the browser, never from the page, and it includes http or https, so neither can pose as the other.
 */
export function isGoodOrigin(origin: string | undefined): origin is string {
  if (!origin) return false
  try {
    const { protocol, hostname, origin: own } = new URL(origin)
    if (own !== origin) return false
    if (protocol === 'https:') return true
    return (
      protocol === 'http:' &&
      (hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.localhost'))
    )
  } catch {
    return false
  }
}

const METHODS: TMethod[] = [
  'getPublicKey',
  'signEvent',
  'nip04.encrypt',
  'nip04.decrypt',
  'nip44.encrypt',
  'nip44.decrypt'
]
const MAX_TEXT = 1_000_000
const DAY = 86_400
const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= MAX_TEXT
export const isPubkey = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)

/** Takes only the parts hal understands from what a page sent, or refuses it. */
export function readRequest(method: unknown, params: any): TRequest & { author?: string } {
  if (!METHODS.includes(method as TMethod)) throw new Error('hal doesn’t know this request')
  const name = method as TMethod
  if (name === 'getPublicKey') return { method: name }

  if (name === 'signEvent') {
    const event = params?.event
    const { kind, content = '', tags = [], created_at } = event ?? {}
    if (!Number.isInteger(kind) || kind < 0 || kind > 65535)
      throw new Error('The event has no kind')
    if (!isText(content)) throw new Error('The event is too long')
    if (
      !Array.isArray(tags) ||
      tags.length > 20_000 ||
      !tags.every((tag) => Array.isArray(tag) && tag.every((part) => isText(part)))
    ) {
      throw new Error('The event has broken tags')
    }
    if (created_at !== undefined && (!Number.isInteger(created_at) || created_at < 0)) {
      throw new Error('The event has a broken date')
    }
    // Relays keep the latest of these, so one from the future could never be corrected.
    const isReplaceable =
      kind === 0 || kind === 3 || (kind >= 10000 && kind < 20000) || (kind >= 30000 && kind < 40000)
    if (isReplaceable && created_at > Date.now() / 1000 + DAY) {
      throw new Error('The event is dated in the future')
    }
    return {
      method: name,
      event: {
        kind,
        content,
        tags: tags.map((tag: string[]) => [...tag]),
        created_at: created_at ?? Math.floor(Date.now() / 1000)
      },
      author: typeof event.pubkey === 'string' && event.pubkey ? event.pubkey : undefined
    }
  }

  const text = name.endsWith('encrypt') ? params?.plaintext : params?.ciphertext
  if (!isPubkey(params?.peer)) throw new Error('The other person’s Account ID is wrong')
  if (!isText(text)) throw new Error('There is nothing to read or write')
  return { method: name, peer: params.peer, text }
}

/** Whether somebody chose this name, rather than hal filling in "Identity 2". */
export const isOwnName = (name: string) => !!name.trim() && !/^Identity \d+$/.test(name)
