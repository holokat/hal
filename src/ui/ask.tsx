import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, isForSelf, UNFAMILIAR } from '../rules'
import type { TAnswer, TAsk, TIdentity } from '../types'
import './hal.css'
import { glide, hostOf, Icon, Rise, Row, send, Unlock, useHal } from './shared'

const answer = (value: TAnswer) => void send({ do: 'answer', answer: value })

/** hal's own facts first, and then what the site wrote, which could say anything. */
function Preview({ ask }: { ask: TAsk }) {
  const { event } = ask.request
  const { lost, firstFollows, payTo } = ask
  if (!event) {
    if (!ask.request.method.endsWith('decrypt')) return null
    return (
      <p className="quote">
        {isForSelf(ask.request, ask.pubkey)
          ? 'Who you mute, your settings and the like. This isn’t your messages. Some apps keep a wallet there too, so say yes only to a site you trust.'
          : 'All of them, old and new. Say yes only where you read your messages.'}
      </p>
    )
  }
  if (lost) {
    return (
      <div className="lost">
        <b>{`−${lost.before - lost.left}`}</b>
        <p>{`Only ${lost.left} of the ${lost.before} people you follow would be left. If that’s not what you wanted, say no.`}</p>
      </div>
    )
  }
  if (firstFollows !== undefined) {
    return (
      <p className="quote">{`Your list would have ${firstFollows} people. If you follow many more than that, say no.`}</p>
    )
  }
  if (event.kind === 0) {
    try {
      const { name, display_name, about, lud16, lud06 } = JSON.parse(event.content)
      const zaps = lud16 || lud06
      return (
        <div className="quote">
          <b>{String(display_name || name || 'No name')}</b>
          {payTo ? (
            <p>
              {payTo.now
                ? `Zaps would go to ${payTo.now} from now on${payTo.before ? `, not to ${payTo.before}` : ''}.`
                : `Your address for zaps, ${payTo.before}, would be gone.`}
            </p>
          ) : (
            zaps && <p>{`Zaps go to ${String(zaps)}`}</p>
          )}
          {about && <p>{String(about)}</p>}
        </div>
      )
    } catch {
      return <p className="quote">This profile is broken, so it’s safer to say no.</p>
    }
  }
  const address = event.tags.find(([name]) => name === 'u')?.[1]
  if (event.kind === 27235) return address ? <p className="quote">{address}</p> : null
  const isKnown = describe(ask.request, ask.pubkey).does !== UNFAMILIAR
  return (
    <div className="quote">
      {!isKnown && <b>{`Kind ${event.kind}`}</b>}
      {event.content && <p>{`The site wrote: “${event.content}”`}</p>}
    </div>
  )
}

function Connect({ ask, identities }: { ask: TAsk; identities: TIdentity[] }) {
  const [pubkey, setPubkey] = useState(ask.pubkey)
  const [isOpen, setOpen] = useState(false)
  const who = identities.find((one) => one.pubkey === pubkey) ?? identities[0]
  return (
    <main className="ask">
      <Rise key={who.pubkey} face={who.face} />
      {isOpen ? (
        <div className="rows">
          {identities.map((one) => (
            <Row
              key={one.pubkey}
              one={one}
              onPick={() =>
                glide(() => {
                  setPubkey(one.pubkey)
                  setOpen(false)
                })
              }
            />
          ))}
        </div>
      ) : (
        <>
          <h1>{`Trust ${hostOf(ask.origin)}?`}</h1>
          <p>hal signs for you there, and asks when something looks unusual.</p>
          {identities.length > 1 && (
            <button
              className="text"
              aria-label={`You are ${who.name}. Change`}
              onClick={() => glide(() => setOpen(true))}
            >
              {`as ${who.name}`}
              <Icon name="next" size={16} />
            </button>
          )}
        </>
      )}
      <footer>
        <button
          className="button main"
          onClick={() => answer({ id: ask.id, yes: true, pubkey: who.pubkey, trust: 'usual' })}
        >
          Trust it
        </button>
        <button className="button" onClick={() => answer({ id: ask.id, yes: false })}>
          No
        </button>
        <button className="text" onClick={() => answer({ id: ask.id, yes: false, block: true })}>
          Never ask again
        </button>
      </footer>
    </main>
  )
}

function Approve({ ask, who, more }: { ask: TAsk; who: TIdentity; more: number }) {
  const [isOpen, setOpen] = useState(false)
  return (
    <main className="ask">
      <Rise face={who.face} isLow />
      <h1>{`Let ${hostOf(ask.origin)} ${describe(ask.request, ask.pubkey).does}?`}</h1>
      <div className="scroll">
        {isOpen ? <pre>{JSON.stringify(ask.request, null, 2)}</pre> : <Preview ask={ask} />}
      </div>
      <footer>
        <div className="pair">
          <button className="button" onClick={() => answer({ id: ask.id, yes: false })}>
            No
          </button>
          <button className="button main" onClick={() => answer({ id: ask.id, yes: true })}>
            {describe(ask.request, ask.pubkey).ask === 'once' && !ask.payTo ? 'Yes, always' : 'Yes'}
          </button>
        </div>
        <div className="links">
          <button className="text" aria-expanded={isOpen} onClick={() => setOpen(!isOpen)}>
            {isOpen ? 'Hide details' : 'Details'}
          </button>
          {more > 0 && (
            <button className="text" onClick={() => send({ do: 'refuseAll' })}>
              {`No to all ${more + 1}`}
            </button>
          )}
        </div>
      </footer>
    </main>
  )
}

function Ask() {
  const state = useHal()
  const [ready, setReady] = useState<string>()
  const ask = state?.asks.find(({ need }) => state.status === 'locked' || need !== 'unlock')

  // A question that pops up under a moving finger shouldn't get its answer by accident.
  useEffect(() => {
    const timer = setTimeout(() => setReady(ask?.id), 500)
    return () => clearTimeout(timer)
  }, [ask?.id])
  useEffect(() => {
    if (!state || state.asks.length) return
    const timer = setTimeout(() => window.close(), 900)
    return () => clearTimeout(timer)
  }, [state])

  if (!state) return null
  if (!ask) {
    return (
      <main className="ask middle">
        <Rise icon="check" isDone />
      </main>
    )
  }
  if (state.status === 'locked') {
    return (
      <main className="ask middle">
        <Unlock title={`${hostOf(ask.origin)} needs you`} />
        <button className="text" onClick={() => send({ do: 'refuseAll' })}>
          Not now
        </button>
      </main>
    )
  }
  const identities = state.book?.identities ?? []
  const who = identities.find(({ pubkey }) => pubkey === ask.pubkey) ?? identities[0]
  return (
    <div key={ask.id} inert={ready !== ask.id}>
      {ask.need === 'connect' ? (
        <Connect ask={ask} identities={identities} />
      ) : (
        <Approve ask={ask} who={who} more={state.asks.length - 1} />
      )}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<Ask />)
