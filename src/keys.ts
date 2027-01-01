import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js'
import { decode, nsecEncode } from 'nostr-tools/nip19'
import * as nip04 from 'nostr-tools/nip04'
import * as nip44 from 'nostr-tools/nip44'
import { decrypt as openBackup, encrypt as makeBackup } from 'nostr-tools/nip49'
import { finalizeEvent, getPublicKey } from 'nostr-tools/pure'
import type { TRequest } from './types'

export type TTyped =
  | { is: 'key'; secret: Uint8Array; pubkey: string }
  | { is: 'backup' }
  | { is: 'public' }
  | { is: 'nothing' }

/** Makes sense of whatever somebody pasted as their key. */
export function readKey(value: string): TTyped {
  const typed = value.trim().replace(/^nostr:/i, '')
  const lower = typed.toLowerCase()
  if (/^(npub|nprofile)1/.test(lower)) return { is: 'public' }
  try {
    if (/^ncryptsec1[a-z0-9]{100,}$/.test(lower)) return { is: 'backup' }
    if (lower.startsWith('nsec1')) {
      const { type, data } = decode(lower)
      if (type === 'nsec') return { is: 'key', secret: data, pubkey: getPublicKey(data) }
    }
    if (/^[0-9a-f]{64}$/.test(lower)) {
      const secret = hexToBytes(lower)
      return { is: 'key', secret, pubkey: getPublicKey(secret) }
    }
  } catch {
    // A letter is missing or wrong: these addresses carry a check for that.
  }
  return { is: 'nothing' }
}

export const readBackup = (backup: string, password: string) =>
  openBackup(backup.trim().toLowerCase(), password.normalize('NFKC'))
export const writeBackup = (secret: Uint8Array, password: string) =>
  makeBackup(secret, password.normalize('NFKC'), 17, 0x01)
export const writeKey = (secret: Uint8Array) => nsecEncode(secret)
export { bytesToHex }

/** The only place where a private key is used. The same library calls as in nos2x. */
export function act(secret: Uint8Array, { method, event, peer = '', text = '' }: TRequest) {
  switch (method) {
    case 'getPublicKey':
      return getPublicKey(secret)
    case 'signEvent':
      return { ...finalizeEvent(event!, secret) }
    case 'nip04.encrypt':
      return nip04.encrypt(secret, peer, text)
    case 'nip04.decrypt':
      return nip04.decrypt(secret, peer, text)
    case 'nip44.encrypt':
      return nip44.v2.encrypt(text, nip44.v2.utils.getConversationKey(secret, peer))
    case 'nip44.decrypt':
      return nip44.v2.decrypt(text, nip44.v2.utils.getConversationKey(secret, peer))
  }
}
