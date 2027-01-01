export type TEvent = { kind: number; content: string; tags: string[][]; created_at: number }

export type TIdentity = {
  pubkey: string
  name: string
  face: string
  createdAt: number
  /** Whether the person has made a copy of the key outside hal. */
  isBackedUp: boolean
  /** Where its key is kept. A random name, so the files on disk don't say whose keys they are. */
  slot?: string
}

/** What the last profile and follow list hal signed for somebody looked like. */
export type TSeen = { follows?: string[]; payTo?: string }

/**
 * How far somebody trusts a site. `usual` signs everyday things and asks about the rest. `all` signs
 * everything apart from money, erasing the account and losing many follows, and still asks before a
 * site reads private messages.
 */
export type TTrust = 'usual' | 'all'

export type TSite = {
  pubkey: string
  connectedAt: number
  usedAt: number
  trust: TTrust
  /** Unusual things that got a yes before, so they are usual here from then on. */
  known: string[]
}

export type TLogEntry = {
  at: number
  origin: string
  pubkey: string
  what: string
  yes: boolean
  times: number
}

/** Everything hal knows apart from the keys. It is kept encrypted. */
export type TBook = {
  identities: TIdentity[]
  current: string | null
  sites: Record<string, TSite>
  log: TLogEntry[]
  seen: Record<string, TSeen>
}

export type TPrefs = {
  lockAfter: number
  lockWithScreen: boolean
  openLinksInHalo: boolean
}

export type TMethod =
  | 'getPublicKey'
  | 'signEvent'
  | 'nip04.encrypt'
  | 'nip04.decrypt'
  | 'nip44.encrypt'
  | 'nip44.decrypt'

export type TRequest = {
  method: TMethod
  event?: TEvent
  /** The other person, for private messages. */
  peer?: string
  text?: string
}

export type TAsk = {
  id: string
  origin: string
  need: 'unlock' | 'connect' | 'approve'
  request: Omit<TRequest, 'text'>
  pubkey?: string
  /** Everybody who would stay on the follow list, out of how many. */
  lost?: { before: number; left: number }
  /** hal has no earlier follow list to compare with. This one has so many people. */
  firstFollows?: number
  /** The address for zaps changes. */
  payTo?: { before: string; now: string }
}

export type TAnswer = {
  id: string
  yes: boolean
  pubkey?: string
  trust?: TTrust
  block?: boolean
}

export type TState = {
  status: 'new' | 'locked' | 'open'
  book?: TBook
  prefs: TPrefs
  blocked: string[]
  asks: TAsk[]
}

/** What hal's own screens can ask of its background. */
export type TCommand =
  | { do: 'state' }
  | { do: 'touch' }
  | { do: 'setUp'; passphrase: string }
  | { do: 'unlock'; passphrase: string }
  | { do: 'lock' }
  | { do: 'add'; value?: string; password?: string; name: string; face: string }
  | { do: 'edit'; pubkey: string; name: string; face: string }
  | { do: 'remove'; pubkey: string; passphrase: string }
  | { do: 'switch'; pubkey: string; tabId?: number }
  | { do: 'backedUp'; pubkey: string }
  | { do: 'reveal'; pubkey: string; passphrase: string; as: 'backup' | 'key' }
  | { do: 'trust'; origin: string; trust: TTrust }
  | { do: 'disconnect'; origin: string }
  | { do: 'unblock'; origin: string }
  | { do: 'prefs'; prefs: Partial<TPrefs> }
  | { do: 'passphrase'; now: string; next: string }
  | { do: 'answer'; answer: TAnswer }
  | { do: 'refuseAll' }
  | { do: 'startOver' }
