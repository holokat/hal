/** What people type first, and so does anybody who is guessing. */
const GUESSED =
  /pass(word|phrase|wort)?|qwert[yz]?|asdf(gh)?|letmein|welcome|admin|iloveyou|bitcoin|satoshi|nostr|(19|20)\d\d|0?123(4(5(6(7(89?0?)?)?)?)?)?|abc(d(ef?)?)?/gi

export const SHORTEST = 10

/** A rough measure from 0 to 1. Length counts most; repeating yourself and common words don't help. */
export function strength(passphrase: string) {
  const own = passphrase.replace(GUESSED, '*')
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z\d]/].filter((kind) => kind.test(own)).length
  const different = new Set(own.toLowerCase()).size
  const length = Math.min(own.length, different * 2.2)
  return Math.min(1, (length * (0.8 + kinds * 0.12)) / 24)
}

export const isStrong = (passphrase: string) =>
  passphrase.length >= SHORTEST && strength(passphrase) > 0.42
