import { useEffect, useState } from 'react'
import {
  Activity,
  ArrowLeftRight,
  Camera,
  ChevronDown,
  CircleHelp,
  Cpu,
  Crosshair,
  Fingerprint,
  Gauge,
  Hand,
  Keyboard,
  MousePointer2,
  Move,
  ScanLine,
  ShieldCheck,
  Square,
  Video,
  Zap,
} from 'lucide-react'
import type { CameraState, TrackingStats } from '../core/useTracking'
import type { Landmark } from '../core/gestures'

const connections = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
]
const guide: Landmark[] = [
  [0.59, 0.85],
  [0.48, 0.74],
  [0.38, 0.67],
  [0.3, 0.58],
  [0.18, 0.54],
  [0.42, 0.51],
  [0.36, 0.39],
  [0.3, 0.27],
  [0.27, 0.16],
  [0.52, 0.47],
  [0.48, 0.33],
  [0.46, 0.22],
  [0.45, 0.12],
  [0.63, 0.47],
  [0.64, 0.31],
  [0.65, 0.21],
  [0.67, 0.15],
  [0.72, 0.52],
  [0.79, 0.42],
  [0.83, 0.34],
  [0.86, 0.29],
].map(([x, y]) => ({ x: 1 - x, y, z: 0 }))

export function paintHand(canvas: HTMLCanvasElement | null, hands: Landmark[][], aspect: number, preview = false) {
  if (!canvas) return
  const context = canvas.getContext('2d')
  const width = canvas.clientWidth,
    height = canvas.clientHeight
  if (!context || !width || !height) return
  const scale = Math.min(window.devicePixelRatio || 1, 2)
  if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
  }
  context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0)
  context.clearRect(0, 0, width, height)
  const w = preview ? Math.min(width * 0.77, height * 0.86) : Math.min(width, height * aspect)
  const h = preview ? Math.min(height * 0.86, width * 0.77) : Math.min(height, width / aspect)
  const left = (width - w) / 2,
    top = (height - h) / 2
  for (const hand of hands) {
    if (hand.length < 21) continue
    const xy = (index: number) => [left + (1 - hand[index].x) * w, top + hand[index].y * h] as const
    const gradient = context.createLinearGradient(left + w, top, left, top + h)
    gradient.addColorStop(0, '#32e6ff')
    gradient.addColorStop(0.48, '#7394fe')
    gradient.addColorStop(1, '#a16fff')
    context.save()
    context.beginPath()
    for (const index of [0, 1, 5, 9, 13, 17]) {
      const [x, y] = xy(index)
      context.lineTo(x, y)
    }
    context.closePath()
    context.fillStyle = preview ? '#6755f025' : '#17196848'
    context.fill()
    context.beginPath()
    for (const [from, to] of connections) {
      context.moveTo(...xy(from))
      context.lineTo(...xy(to))
    }
    context.strokeStyle = gradient
    context.lineWidth = preview ? 1.45 : 2.1
    context.shadowColor = '#6b8cff'
    context.shadowBlur = preview ? 9 : 11
    context.stroke()
    for (let index = 0; index < 21; index++) {
      const [x, y] = xy(index)
      context.beginPath()
      context.arc(x, y, [4, 8, 12, 16, 20].includes(index) ? 3.4 : 2.55, 0, Math.PI * 2)
      context.fillStyle = '#121734'
      context.fill()
      context.strokeStyle = index < 9 ? '#55e5ff' : '#aa8aff'
      context.lineWidth = 1.25
      context.stroke()
    }
    context.restore()
  }
}

export function useSkeleton(
  status: CameraState,
  canvas: React.RefObject<HTMLCanvasElement | null>,
  latest: React.RefObject<{ hands: Landmark[][]; aspect: number } | null>,
) {
  useEffect(() => {
    const draw = () => {
      if (status === 'idle' || status === 'error') paintHand(canvas.current, [guide], 1, true)
      else if (latest.current) paintHand(canvas.current, latest.current.hands, latest.current.aspect)
      else paintHand(canvas.current, [], 1)
    }
    const observer = new ResizeObserver(draw)
    if (canvas.current) observer.observe(canvas.current)
    draw()
    return () => observer.disconnect()
  }, [canvas, latest, status])
}

interface CameraProps {
  videoRef: React.RefObject<HTMLVideoElement | null>
  skeletonRef: React.RefObject<HTMLCanvasElement | null>
  state: CameraState
  error: string
  cameraId: string
  devices: MediaDeviceInfo[]
  stats: TrackingStats
  start: () => void
  stop: () => void
  onCamera: (id: string) => void
  onCalibration: () => void
}

export function CameraPanel({
  videoRef,
  skeletonRef,
  state,
  error,
  cameraId,
  devices,
  stats,
  start,
  stop,
  onCamera,
  onCalibration,
}: CameraProps) {
  const [menu, setMenu] = useState(false)
  const active = state === 'live' || state === 'starting'
  const chosen = devices.find((device) => device.deviceId === cameraId)
  return (
    <section className="panel tracking-panel" aria-labelledby="tracking-title">
      <div className="panel-heading">
        <div className="panel-title">
          <span className="panel-icon cyan">
            <ScanLine />
          </span>
          <div>
            <h2 id="tracking-title">Hand Tracking</h2>
            <p>MediaPipe Vision</p>
          </div>
        </div>
        <span className={`tag ${state === 'live' ? 'online' : ''}`}>
          <i />
          {state === 'live' ? 'LIVE' : state === 'starting' ? 'LOADING' : 'STANDBY'}
        </span>
      </div>
      <div className={`camera-view ${active ? 'camera-active' : ''}`}>
        <video ref={videoRef} autoPlay playsInline muted aria-label="Mirrored camera feed" />
        <canvas ref={skeletonRef} aria-hidden="true" />
        <span className="board-corner top-left" />
        <span className="board-corner top-right" />
        <span className="board-corner bottom-left" />
        <span className="board-corner bottom-right" />
        {!active && (
          <span className="camera-watermark">
            <Crosshair /> LANDMARK PREVIEW
          </span>
        )}
        {state === 'starting' && (
          <span className="camera-watermark">
            <ScanLine /> STARTING CAMERA
          </span>
        )}
        <div className="camera-label">
          <i className={state === 'live' ? 'live-dot' : ''} />
          {state === 'live' ? 'LIVE FEED' : 'CAMERA FEED'}
          <span>{state === 'live' ? 'MIRRORED' : '01'}</span>
        </div>
      </div>
      <div className="tracking-state">
        <span className={stats.hands > 0 ? 'live-dot' : ''} />
        <span>
          {state === 'live'
            ? stats.hands
              ? `${stats.hands} ${stats.hands === 1 ? 'hand' : 'hands'} detected`
              : 'Looking for a hand…'
            : state === 'starting'
              ? 'Initializing hand tracking…'
              : 'Camera off'}
        </span>
        <span>{stats.hand ? `${stats.hand} hand` : '21 landmarks'}</span>
      </div>
      {error && (
        <p className="camera-error" role="alert">
          {error}
        </p>
      )}
      <div className="camera-options">
        <button className="camera-select" type="button" aria-expanded={menu} onClick={() => setMenu(!menu)}>
          <Video />
          <span>{chosen?.label || (chosen ? `Camera ${devices.indexOf(chosen) + 1}` : 'Default camera')}</span>
          <ChevronDown />
        </button>
        {menu && (
          <div className="camera-menu">
            <button
              type="button"
              onClick={() => {
                setMenu(false)
                onCamera('')
              }}
            >
              Default camera
            </button>
            {devices
              .filter((device) => device.deviceId)
              .map((device, index) => (
                <button
                  key={device.deviceId}
                  type="button"
                  onClick={() => {
                    setMenu(false)
                    onCamera(device.deviceId)
                  }}
                >
                  {device.label || `Camera ${index + 1}`}
                </button>
              ))}
          </div>
        )}
      </div>
      <button
        type="button"
        className={`primary-button camera-start ${active ? 'stop-camera' : ''}`}
        onClick={active ? stop : start}
      >
        {active ? <Square /> : <Camera />}
        {active ? 'Stop Camera' : 'Start Camera'}
      </button>
      <button type="button" className="subtle-button calibrate-button" onClick={onCalibration}>
        <Crosshair /> Calibrate Tracking
      </button>
      <div className="camera-privacy">
        <ShieldCheck /> Processed on this device
      </div>
    </section>
  )
}

export const gestureGuide = [
  { title: 'Index Point', subtitle: 'Move the cursor', icon: MousePointer2, color: 'cyan' },
  { title: 'Pinch', subtitle: 'Select a key or button', icon: Fingerprint, color: 'violet' },
  { title: 'Pinch & Drag', subtitle: 'Draw or adjust a slider', icon: Move, color: 'blue' },
  { title: 'Open Palm', subtitle: 'Pause gesture input', icon: Hand, color: 'pink' },
  { title: 'Two Fingers', subtitle: 'Hold to switch modes', icon: ArrowLeftRight, color: 'green' },
  { title: 'Swipe', subtitle: 'Navigate in Control mode', icon: Zap, color: 'amber' },
]

export function GestureLibrary({ onHelp }: { onHelp: () => void }) {
  return (
    <section className="panel gesture-panel" aria-labelledby="gestures-title">
      <div className="panel-heading">
        <div className="panel-title">
          <span className="panel-icon violet">
            <Hand />
          </span>
          <div>
            <h2 id="gestures-title">Gesture Library</h2>
            <p>Hands-free controls</p>
          </div>
        </div>
        <button
          className="icon-button help-button"
          type="button"
          title="Gesture help"
          aria-label="Gesture help"
          onClick={onHelp}
        >
          <CircleHelp />
        </button>
      </div>
      <div className="gesture-list">
        {gestureGuide.map(({ title, subtitle, icon: Icon, color }) => (
          <div className="gesture-row" key={title}>
            <span className={`gesture-icon ${color}`}>
              <Icon />
            </span>
            <div>
              <strong>{title}</strong>
              <small>{subtitle}</small>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

export function SystemPanel({
  stats,
  wpm,
  onTest,
}: {
  stats: TrackingStats
  wpm: number | null
  onTest: () => void
}) {
  const metrics = [
    {
      label: 'Tracking FPS',
      value: stats.fps === null ? '—' : Math.round(stats.fps),
      unit: 'fps',
      icon: Gauge,
      color: 'cyan',
    },
    {
      label: 'Inference latency',
      value: stats.latency === null ? '—' : stats.latency.toFixed(1),
      unit: 'ms',
      icon: Zap,
      color: 'violet',
    },
    {
      label: 'Typing speed',
      value: wpm === null ? '—' : Math.round(wpm),
      unit: 'wpm',
      icon: Keyboard,
      color: 'green',
    },
  ]
  return (
    <section className="panel system-panel" aria-labelledby="system-title">
      <div className="panel-heading">
        <div className="panel-title">
          <span className="panel-icon cyan">
            <Activity />
          </span>
          <div>
            <h2 id="system-title">System Dashboard</h2>
            <p>Live measurements</p>
          </div>
        </div>
      </div>
      <div className="metrics">
        {metrics.map(({ label, value, unit, icon: Icon, color }) => (
          <div className="metric" key={label}>
            <Icon className={color} />
            <span>{label}</span>
            <strong>
              {value} <small>{unit}</small>
            </strong>
          </div>
        ))}
      </div>
      <div className="engine-status" title="Handedness confidence estimates left or right classification">
        <Cpu />
        <span>{stats.engine ?? 'Engine idle'}</span>
        <strong>{stats.confidence === null ? '—' : `${Math.round(stats.confidence * 100)}% hand ID`}</strong>
      </div>
      <button type="button" className="subtle-button test-button" onClick={onTest}>
        <Crosshair /> Gesture Accuracy Test
      </button>
    </section>
  )
}
