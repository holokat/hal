import { useMemo, useState } from 'react'
import { readKey } from '../keys'
import type { TIdentity } from '../types'
import { Choices, FACES, nextFace, Rise, SecretField, send, Trouble, useTask } from './shared'

const any = <T,>(all: T[], used: T[]) => {
  const free = all.filter((one) => !used.includes(one))
  const from = free.length ? free : all
  return from[Math.floor(Math.random() * from.length)]
}

/** A new identity, or one somebody has already. The rings rise as it gets its name. */
export default function AddIdentity({
  identities,
  onDone
}: {
  identities: TIdentity[]
  onDone: (pubkey: string, isNew: boolean) => void
}) {
  const used = identities.map((one) => one.face)
  const [way, setWay] = useState<'new' | 'bring'>('new')
  const [name, setName] = useState('')
  const [face, setFace] = useState(() => any(FACES, used))
  const [value, setValue] = useState('')
  const [password, setPassword] = useState('')
  const { error, isBusy, run, clear } = useTask()
  const typed = useMemo(() => readKey(value), [value])
  const isKnown = typed.is === 'key' && identities.some(({ pubkey }) => pubkey === typed.pubkey)
  const isReady =
    way === 'new' || (typed.is === 'key' && !isKnown) || (typed.is === 'backup' && !!password)

  const hint = !value
    ? ''
    : isKnown
      ? 'This identity is in hal already.'
      : typed.is === 'public'
        ? 'That’s an Account ID, which everyone can see. You need the private key, which starts with nsec.'
        : typed.is === 'nothing' && value.trim().length >= 60
          ? 'Something in this key is wrong. Copy it again and make sure you have all of it.'
          : ''

  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault()
        if (!isReady || isBusy) return
        void run(async () => {
          const pubkey = await send<string>({
            do: 'add',
            name,
            face,
            ...(way === 'bring' ? { value, password } : {})
          })
          setValue('')
          onDone(pubkey, way === 'new')
        })
      }}
    >
      <button
        type="button"
        className="bare"
        aria-label="Another shape"
        title="Another shape"
        onClick={() => setFace(nextFace(face, used))}
      >
        <Rise
          face={face}
          isBusy={isBusy}
          level={name.length / 12 + (way === 'bring' && typed.is !== 'nothing' && !hint ? 0.4 : 0)}
        />
      </button>
      <input
        className="name"
        value={name}
        maxLength={40}
        placeholder={identities.length ? 'Who else are you?' : 'Who are you?'}
        aria-label="Name"
        autoFocus
        onChange={(event) => setName(event.target.value)}
      />
      <Choices
        label="How to add it"
        value={way}
        options={[
          ['new', 'New'],
          ['bring', 'I have a key']
        ]}
        onChange={(next) => {
          setWay(next)
          clear()
        }}
      />
      {way === 'bring' && (
        <SecretField
          value={value}
          placeholder="Private key or backup"
          isWrong={!!hint}
          autoFocus
          onChange={(next) => {
            setValue(next)
            clear()
          }}
        />
      )}
      {way === 'bring' && typed.is === 'backup' && (
        <SecretField
          value={password}
          placeholder="Password of this backup"
          isWrong={!!error}
          onChange={(next) => {
            setPassword(next)
            clear()
          }}
        />
      )}
      <Trouble text={way === 'bring' ? hint || error : error} />
      <button className="button main" disabled={!isReady || isBusy}>
        {isBusy ? 'Adding…' : 'Add identity'}
      </button>
    </form>
  )
}
