import { wordlist } from '@scure/bip39/wordlists/english.js'
import { npubEncode } from 'nostr-tools/nip19'
import { FormEvent, ReactNode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { isStrong, strength } from '../passphrase'
import type { TBook, TIdentity, TState } from '../types'
import AddIdentity from './AddIdentity'
import Code from './Code'
import './hal.css'
import {
  ago,
  Choices,
  CopyButton,
  Face,
  HoldButton,
  isCalm,
  hostOf,
  Icon,
  Logo,
  nextFace,
  Rise,
  Row,
  SecretField,
  send,
  shortId,
  Switch,
  Trouble,
  Unlock,
  useHal,
  useTask
} from './shared'

const go = (hash: string) => (location.hash = hash)
function useHash() {
  const [hash, setHash] = useState(location.hash.slice(1))
  useEffect(() => {
    const read = () => setHash(location.hash.slice(1))
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])
  return hash.split('/')
}

/** Five words out of 2048, picked by the browser's own randomness: about 55 bits. */
const suggest = () =>
  Array.from(crypto.getRandomValues(new Uint16Array(5)), (number) => wordlist[number % 2048]).join(
    ' '
  )

function Passphrase({
  button,
  onSave,
  children
}: {
  button: string
  onSave: (value: string) => Promise<unknown>
  children?: ReactNode
}) {
  const [first, setFirst] = useState('')
  const [second, setSecond] = useState('')
  const [suggested, setSuggested] = useState('')
  const { error, isBusy, run } = useTask()
  const level = strength(first)
  const isLong = isStrong(first)
  const isSame = first === second
  return (
    <form
      className="stack"
      onSubmit={(event) => {
        event.preventDefault()
        if (isLong && isSame && !isBusy) void run(() => onSave(first))
      }}
    >
      <Rise icon="key" isBusy={isBusy} level={level} />
      {children}
      {suggested && (
        <div className="words open">
          {suggested.split(' ').map((word) => (
            <b key={word}>{word}</b>
          ))}
          <span>Write these words on paper, then type them below.</span>
        </div>
      )}
      <SecretField value={first} placeholder="Passphrase" isNew autoFocus onChange={setFirst} />
      <SecretField
        value={second}
        placeholder="The same one again"
        isNew
        isWrong={!!second && !first.startsWith(second)}
        onChange={setSecond}
      />
      {first && !isLong && <p>Make it longer. A few unrelated words work well.</p>}
      <Trouble text={error} />
      <button className="button main" disabled={!isLong || !isSame || isBusy}>
        {isBusy ? 'Locking it in…' : button}
      </button>
      <button type="button" className="text" onClick={() => setSuggested(suggest())}>
        <Icon name="wand" size={18} />
        {suggested ? 'Other words' : 'Suggest one'}
      </button>
    </form>
  )
}

function Welcome() {
  const [isStarted, setStarted] = useState(false)
  const [face, setFace] = useState('moon')
  useEffect(() => {
    if (isCalm()) return
    const timer = setInterval(() => setFace((now) => nextFace(now)), 1800)
    return () => clearInterval(timer)
  }, [])
  if (isStarted) {
    return (
      <section className="narrow">
        <Passphrase
          button="Use this passphrase"
          onSave={(passphrase) => send({ do: 'setUp', passphrase })}
        >
          <h1>Choose a passphrase</h1>
          <p>
            It locks your keys on this computer. Nobody can reset it for you, so keep it somewhere
            safe.
          </p>
        </Passphrase>
      </section>
    )
  }
  return (
    <section className="narrow">
      <Rise face={face} />
      <h1>All of you, in one place</h1>
      <p>hal keeps your Nostr identities and signs for you. Sites never see your keys.</p>
      <button className="button main" onClick={() => setStarted(true)}>
        Start
      </button>
    </section>
  )
}

function Backup({ one, onDone }: { one: TIdentity; onDone: () => void }) {
  const [as, setAs] = useState<'backup' | 'key'>('backup')
  const [passphrase, setPassphrase] = useState('')
  const [secret, setSecret] = useState('')
  const [isSeen, setSeen] = useState(false)
  const { error, isBusy, run, clear } = useTask()
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!passphrase || isBusy) return
    void run(async () => {
      setSecret(await send<string>({ do: 'reveal', pubkey: one.pubkey, passphrase, as }))
      setPassphrase('')
    })
  }
  const save = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([secret], { type: 'text/plain' }))
    link.download = `hal-${one.name.replace(/[^\p{L}\d]+/gu, '-')}.txt`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }

  return (
    <section className="narrow">
      <Rise face={one.face} isBusy={isBusy} level={secret ? 1 : passphrase.length / 14} />
      <h1>{secret ? 'Keep this somewhere safe' : `Back up ${one.name}`}</h1>
      {!secret ? (
        <form className="stack" onSubmit={submit}>
          <p>If this computer breaks, a backup is the only way to get this identity back.</p>
          <Choices
            label="What to save"
            value={as}
            options={[
              ['backup', 'Locked backup'],
              ['key', 'Plain key']
            ]}
            onChange={setAs}
          />
          <p>
            {as === 'backup'
              ? 'It only opens with your hal passphrase. hal and many other Nostr apps can read it.'
              : 'Whoever sees the plain key can be you forever. Never paste it into a website.'}
          </p>
          <SecretField
            value={passphrase}
            placeholder="Your passphrase"
            isWrong={!!error}
            autoFocus
            onChange={(value) => {
              setPassphrase(value)
              clear()
            }}
          />
          <Trouble text={error} />
          <button className="button main" disabled={!passphrase || isBusy}>
            {isBusy ? 'Opening…' : as === 'backup' ? 'Make the backup' : 'Show the key'}
          </button>
          <button type="button" className="text" onClick={onDone}>
            Later
          </button>
        </form>
      ) : (
        <div className="stack">
          {as === 'backup' || isSeen ? (
            <>
              <Code text={secret.toUpperCase()} />
              <code className="secret">{secret}</code>
            </>
          ) : (
            <>
              <p>Make sure nobody is looking at your screen.</p>
              <HoldButton label="Hold to show" onDone={() => setSeen(true)} />
            </>
          )}
          <div className="pair">
            {as === 'backup' && (
              <button className="button" onClick={save}>
                <Icon name="download" size={18} />
                Save as a file
              </button>
            )}
            <CopyButton text={secret} label="Copy" />
          </div>
          <button
            className="button main"
            onClick={() => void send({ do: 'backedUp', pubkey: one.pubkey }).then(onDone)}
          >
            I’ve saved it
          </button>
        </div>
      )}
    </section>
  )
}

function Remove({ one, onDone }: { one: TIdentity; onDone: () => void }) {
  const [passphrase, setPassphrase] = useState('')
  const { error, isBusy, run, clear } = useTask()
  return (
    <div className="stack open">
      <p>
        {one.isBackedUp
          ? `This takes ${one.name} out of hal. You can add it again with its key.`
          : `There is no backup of ${one.name}. Without one, this identity is gone for good.`}
      </p>
      <SecretField
        value={passphrase}
        placeholder="Your passphrase"
        isWrong={!!error}
        autoFocus
        onChange={(value) => {
          setPassphrase(value)
          clear()
        }}
      />
      <Trouble text={error} />
      <div className="pair">
        <button className="button" onClick={onDone}>
          Keep it
        </button>
        {passphrase && !isBusy ? (
          <HoldButton
            label="Hold to remove"
            onDone={() => void run(() => send({ do: 'remove', pubkey: one.pubkey, passphrase }))}
          />
        ) : (
          <button className="button" disabled>
            {isBusy ? 'Removing…' : 'Hold to remove'}
          </button>
        )}
      </div>
    </div>
  )
}

function Person({
  one,
  used,
  isCurrent,
  isOpen,
  onOpen
}: {
  one: TIdentity
  used: string[]
  isCurrent: boolean
  isOpen: boolean
  onOpen: () => void
}) {
  const [view, setView] = useState<'edit' | 'code' | 'remove'>()
  const [name, setName] = useState(one.name)
  const { pubkey, face } = one
  const edit = (more: Partial<TIdentity>) =>
    void send({ do: 'edit', pubkey, name: name || one.name, face, ...more })
  const toggle = (next: typeof view) => setView(view === next ? undefined : next)
  return (
    <article data-open={isOpen || undefined} data-current={isCurrent || undefined}>
      <Row one={one} isOpen={isOpen} onPick={onOpen}>
        {!one.isBackedUp && <span>No backup</span>}
        {isCurrent && <span>In use</span>}
      </Row>
      {isOpen && (
        <div className="tools open">
          {!isCurrent && (
            <button onClick={() => send({ do: 'switch', pubkey })}>
              <Icon name="check" />
              Use
            </button>
          )}
          <button aria-expanded={view === 'code'} onClick={() => toggle('code')}>
            <Icon name="qr" />
            Share
          </button>
          <button aria-expanded={view === 'edit'} onClick={() => toggle('edit')}>
            <Icon name="wand" />
            Edit
          </button>
          <button onClick={() => go(`backup/${pubkey}`)}>
            <Icon name="key" />
            Back up
          </button>
          <button aria-expanded={view === 'remove'} onClick={() => toggle('remove')}>
            <Icon name="trash" />
            Remove
          </button>
        </div>
      )}
      {isOpen && view === 'code' && (
        <div className="stack open">
          <Code text={`nostr:${npubEncode(pubkey)}`} face={face} />
          <CopyButton text={npubEncode(pubkey)} label={shortId(pubkey)} />
        </div>
      )}
      {isOpen && view === 'edit' && (
        <div className="pair open">
          <label className="field">
            <input
              value={name}
              maxLength={40}
              aria-label="Name"
              autoFocus
              onChange={(event) => setName(event.target.value)}
              onBlur={() => edit({})}
            />
          </label>
          <button className="button" onClick={() => edit({ face: nextFace(face, used) })}>
            Another shape
          </button>
        </div>
      )}
      {isOpen && view === 'remove' && <Remove one={one} onDone={() => setView(undefined)} />}
    </article>
  )
}

function Identities({ book }: { book: TBook }) {
  const [open, setOpen] = useState<string>()
  return (
    <>
      <h1>Identities</h1>
      <div className="rows">
        {book.identities.map((one) => (
          <Person
            key={one.pubkey}
            one={one}
            used={book.identities.map(({ face }) => face)}
            isCurrent={one.pubkey === book.current}
            isOpen={one.pubkey === open}
            onOpen={() => setOpen(one.pubkey === open ? undefined : one.pubkey)}
          />
        ))}
        <button className="row add" onClick={() => go('add')}>
          <i>
            <Icon name="plus" />
          </i>
          <b>Add identity</b>
        </button>
      </div>
    </>
  )
}

function Sites({ book, blocked }: { book: TBook; blocked: string[] }) {
  const sites = Object.entries(book.sites).sort(([, a], [, b]) => b.usedAt - a.usedAt)
  const whoIs = (pubkey: string) => book.identities.find((one) => one.pubkey === pubkey)
  return (
    <>
      <h1>Sites</h1>
      {!sites.length && <p>Log in somewhere with a Nostr extension and it shows up here.</p>}
      {sites.map(([origin, site]) => {
        const who = whoIs(site.pubkey)
        return (
          <article className="site" key={origin}>
            <div>
              {who && <Face face={who.face} size={44} />}
              <b>{hostOf(origin)}</b>
              <button className="text" onClick={() => send({ do: 'disconnect', origin })}>
                Disconnect
              </button>
            </div>
            <Choices
              label={`Trust for ${hostOf(origin)}`}
              value={site.trust}
              options={[
                ['usual', 'Ask if unusual'],
                ['all', 'Sign everything']
              ]}
              onChange={(trust) => void send({ do: 'trust', origin, trust })}
            />
          </article>
        )
      })}
      {blocked.map((origin) => (
        <article className="site" key={origin}>
          <div>
            <b>{hostOf(origin)}</b>
            <button className="text" onClick={() => send({ do: 'unblock', origin })}>
              Blocked. Let it ask again
            </button>
          </div>
        </article>
      ))}
      {book.log.length > 0 && (
        <>
          <h2>Lately</h2>
          <ol className="log">
            {book.log.slice(0, 60).map(({ at, origin, pubkey, what, yes, times }, i) => {
              const who = whoIs(pubkey)
              return (
                <li key={`${at}-${i}`}>
                  {yes && who ? (
                    <Face face={who.face} size={34} />
                  ) : (
                    <Icon name="block" size={34} />
                  )}
                  <b>{`${yes ? what : `You said no: ${what}`}${times > 1 ? `, ${times} times` : ''}`}</b>
                  <span>{hostOf(origin)}</span>
                  <time>{ago(at)}</time>
                </li>
              )
            })}
          </ol>
        </>
      )}
    </>
  )
}

function Safety({ prefs }: Pick<TState, 'prefs'>) {
  const [now, setNow] = useState('')
  const [view, setView] = useState<'change' | 'changed'>()
  return (
    <>
      <h1>Safety</h1>
      <article>
        <b>Lock hal after</b>
        <Choices
          label="Lock hal after"
          value={prefs.lockAfter}
          options={[
            [5, '5 min'],
            [60, '1 hour'],
            [480, '8 hours'],
            [0, 'Browser closes']
          ]}
          onChange={(lockAfter) => void send({ do: 'prefs', prefs: { lockAfter } })}
        />
      </article>
      <Switch
        on={prefs.lockWithScreen}
        label="Lock with my screen"
        onChange={(lockWithScreen) => void send({ do: 'prefs', prefs: { lockWithScreen } })}
      />
      <Switch
        on={prefs.openLinksInHalo}
        label="Open nostr: links in Halo"
        onChange={(openLinksInHalo) => void send({ do: 'prefs', prefs: { openLinksInHalo } })}
      />
      {view === 'change' ? (
        <Passphrase
          button="Change it"
          onSave={async (next) => {
            await send({ do: 'passphrase', now, next })
            setNow('')
            setView('changed')
          }}
        >
          <p>Backups you made before still open with the old one.</p>
          <SecretField value={now} placeholder="Your passphrase now" onChange={setNow} />
        </Passphrase>
      ) : (
        <button className="button" onClick={() => setView('change')}>
          <Icon name={view === 'changed' ? 'check' : 'key'} />
          {view === 'changed' ? 'Passphrase changed' : 'Change my passphrase'}
        </button>
      )}
      <p>
        Your keys are encrypted on this computer behind your passphrase. hal can’t go online, so it
        can’t send them anywhere.
      </p>
    </>
  )
}

const TABS = [
  ['people', 'people', 'Identities'],
  ['sites', 'globe', 'Sites'],
  ['safety', 'shield', 'Safety']
] as const

function Page() {
  const state = useHal()
  const [place, detail] = useHash()
  const [isForgetting, setForgetting] = useState(false)

  if (!state) return <main className="page" />
  if (state.status === 'new') {
    return (
      <main className="page alone">
        <Welcome />
      </main>
    )
  }
  if (state.status === 'locked' || !state.book) {
    return (
      <main className="page alone">
        <section className="narrow">
          <Unlock title="hal is locked" />
          {!isForgetting ? (
            <button className="text" onClick={() => setForgetting(true)}>
              I forgot it
            </button>
          ) : (
            <div className="stack open">
              <p>
                Nobody can open hal without it. You can empty hal and add your identities again from
                their backups.
              </p>
              <HoldButton
                label="Hold to erase everything in hal"
                onDone={() => void send({ do: 'startOver' }).then(() => setForgetting(false))}
              />
            </div>
          )}
        </section>
      </main>
    )
  }

  const { book, prefs, blocked } = state
  const one =
    place === 'backup' ? book.identities.find(({ pubkey }) => pubkey === detail) : undefined
  if (one) {
    return (
      <main className="page alone">
        <Backup one={one} onDone={() => go('people')} />
      </main>
    )
  }
  if (!book.identities.length || place === 'add') {
    return (
      <main className="page alone">
        <section className="narrow">
          {book.identities.length > 0 && (
            <button className="icon corner" aria-label="Back" onClick={() => go('people')}>
              <Icon name="back" />
            </button>
          )}
          <AddIdentity
            identities={book.identities}
            onDone={(pubkey, isNew) => go(isNew ? `backup/${pubkey}` : 'people')}
          />
        </section>
      </main>
    )
  }

  const shown = TABS.some(([key]) => key === place) ? place : 'people'
  return (
    <main className="page">
      <header>
        <Logo onClick={() => go('people')} />
        <nav>
          {TABS.map(([key, icon, label]) => (
            <button
              key={key}
              aria-current={key === shown ? 'page' : undefined}
              onClick={() => go(key)}
            >
              <Icon name={icon} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        <button
          className="icon"
          aria-label="Lock hal"
          title="Lock hal"
          onClick={() => send({ do: 'lock' })}
        >
          <Icon name="lock" />
        </button>
      </header>
      <section key={shown} className="list">
        {shown === 'people' && <Identities book={book} />}
        {shown === 'sites' && <Sites book={book} blocked={blocked} />}
        {shown === 'safety' && <Safety prefs={prefs} />}
      </section>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<Page />)
