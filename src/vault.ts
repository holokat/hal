import { scryptAsync } from '@noble/hashes/scrypt.js'

/**
 * How keys are kept. The passphrase is stretched with scrypt, which is slow and needs a lot of
 * memory, so guessing is expensive. What comes out opens a random vault key, and the vault key opens
 * each private key and the book of names and sites. Everything is AES-256-GCM, which also notices
 * when something was changed. Neither the passphrase nor an open key is ever written down.
 */
export type TSealed = { iv: string; data: string }
export type TLock = { version: 1; salt: string; N: number; r: number; p: number; key: TSealed }

const COST = { N: 2 ** 17, r: 8, p: 1 }
const text = new TextEncoder()

export const toBase64 = (bytes: Uint8Array) => {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}
export const fromBase64 = (value: string) =>
  Uint8Array.from(atob(value), (character) => character.charCodeAt(0))

const random = (length: number) => crypto.getRandomValues(new Uint8Array(length))

const toCryptoKey = (raw: Uint8Array) =>
  crypto.subtle.importKey('raw', raw as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt'])

/** `label` ties what is sealed to its place, so sealed things can't be swapped around. */
export async function seal(raw: Uint8Array, data: Uint8Array, label: string): Promise<TSealed> {
  const iv = random(12)
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource, additionalData: text.encode(label) },
    await toCryptoKey(raw),
    data as BufferSource
  )
  return { iv: toBase64(iv), data: toBase64(new Uint8Array(sealed)) }
}

export async function unseal(raw: Uint8Array, sealed: TSealed, label: string) {
  const data = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: fromBase64(sealed.iv) as BufferSource,
      additionalData: text.encode(label)
    },
    await toCryptoKey(raw),
    fromBase64(sealed.data) as BufferSource
  )
  return new Uint8Array(data)
}

const stretch = (passphrase: string, salt: Uint8Array, { N, r, p }: typeof COST) =>
  scryptAsync(text.encode(passphrase.normalize('NFKC')), salt, { N, r, p, dkLen: 32 })

/** Puts a vault key behind a passphrase. */
export async function lockWith(passphrase: string, vaultKey: Uint8Array): Promise<TLock> {
  const salt = random(16)
  const key = await stretch(passphrase, salt, COST)
  const sealed = await seal(key, vaultKey, 'vault key')
  key.fill(0)
  return { version: 1, salt: toBase64(salt), ...COST, key: sealed }
}

/** The vault key, or nothing when the passphrase is wrong. */
export async function openWith(passphrase: string, lock: TLock) {
  const key = await stretch(passphrase, fromBase64(lock.salt), lock)
  try {
    return await unseal(key, lock.key, 'vault key')
  } catch {
    return undefined
  } finally {
    key.fill(0)
  }
}

export const newVaultKey = () => random(32)
