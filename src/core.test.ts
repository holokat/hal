import assert from 'node:assert/strict'
import test from 'node:test'
import { generateSecretKey, getPublicKey, verifyEvent } from 'nostr-tools/pure'
import { npubEncode, nsecEncode } from 'nostr-tools/nip19'
import { act, readBackup, readKey, writeBackup } from './keys'
import { isStrong } from './passphrase'
import { describe, hasToAsk, isGoodOrigin, isOwnName, learn, remember, readRequest } from './rules'
import type { TRequest, TSite } from './types'
import { lockWith, newVaultKey, openWith, seal, unseal } from './vault'

const sign = (kind: number): TRequest => ({
  method: 'signEvent',
  event: { kind, content: '', tags: [], created_at: 1 }
})
const site = (more: Partial<TSite> = {}): TSite => ({
  pubkey: 'a',
  connectedAt: 0,
  usedAt: 0,
  trust: 'usual',
  known: [],
  ...more
})

test('the right passphrase opens the vault and a wrong one does not', async () => {
  const key = newVaultKey()
  const lock = await lockWith('correct horse battery', key)
  assert.deepEqual(await openWith('correct horse battery', lock), key)
  assert.equal(await openWith('correct horse batterz', lock), undefined)
  assert.ok(!JSON.stringify(lock).includes('correct'))
})

test('what is sealed can not be changed, or moved to another place', async () => {
  const key = newVaultKey()
  const secret = generateSecretKey()
  const sealed = await seal(key, secret, 'key a')
  assert.deepEqual(await unseal(key, sealed, 'key a'), secret)
  await assert.rejects(unseal(key, sealed, 'key b'))
  await assert.rejects(unseal(newVaultKey(), sealed, 'key a'))
  const broken = { ...sealed, data: (sealed.data[0] === 'A' ? 'B' : 'A') + sealed.data.slice(1) }
  await assert.rejects(unseal(key, broken, 'key a'))
  assert.notEqual((await seal(key, secret, 'key a')).data, sealed.data)
})

test('keys are recognised however they are written', () => {
  const secret = generateSecretKey()
  const pubkey = getPublicKey(secret)
  const nsec = nsecEncode(secret)
  for (const typed of [nsec, ` ${nsec.toUpperCase()}\n`, Buffer.from(secret).toString('hex')]) {
    const key = readKey(typed)
    assert.equal(key.is === 'key' && key.pubkey, pubkey)
  }
  assert.equal(readKey(npubEncode(pubkey)).is, 'public')
  assert.equal(readKey(nsec.slice(0, -1) + (nsec.endsWith('q') ? 'p' : 'q')).is, 'nothing')
  assert.equal(readKey('0'.repeat(64)).is, 'nothing')
  assert.equal(readKey('').is, 'nothing')
  const backup = writeBackup(secret, 'a password')
  assert.equal(readKey(backup).is, 'backup')
  assert.deepEqual(readBackup(backup, 'a password'), secret)
  assert.throws(() => readBackup(backup, 'another'))
})

test('only encrypted sites and this computer may ask', () => {
  for (const good of ['https://haloapp.fyi', 'http://localhost:5181', 'http://a.localhost']) {
    assert.ok(isGoodOrigin(good), good)
  }
  for (const bad of [
    'http://haloapp.fyi',
    'null',
    '',
    undefined,
    'file://',
    'https://a.b/c',
    'http://localhost.evil.com',
    'chrome-extension://abc'
  ]) {
    assert.ok(!isGoodOrigin(bad), String(bad))
  }
})

test('everyday things go through, and the rest is asked about', () => {
  for (const kind of [1, 6, 7, 1111, 10003, 22242, 30078]) {
    assert.ok(!hasToAsk(site(), sign(kind)), `kind ${kind}`)
  }
  for (const kind of [0, 3, 5, 62, 10002, 10050, 23194, 24133, 27235, 48123]) {
    assert.ok(hasToAsk(site(), sign(kind)), `kind ${kind}`)
  }
  assert.ok(hasToAsk(site(), { method: 'nip44.decrypt' }))
})

test('a yes is remembered, but only for what is safe to remember', () => {
  const here = site()
  for (const kind of [0, 5, 62, 23194, 24133, 48123]) learn(here, sign(kind))
  learn(here, { method: 'nip04.encrypt' })
  assert.deepEqual(here.known, ['sign 0', 'write'])
  assert.ok(!hasToAsk(here, sign(0)))
  assert.ok(!hasToAsk(here, { method: 'nip44.encrypt' }))
  for (const kind of [5, 62, 23194, 24133, 48123]) assert.ok(hasToAsk(here, sign(kind)))
  // Writing messages is not reading them.
  assert.ok(hasToAsk(here, { method: 'nip44.decrypt' }))
})

test('what somebody encrypts for themselves is not a private message', () => {
  for (const version of ['nip04', 'nip44'] as const) {
    const here = site()
    const own = { peer: here.pubkey }
    const other = { peer: 'b'.repeat(64) }
    // Muting somebody: nobody else could ever read it.
    assert.ok(!hasToAsk(here, { method: `${version}.encrypt`, ...own }))
    assert.ok(hasToAsk(here, { method: `${version}.encrypt`, ...other }))
    // Reading it back is asked about once, and doesn't open anybody's messages.
    const read: TRequest = { method: `${version}.decrypt`, ...own }
    assert.ok(hasToAsk(here, read))
    assert.ok(hasToAsk(site({ trust: 'all' }), read))
    learn(here, read)
    assert.deepEqual(here.known, ['read own'])
    assert.ok(!hasToAsk(here, read))
    assert.ok(hasToAsk(here, { method: `${version}.decrypt`, ...other }))
    // And a yes to messages is not a yes to this.
    const there = site()
    learn(there, { method: `${version}.decrypt`, ...other })
    assert.ok(hasToAsk(there, read))
  }
})

test('full trust still stops at money, erasing the account and reading messages', () => {
  const here = site({ trust: 'all' })
  for (const kind of [0, 1, 5, 24133, 48123]) assert.ok(!hasToAsk(here, sign(kind)))
  for (const kind of [62, 10019, 13194, 17375, 23194]) assert.ok(hasToAsk(here, sign(kind)))
  assert.ok(hasToAsk(here, { method: 'nip44.decrypt' }))
  assert.ok(!hasToAsk(here, { method: 'nip44.encrypt' }))
})

const people = (from: number, to: number): TRequest => ({
  method: 'signEvent',
  event: {
    kind: 3,
    content: '',
    created_at: 1,
    tags: Array.from({ length: to - from }, (_, i) => [
      'p',
      String(from + i).padStart(12, '0') + 'a'.repeat(52)
    ])
  }
})
const everyone = (count: number) => remember(people(0, count).event, {}, true)

test('a follow list that loses many people is asked about', () => {
  const here = site({ known: ['sign 3'] })
  const seen = everyone(100)
  assert.ok(!hasToAsk(here, people(0, 99), seen))
  assert.ok(!hasToAsk(here, people(0, 101), seen))
  assert.ok(!hasToAsk(here, people(0, 0), everyone(4)))
  assert.ok(hasToAsk(here, people(0, 3), seen))
  // Also where everything else is signed, and the first time, when there is nothing to compare with.
  assert.ok(hasToAsk(site({ trust: 'all' }), people(0, 3), seen))
  assert.ok(hasToAsk(here, people(0, 3)))
  // As many people, but other ones, or nobody at all.
  assert.ok(hasToAsk(here, people(200, 300), seen))
  const nobody = people(0, 0)
  nobody.event!.tags = Array.from({ length: 100 }, () => ['p'])
  assert.ok(hasToAsk(here, nobody, seen))
})

test('a follow list can’t be emptied a little at a time', () => {
  const here = site()
  let seen = everyone(100)
  let count = 100
  while (count > 0 && !hasToAsk(here, people(0, count - 4), seen)) {
    count -= 4
    seen = remember(people(0, count).event, seen, false)
  }
  assert.ok(count >= 80, `${count} left`)
})

test('another address for zaps is asked about', () => {
  const profile = (lud16?: string): TRequest => ({
    method: 'signEvent',
    event: { kind: 0, content: JSON.stringify({ name: 'Me', lud16 }), tags: [], created_at: 1 }
  })
  const here = site({ known: ['sign 0'] })
  const seen = remember(profile('me@good.example').event, {}, true)
  assert.ok(!hasToAsk(here, profile('me@good.example'), seen))
  for (const other of ['thief@bad.example', undefined]) {
    assert.ok(hasToAsk(here, profile(other), seen))
    assert.ok(hasToAsk(site({ trust: 'all' }), profile(other), seen))
  }
})

test('lists from the future are refused, but not notes', () => {
  const event = (kind: number) => ({ event: { kind, created_at: (Date.now() / 1000 + 1e6) | 0 } })
  for (const kind of [0, 3, 10002, 30023]) {
    assert.throws(() => readRequest('signEvent', event(kind)), /future/)
  }
  assert.ok(readRequest('signEvent', event(1)))
})

test('a pass to delete files is not a pass to upload one', () => {
  const pass = (action: string): TRequest => ({
    method: 'signEvent',
    event: { kind: 24242, content: '', tags: [['t', action]], created_at: 1 }
  })
  assert.ok(!hasToAsk(site(), pass('upload')))
  assert.ok(hasToAsk(site(), pass('delete')))
  const both = pass('upload')
  both.event!.tags.push(['t', 'delete'])
  assert.ok(hasToAsk(site(), both))
})

const signWith = (kind: number, tags: string[][]): TRequest => ({
  method: 'signEvent',
  event: { kind, content: '', tags, created_at: 1 }
})

test('a pass for one website is not a pass for another', () => {
  const pass = (...urls: string[]) =>
    signWith(
      27235,
      urls.map((url) => ['u', url])
    )
  const here = site()
  learn(here, pass('https://photos.example/upload'))
  assert.ok(!hasToAsk(here, pass('https://photos.example/other')))
  assert.ok(hasToAsk(here, pass('https://bank.example/')))
  assert.match(describe(pass('https://bank.example/')).does, /bank\.example/)
  for (const unclear of [
    pass(),
    pass('nonsense'),
    pass('https://a.example', 'https://b.example')
  ]) {
    learn(here, unclear)
    assert.ok(hasToAsk(here, unclear))
  }
})

test('deleting is asked about every time, with how much', () => {
  const here = site()
  const many = signWith(5, [
    ['e', 'a'],
    ['e', 'b']
  ])
  learn(here, many)
  assert.ok(hasToAsk(here, many))
  assert.match(describe(many).does, /2 things/)
})

test('a passphrase that is easy to guess is refused', () => {
  for (const weak of [
    'password123',
    'Bitcoin2024!',
    '1234567890',
    'aaaaaaaaaaaa',
    'qwerty1234',
    'short'
  ]) {
    assert.ok(!isStrong(weak), weak)
  }
  for (const strong of ['correct horse battery', 'maple tunnel orbit fox', 'u7!kPz0qLm#4']) {
    assert.ok(isStrong(strong), strong)
  }
})

test('broken and unknown requests are refused', () => {
  for (const [method, params] of [
    ['getPrivateKey', {}],
    ['signEvent', undefined],
    ['signEvent', { event: { kind: '1', content: '' } }],
    ['signEvent', { event: { kind: -1 } }],
    ['signEvent', { event: { kind: 1, tags: ['p'] } }],
    ['signEvent', { event: { kind: 1, tags: [[{}]] } }],
    ['signEvent', { event: { kind: 1, created_at: 'now' } }],
    ['signEvent', { event: { kind: 1, content: 'x'.repeat(1_000_001) } }],
    ['nip44.decrypt', { peer: 'x', ciphertext: 'y' }]
  ] as const) {
    assert.throws(
      () => readRequest(method, params),
      `${method} ${JSON.stringify(params)?.slice(0, 40)}`
    )
  }
  const { event } = readRequest('signEvent', {
    event: { kind: 1, content: 'hi', extra: 'no', id: 'x' }
  })
  assert.deepEqual(Object.keys(event!).sort(), ['content', 'created_at', 'kind', 'tags'])
})

test('signing and private messages work', () => {
  const me = generateSecretKey()
  const you = generateSecretKey()
  const signed = act(me, sign(1)) as any
  assert.ok(verifyEvent(signed))
  assert.equal(signed.pubkey, getPublicKey(me))
  for (const version of ['nip04', 'nip44'] as const) {
    const text = act(me, {
      method: `${version}.encrypt`,
      peer: getPublicKey(you),
      text: 'hi ☀️'
    }) as string
    assert.notEqual(text, 'hi ☀️')
    assert.equal(act(you, { method: `${version}.decrypt`, peer: getPublicKey(me), text }), 'hi ☀️')
  }
})

test('only a name somebody chose counts as a name', () => {
  assert.equal(isOwnName('Studio'), true)
  assert.equal(isOwnName('Identity 2'), false)
  assert.equal(isOwnName('  '), false)
})
