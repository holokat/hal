import { npubEncode } from 'nostr-tools/nip19'
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { isGoodOrigin } from '../rules'
import type { TIdentity } from '../types'
import AddIdentity from './AddIdentity'
import Code from './Code'
import './hal.css'
import {
  CopyButton,
  glide,
  hostOf,
  Icon,
  Logo,
  Rise,
  Row,
  send,
  shortId,
  Unlock,
  useHal
} from './shared'

const openPage = (hash = '') => {
  void chrome.tabs.create({ url: chrome.runtime.getURL(`page.html${hash}`) })
  window.close()
}

/** Brings the window with the questions back to the front. */
async function openAsk() {
  const windows = await chrome.windows.getAll({ windowTypes: ['popup'], populate: true })
  const url = chrome.runtime.getURL('ask.html')
  const found = windows.find(({ tabs }) => tabs?.some((one) => one.url?.startsWith(url)))
  if (found?.id) await chrome.windows.update(found.id, { focused: true })
  window.close()
}

/** Press the name to change it. The rings follow along, as when it was first typed. */
function Who({ one }: { one: TIdentity }) {
  const [draft, setDraft] = useState<string>()
  // Shown until hal's answer arrives, so the old name doesn't flash by.
  const [saved, setSaved] = useState<string>()
  const button = useRef<HTMLButtonElement>(null)
  const name = saved ?? one.name
  useEffect(() => setSaved(undefined), [one.name])

  const finish = (isKept: boolean) => {
    if (draft === undefined) return
    const next = draft.replace(/\s+/g, ' ').trim()
    setDraft(undefined)
    if (!isKept || !next || next === name) return
    setSaved(next)
    void send({ do: 'edit', pubkey: one.pubkey, name: next, face: one.face }).catch(() =>
      setSaved(undefined)
    )
  }
  const finishByKey = (isKept: boolean) => {
    flushSync(() => finish(isKept))
    button.current?.focus()
  }

  return (
    <>
      <Rise face={one.face} level={draft === undefined ? 1 : draft.trim().length / 12} />
      {draft === undefined ? (
        <h1>
          <button
            ref={button}
            className="rename"
            title="Rename"
            aria-label={`Rename ${name}`}
            onClick={() => setDraft(name)}
          >
            {name}
            <Icon name="pencil" size={18} />
          </button>
        </h1>
      ) : (
        <input
          className="rename"
          value={draft}
          maxLength={40}
          placeholder="Name"
          aria-label="Name"
          autoComplete="off"
          spellCheck={false}
          autoFocus
          onFocus={(event) => event.target.select()}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => finish(true)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return
            if (event.key !== 'Enter' && event.key !== 'Escape') return
            // Otherwise Escape closes hal's window.
            event.preventDefault()
            finishByKey(event.key === 'Enter')
          }}
        />
      )}
    </>
  )
}

function Popup() {
  const state = useHal()
  const [tab, setTab] = useState<chrome.tabs.Tab>()
  const [view, setView] = useState<'home' | 'add' | 'code'>('home')
  const [picked, setPicked] = useState<string>()
  const [isTold, setTold] = useState(false)

  useEffect(() => {
    void chrome.tabs.query({ active: true, currentWindow: true }).then(([first]) => setTab(first))
  }, [])

  const identities = state?.book?.identities ?? []
  const origin = tab?.url ? new URL(tab.url).origin : undefined
  const here = isGoodOrigin(origin) ? origin : undefined
  const site = here ? state?.book?.sites[here] : undefined
  // On a connected site, this is who you are there.
  const active = picked ?? site?.pubkey ?? state?.book?.current
  const current = identities.find(({ pubkey }) => pubkey === active) ?? identities[0]
  const others = identities.filter((one) => one !== current)

  const pick = (pubkey: string) => {
    if (pubkey === current?.pubkey) return
    glide(() => {
      setPicked(pubkey)
      setView('home')
    })
    void send<boolean>({ do: 'switch', pubkey, tabId: tab?.id }).then(setTold)
  }

  useEffect(() => {
    const onKey = ({ key }: KeyboardEvent) => {
      // Digits are part of a name while it is being typed.
      if (document.activeElement instanceof HTMLInputElement) return
      if (view === 'home' && /^[1-9]$/.test(key) && identities[Number(key) - 1]) {
        pick(identities[Number(key) - 1].pubkey)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!state) return <main className="popup" />
  if (state.status === 'new') {
    return (
      <main className="popup middle">
        <Rise icon="key" />
        <h1>Hi, I’m hal</h1>
        <p>I keep your Nostr identities and sign for you.</p>
        <button className="button main" onClick={() => openPage()}>
          Set me up
        </button>
      </main>
    )
  }
  if (state.status === 'locked') {
    return (
      <main className="popup">
        <Unlock title="Hi again" />
      </main>
    )
  }

  return (
    <main className="popup">
      <header>
        {view === 'home' ? (
          <Logo onClick={() => openPage()} />
        ) : (
          <button className="icon" aria-label="Back" onClick={() => glide(() => setView('home'))}>
            <Icon name="back" />
          </button>
        )}
        <button
          className="icon"
          aria-label="Lock hal"
          title="Lock hal"
          onClick={() => send({ do: 'lock' })}
        >
          <Icon name="lock" />
        </button>
        <button className="icon" aria-label="Settings" title="Settings" onClick={() => openPage()}>
          <Icon name="gear" />
        </button>
      </header>

      {view === 'add' || !current ? (
        <AddIdentity
          identities={identities}
          onDone={(pubkey) => {
            setPicked(pubkey)
            setView('home')
          }}
        />
      ) : view === 'code' ? (
        <Code text={`nostr:${npubEncode(current.pubkey)}`} face={current.face} />
      ) : (
        <>
          <div className="who">
            <Who key={current.pubkey} one={current} />
            <div>
              <span>{shortId(current.pubkey)}</span>
              <CopyButton isIcon text={npubEncode(current.pubkey)} label="Copy Account ID" />
              <button
                className="icon"
                aria-label="Show QR code"
                title="Show QR code"
                onClick={() => glide(() => setView('code'))}
              >
                <Icon name="qr" />
              </button>
            </div>
          </div>
          {!current.isBackedUp && (
            <button className="button" onClick={() => openPage(`#backup/${current.pubkey}`)}>
              <Icon name="key" />
              Back up your key
            </button>
          )}
          <div className="rows">
            {others.map((one) => (
              <Row key={one.pubkey} one={one} onPick={() => pick(one.pubkey)} />
            ))}
            <button className="row add" onClick={() => glide(() => setView('add'))}>
              <i>
                <Icon name="plus" />
              </i>
              <b>Add identity</b>
            </button>
          </div>
          {state.asks.length > 0 && (
            <button className="button main" onClick={() => void openAsk()}>
              A site is waiting for you
              <Icon name="next" />
            </button>
          )}
          {here && site && (
            <div className="here">
              <span>
                <b>{hostOf(here)}</b>
                <span>{site.trust === 'all' ? 'Signs everything' : 'Trusted'}</span>
              </span>
              {isTold ? (
                <button
                  className="text"
                  onClick={() => void chrome.tabs.reload(tab!.id!).then(() => window.close())}
                >
                  Reload it
                </button>
              ) : (
                <button className="text" onClick={() => send({ do: 'disconnect', origin: here })}>
                  Disconnect
                </button>
              )}
            </div>
          )}
        </>
      )}
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<Popup />)
