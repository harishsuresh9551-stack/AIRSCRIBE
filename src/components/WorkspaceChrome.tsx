import { useEffect, useRef } from 'react'
import { Camera, Crosshair, Hand, Keyboard, Layers, Settings2, X, Zap } from 'lucide-react'
import type { CameraState } from '../core/useTracking'

export function OrbitHand() {
  return (
    <span className="orbit-hand" aria-hidden="true">
      <Hand />
      <i />
    </span>
  )
}

export function NeonRibbons({ header = false }: { header?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    const paint = () => {
      const { width, height } = canvas.getBoundingClientRect()
      if (!width || !height) return
      const scale = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      context.scale(scale, scale)
      const colors = ['#d330ff', '#7b39ff', '#143bff', '#00d3ff']
      const sides = header ? [1] : [0, 1]
      for (const side of sides) {
        const length = width * (header ? 0.99 : 0.29)
        for (let thread = 0; thread < 15; thread++) {
          const gradient = context.createLinearGradient(side ? width : 0, 0, side ? width - length : length, 0)
          colors.forEach((color, index) => gradient.addColorStop(index / colors.length, color))
          gradient.addColorStop(1, '#00a2ff00')
          context.beginPath()
          for (let step = 0; step <= 56; step++) {
            const t = step / 56
            const spread = thread / 14
            const x = side ? width - t * length : t * length
            const wave = Math.sin(t * 6.5 + spread * 1.65 + (side ? 0.65 : -0.45))
            const y = height * (0.52 + wave * (0.3 + spread * 0.15) + spread * 0.2)
            if (step === 0) context.moveTo(x, y)
            else context.lineTo(x, y)
          }
          context.strokeStyle = gradient
          context.globalAlpha = thread === 14 ? 0.9 : 0.23 + (thread % 3) * 0.11
          context.lineWidth = thread === 14 ? 1.35 : 0.65
          context.shadowColor = '#405bff'
          context.shadowBlur = thread === 14 ? 12 : 3
          context.stroke()
        }
      }
    }
    const observer = new ResizeObserver(paint)
    observer.observe(canvas)
    paint()
    return () => observer.disconnect()
  }, [header])
  return <canvas className={`neon-ribbons ${header ? 'header-ribbons' : ''}`} ref={ref} aria-hidden="true" />
}

export function CapabilityBar({
  calibrate,
  settings,
  guide,
  chooseMode,
  test,
}: {
  calibrate: () => void
  settings: () => void
  guide: () => void
  chooseMode: () => void
  test: () => void
}) {
  const links = [
    { label: 'Calibrated Tracking', icon: Crosshair, action: calibrate },
    { label: 'Smart Key Snapping', icon: Keyboard, action: settings },
    { label: 'Gesture Control', icon: Zap, action: guide },
    { label: 'Multi-Mode Interface', icon: Layers, action: chooseMode },
    { label: 'AI Gesture Recognition', icon: Settings2, action: test },
  ]
  return (
    <nav aria-label="Workspace shortcuts" className="capabilities">
      {links.map(({ label, icon: Icon, action }) => (
        <button type="button" key={label} onClick={action}>
          <Icon />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  )
}

export function WorkspaceFooter({
  camera,
  hasHand,
  paused,
}: {
  camera: CameraState
  hasHand: boolean
  paused: boolean
}) {
  return (
    <footer className="footer">
      <NeonRibbons />
      <div className="footer-motto">
        <Hand />
        <span>
          Type. Draw. Control. <strong>in the Air.</strong>
        </span>
      </div>
      <div className="footer-status">
        <span className="status-pill">
          <Camera />
          <span>
            Camera{' '}
            <strong className={camera === 'live' ? 'status-live' : ''}>
              {camera === 'live' ? 'Connected' : camera === 'starting' ? 'Starting' : 'Off'}
            </strong>
          </span>
        </span>
        <span className="status-pill">
          <Hand />
          <span>
            Gesture{' '}
            <strong className={hasHand && !paused ? 'status-live' : ''}>
              {paused ? 'Paused' : hasHand ? 'Active' : 'Standby'}
            </strong>
          </span>
        </span>
      </div>
      <span className="footer-brand">AIRSCRIBE</span>
    </footer>
  )
}
