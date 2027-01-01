import qrcode from 'qrcode-generator'
import { useMemo } from 'react'
import { Face } from './shared'

/** A QR code made of dots, in Halo's coral, like the one Halo shows. */
export default function Code({ text, face }: { text: string; face?: string }) {
  const { size, dots } = useMemo(() => {
    const code = qrcode(0, face ? 'H' : 'M')
    code.addData(text)
    code.make()
    const size = code.getModuleCount()
    const middle = (size - 1) / 2
    const isEye = (x: number, y: number) =>
      (x < 7 && y < 7) || (x >= size - 7 && y < 7) || (x < 7 && y >= size - 7)
    const dots: [number, number][] = []
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (!code.isDark(y, x) || isEye(x, y)) continue
        if (face && Math.hypot(x - middle, y - middle) < size * 0.14) continue
        dots.push([x, y])
      }
    }
    return { size, dots }
  }, [text, face])

  return (
    <div className="code">
      <svg fill="currentColor" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="QR code">
        {dots.map(([x, y]) => (
          <circle key={`${x} ${y}`} cx={x + 0.5} cy={y + 0.5} r="0.44" />
        ))}
        {[
          [0, 0],
          [size - 7, 0],
          [0, size - 7]
        ].map(([x, y]) => (
          <g key={`${x} ${y}`}>
            <rect
              x={x + 0.5}
              y={y + 0.5}
              width="6"
              height="6"
              rx="1.9"
              fill="none"
              stroke="currentColor"
            />
            <rect x={x + 2} y={y + 2} width="3" height="3" rx="1" />
          </g>
        ))}
      </svg>
      {face && <Face face={face} size={56} />}
    </div>
  )
}
