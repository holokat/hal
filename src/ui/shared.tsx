import { npubEncode } from 'nostr-tools/nip19'
import { CSSProperties, FormEvent, ReactNode, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { TCommand, TIdentity, TState } from '../types'
import { HALO_WORD } from './artwork'
import { ICONS } from './icons'

export async function send<T = void>(command: TCommand): Promise<T> {
  const answer = await chrome.runtime.sendMessage(command)
  if (answer?.error) throw new Error(answer.error)
  return answer?.result as T
}

/** What hal knows right now. Follows every change, whichever window made it. */
export function useHal() {
  const [state, setState] = useState<TState>()
  useEffect(() => {
    let port: chrome.runtime.Port | undefined
    let isGone = false
    const refresh = () =>
      send<TState>({ do: 'state' }).then(
        (next) => !isGone && setState(next),
        () => undefined
      )
    const connect = () => {
      if (isGone) return
      port = chrome.runtime.connect()
      port.onMessage.addListener(refresh)
      port.onDisconnect.addListener(() => setTimeout(connect, 200))
      void refresh()
    }
    connect()
    const hello = setInterval(() => port?.postMessage('hello'), 20_000)
    let touched = 0
    const touch = () => {
      if (Date.now() - touched < 20_000) return
      touched = Date.now()
      void send({ do: 'touch' }).catch(() => undefined)
    }
    touch()
    window.addEventListener('pointerdown', touch)
    window.addEventListener('keydown', touch)
    return () => {
      isGone = true
      clearInterval(hello)
      port?.disconnect()
      window.removeEventListener('pointerdown', touch)
      window.removeEventListener('keydown', touch)
    }
  }, [])

  return state
}

export const isCalm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
export const shortId = (pubkey: string) => {
  const id = npubEncode(pubkey)
  return `${id.slice(0, 10)}…${id.slice(-5)}`
}
export const hostOf = (origin: string) => new URL(origin).host

export function ago(at: number) {
  const seconds = Date.now() / 1000 - at
  if (seconds < 60) return 'just now'
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`
  return new Date(at * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

export function Icon({ name, size = 20 }: { name: keyof typeof ICONS; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
      dangerouslySetInnerHTML={{ __html: ICONS[name] }}
    />
  )
}

export function Logo({ onClick }: { onClick?: () => void }) {
  const { width, height, letters, ring } = HALO_WORD
  return (
    <button className="logo" onClick={onClick} aria-label="hal">
      <svg viewBox={`0 -60 ${width} ${height + 60}`} aria-hidden>
        <path fill="currentColor" d={letters} />
        <circle
          cx={ring.x}
          cy={ring.y}
          r={ring.radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={ring.weight}
        />
      </svg>
    </button>
  )
}

// --- Faces -----------------------------------------------------------------------------------

const line = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2.4,
  strokeLinecap: 'round',
  strokeLinejoin: 'round'
} as const
const spin = (count: number) => Array.from({ length: count }, (_, i) => (i * 360) / count)

const SHAPES: Record<string, ReactNode> = {
  moon: <path d="M19.8 14.4A8.2 8.2 0 0 1 9.6 4.2a8.4 8.4 0 1 0 10.2 10.2Z" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4.4" />
      {spin(8).map((turn) => (
        <path key={turn} d="M12 3v1.8" transform={`rotate(${turn} 12 12)`} {...line} />
      ))}
    </>
  ),
  spark: <path d="M12 2c1 6 4 9 10 10-6 1-9 4-10 10-1-6-4-9-10-10 6-1 9-4 10-10Z" />,
  flower: (
    <>
      {spin(6).map((turn) => (
        <circle key={turn} cx="12" cy="6.6" r="3.5" transform={`rotate(${turn} 12 12)`} />
      ))}
      <circle cx="12" cy="12" r="2.7" fill="var(--hole)" />
    </>
  ),
  bolt: (
    <path
      d="M14 2.2 4.8 13.6h5.6L9.2 21.8l10-12h-6Z"
      {...line}
      strokeWidth={1.2}
      fill="currentColor"
    />
  ),
  drop: <path d="M12 2.4c3.8 4.4 6.4 7.6 6.4 11.2a6.4 6.4 0 0 1-12.8 0c0-3.6 2.6-6.8 6.4-11.2Z" />,
  waves: (
    <>
      {[6.5, 12, 17.5].map((y) => (
        <path key={y} d={`M3 ${y}c2.2-2.6 4.2-2.6 6 0s3.8 2.6 6 0 4.2-2.6 6 0`} {...line} />
      ))}
    </>
  ),
  ghost: (
    <>
      <path d="M4.8 21V11a7.2 7.2 0 0 1 14.4 0v10l-2.4-2-2.4 2-2.4-2-2.4 2-2.4-2Z" />
      <circle cx="9.5" cy="11" r="1.4" fill="var(--hole)" />
      <circle cx="14.5" cy="11" r="1.4" fill="var(--hole)" />
    </>
  ),
  cat: (
    <>
      <path d="M4.5 3.5 9 6.8a11 11 0 0 1 6 0l4.5-3.3v9.7a7.5 7.5 0 0 1-15 0Z" />
      <circle cx="9.2" cy="12.4" r="1.3" fill="var(--hole)" />
      <circle cx="14.8" cy="12.4" r="1.3" fill="var(--hole)" />
    </>
  ),
  planet: (
    <>
      <circle cx="12" cy="12" r="5.6" />
      <ellipse
        cx="12"
        cy="12"
        rx="10.6"
        ry="3.4"
        transform="rotate(-24 12 12)"
        {...line}
        strokeWidth={1.9}
      />
    </>
  ),
  heart: (
    <path d="M12 21C6.2 16.8 3 13.4 3 9.3a4.9 4.9 0 0 1 9-2.7 4.9 4.9 0 0 1 9 2.7c0 4.1-3.2 7.5-9 11.7Z" />
  ),
  leaf: (
    <>
      <path d="M20.5 3.5C10 3.5 4.5 8 4.5 14c0 3 2.3 5.5 5.5 5.5 6.5 0 10.5-6 10.5-16Z" />
      <path d="M3.5 21 14 10.5" {...line} />
      <path d="M9.5 15 14 10.5" {...line} stroke="var(--hole)" strokeWidth={1.6} />
    </>
  )
}
export const FACES = Object.keys(SHAPES)

/** A shape inside its halo. */
export function Face({ face, size = 44 }: { face: string; size?: number }) {
  return (
    <span
      className="face"
      style={{ width: size, height: size, borderWidth: size * 0.1 }}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" width={size * 0.48} height={size * 0.48} fill="currentColor">
        {SHAPES[face] ?? SHAPES.spark}
      </svg>
    </span>
  )
}

/**
 * Halo's rings. They hide behind the top one until there is something to rise for: a name or a
 * passphrase being typed, or somebody to show.
 */
export function Rise({
  level = 1,
  face,
  icon,
  isBusy,
  isDone,
  isLow
}: {
  level?: number
  face?: string
  icon?: keyof typeof ICONS
  isBusy?: boolean
  isDone?: boolean
  isLow?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(0)
  useEffect(() => {
    const timer = setTimeout(() => setShown(Math.min(1, level)), 30)
    return () => clearTimeout(timer)
  }, [level])
  useEffect(() => {
    const lean = (event: PointerEvent) =>
      ref.current?.style.setProperty('--lean', `${(event.clientX / innerWidth - 0.5) * 22}px`)
    window.addEventListener('pointermove', lean, { passive: true })
    return () => window.removeEventListener('pointermove', lean)
  }, [])

  // Every ring stands on the lowest one, which stays where it is.
  const last = isLow ? 3 : 5
  const rest = 58 + last * 15
  const height = rest + 60
  return (
    <div
      ref={ref}
      className="rise"
      data-busy={isBusy || undefined}
      data-done={isDone || undefined}
      style={{ '--level': shown } as CSSProperties}
      aria-hidden
    >
      <svg viewBox={`0 0 200 ${height}`} width="200" height={height}>
        {Array.from({ length: last + 1 }, (_, i) => {
          const t = i / last
          const isTop = i === last
          const style = {
            '--t': t,
            '--i': i,
            '--far': `${-15 * i}px`,
            '--mix': `${t * 100}%`
          } as CSSProperties
          return (
            <g key={i} className={isTop ? 'ring top' : 'ring'} style={style}>
              <g>
                <circle cx="100" cy={rest} r={48 - 5 * t} strokeWidth={22 - 2 * t} />
                {isTop && (
                  <svg x="82" y={rest - 18} width="36" height="36" viewBox="0 0 24 24">
                    {icon ? (
                      <g fill="none" dangerouslySetInnerHTML={{ __html: ICONS[icon] }} />
                    ) : (
                      <g key={face} className="shape" fill="currentColor">
                        {SHAPES[face ?? ''] ?? SHAPES.spark}
                      </g>
                    )}
                  </svg>
                )}
              </g>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

/** Lets things move to their new places instead of jumping. */
export function glide(change: () => void) {
  if (!document.startViewTransition || isCalm()) return change()
  document.startViewTransition(() => flushSync(change))
}

/** One identity in a list of them. */
export function Row({
  one,
  onPick,
  isOpen,
  children
}: {
  one: Pick<TIdentity, 'pubkey' | 'name' | 'face'>
  onPick: () => void
  isOpen?: boolean
  children?: ReactNode
}) {
  return (
    <button className="row" aria-expanded={isOpen} onClick={onPick}>
      <Face face={one.face} size={40} />
      <b>{one.name}</b>
      {children}
    </button>
  )
}

// --- Parts -----------------------------------------------------------------------------------

export function Switch({
  on,
  label,
  onChange
}: {
  on: boolean
  label: string
  onChange: (on: boolean) => void
}) {
  return (
    <button className="switch" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <b>{label}</b>
      <i />
    </button>
  )
}

export function Choices<T extends string | number>({
  value,
  options,
  label,
  onChange
}: {
  value: T
  options: [T, string][]
  label: string
  onChange: (value: T) => void
}) {
  return (
    <div className="choices" role="radiogroup" aria-label={label}>
      {options.map(([key, name]) => (
        <button
          type="button"
          key={key}
          role="radio"
          aria-checked={key === value}
          onClick={() => onChange(key)}
        >
          {name}
        </button>
      ))}
    </div>
  )
}

export function CopyButton({
  text,
  label,
  isIcon
}: {
  text: string
  label: string
  isIcon?: boolean
}) {
  const [isDone, setDone] = useState(false)
  return (
    <button
      type="button"
      className={isIcon ? 'icon' : 'button'}
      aria-label={label}
      title={isIcon ? label : undefined}
      onClick={async () => {
        await navigator.clipboard.writeText(text)
        setDone(true)
        setTimeout(() => setDone(false), 1600)
      }}
    >
      <Icon name={isDone ? 'check' : 'copy'} />
      {!isIcon && (isDone ? 'Copied' : label)}
    </button>
  )
}

/** A secret being typed. It can be looked at, and the browser isn't asked to remember it. */
export function SecretField({
  value,
  placeholder,
  isWrong,
  autoFocus,
  isNew,
  onChange
}: {
  value: string
  placeholder: string
  isWrong?: boolean
  autoFocus?: boolean
  isNew?: boolean
  onChange: (value: string) => void
}) {
  const [isSeen, setSeen] = useState(false)
  return (
    <label className="field" data-wrong={isWrong || undefined}>
      <input
        type={isSeen ? 'text' : 'password'}
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        autoFocus={autoFocus}
        autoComplete={isNew ? 'new-password' : 'off'}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        type="button"
        className="icon"
        aria-label={isSeen ? 'Hide' : 'Show'}
        onClick={() => setSeen(!isSeen)}
      >
        <Icon name={isSeen ? 'eyeOff' : 'eye'} />
      </button>
    </label>
  )
}

/** Runs something that can go wrong, and keeps what to tell about it. */
export function useTask() {
  const [error, setError] = useState('')
  const [isBusy, setBusy] = useState(false)
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await work()
      return true
    } catch (problem) {
      setError((problem as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }
  return { error, isBusy, run, clear: () => setError('') }
}

export function Trouble({ text }: { text: string }) {
  if (!text) return null
  return (
    <p className="trouble" role="alert">
      {text}
    </p>
  )
}

export function Unlock({ title, children }: { title: string; children?: ReactNode }) {
  const [passphrase, setPassphrase] = useState('')
  const { error, isBusy, run, clear } = useTask()
  const form = useRef<HTMLFormElement>(null)
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!passphrase || isBusy) return
    if (await run(() => send({ do: 'unlock', passphrase }))) return
    setPassphrase('')
    form.current?.querySelector('input')?.focus()
    if (!isCalm()) {
      form.current?.animate(
        [0, -9, 8, -6, 4, 0].map((x) => ({ transform: `translateX(${x}px)` })),
        { duration: 360 }
      )
    }
  }
  return (
    <form ref={form} className="unlock" onSubmit={submit}>
      <Rise icon="lock" isBusy={isBusy} level={passphrase.length / 14} />
      <h1>{title}</h1>
      {children}
      <SecretField
        value={passphrase}
        placeholder="Your passphrase"
        isWrong={!!error}
        autoFocus
        onChange={(value) => {
          setPassphrase(value)
          if (error) clear()
        }}
      />
      <Trouble text={error} />
      <button className="button main wide" disabled={!passphrase || isBusy}>
        {isBusy ? 'Opening…' : 'Unlock'}
      </button>
    </form>
  )
}

/** Press and hold, for what can't be taken back. Works with Enter and Space too. */
export function HoldButton({ label, onDone }: { label: string; onDone: () => void }) {
  const [isHeld, setHeld] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const start = () => {
    if (timer.current) return
    setHeld(true)
    timer.current = setTimeout(onDone, 900)
  }
  const stop = () => {
    clearTimeout(timer.current)
    timer.current = undefined
    setHeld(false)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  const isKey = (key: string) => key === 'Enter' || key === ' '
  return (
    <button
      type="button"
      className="button main wide hold"
      data-held={isHeld || undefined}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onBlur={stop}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (!isKey(event.key)) return
        event.preventDefault()
        if (!event.repeat) start()
      }}
      onKeyUp={(event) => isKey(event.key) && stop()}
    >
      <span>{isHeld ? 'Keep holding…' : label}</span>
    </button>
  )
}

/** The next shape nobody has yet, so that no two identities look the same. */
export function nextFace(face: string, used: string[] = []) {
  const at = FACES.indexOf(face)
  const after = [...FACES.slice(at + 1), ...FACES.slice(0, Math.max(at, 0))]
  return after.find((one) => !used.includes(one)) ?? after[0]
}
