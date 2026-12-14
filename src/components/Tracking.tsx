import { useEffect, useState } from 'react'
import {
  ChartNoAxesColumnIncreasing,
  ArrowLeftRight,
  Camera,
  ChevronDown,
  CircleHelp,
  Cpu,
  Crosshair,
  Fingerprint,
  Gauge,
  Hand,
  HandFist,
  Keyboard,
  MousePointer2,
  Move,
  ScanLine,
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
export function paintHand(canvas: HTMLCanvasElement | null, hands: Landmark[][], aspect: number) {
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
  const w = Math.min(width, height * aspect)
  const h = Math.min(height, width / aspect)
  const left = (width - w) / 2,
    top = (height - h) / 2
  for (const hand of hands) {
    if (hand.length < 21) continue
    const xy = (index: number) => [left + (1 - hand[index].x) * w, top + hand[index].y * h] as const
    const gradient = context.createLinearGradient(left + w, top, left, top + h)
    gradient.addColorStop(0, '#76faff')
    gradient.addColorStop(0.45, '#03eaff')
    gradient.addColorStop(1, '#c077ff')
    context.save()
    context.beginPath()
    for (const index of [0, 1, 5, 9, 13, 17]) {
      const [x, y] = xy(index)
      context.lineTo(x, y)
    }
    context.closePath()
    context.fillStyle = '#17196848'
    context.fill()
    context.beginPath()
    for (const [from, to] of connections) {
      context.moveTo(...xy(from))
      context.lineTo(...xy(to))
    }
    context.strokeStyle = gradient
    context.lineWidth = 2.1
    context.shadowColor = '#16d8fa'
    context.shadowBlur = 11
    context.stroke()
    for (let index = 0; index < 21; index++) {
      const [x, y] = xy(index)
      context.beginPath()
      context.arc(x, y, [4, 8, 12, 16, 20].includes(index) ? 3.4 : 2.55, 0, Math.PI * 2)
      context.fillStyle = '#effdff'
      context.fill()
      context.strokeStyle = index < 9 ? '#55e5ff' : '#02dfff'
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
      if ((status === 'live' || status === 'starting') && latest.current) {
        paintHand(canvas.current, latest.current.hands, latest.current.aspect)
      } else paintHand(canvas.current, [], 1)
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
            <Camera />
          </span>
          <div>
            <h2 id="tracking-title">Live Webcam</h2>
            <span className="panel-subtitle">(Hand Tracking)</span>
          </div>
        </div>
        <span className={`tag ${state === 'live' ? 'online' : ''}`}>
          <i />
          {state === 'live' ? 'LIVE' : state === 'starting' ? 'LOADING' : 'STANDBY'}
        </span>
      </div>
      <div className={`camera-view ${active ? 'camera-active' : ''}`}>
        {!active && (
          <img
            className="standby-image"
            src={`${import.meta.env.BASE_URL}camera-standby.jpg`}
            alt="Standby portrait"
          />
        )}
        <video ref={videoRef} autoPlay playsInline muted aria-label="Mirrored camera feed" />
        <canvas ref={skeletonRef} aria-hidden="true" />
        <span className="board-corner top-left" />
        <span className="board-corner top-right" />
        <span className="board-corner bottom-left" />
        <span className="board-corner bottom-right" />
        {!active && (
          <span className="camera-watermark">
            <Crosshair /> STANDBY PREVIEW
          </span>
        )}
        {state === 'starting' && (
          <span className="camera-watermark">
            <ScanLine /> STARTING CAMERA
          </span>
        )}
        <div className="camera-label">
          <span className="feed-chip">
            <i className={state === 'live' && stats.hands > 0 ? 'live-dot' : ''} />
            {state === 'live'
              ? stats.hands
                ? `${stats.hands} ${stats.hands === 1 ? 'Hand' : 'Hands'} Detected`
                : 'Looking for a hand'
              : state === 'starting'
                ? 'Initializing tracking'
                : 'Camera Off'}
          </span>
          <span className="feed-chip">
            Hand ID <strong>{stats.confidence === null ? '—' : `${(stats.confidence * 100).toFixed(1)}%`}</strong>
          </span>
        </div>
      </div>
      {error && (
        <p className="camera-error" role="alert">
          {error}
        </p>
      )}
      <div className="camera-controls">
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
        <button
          type="button"
          className="icon-button calibrate-button"
          title="Calibrate Tracking"
          aria-label="Calibrate Tracking"
          onClick={onCalibration}
        >
          <Crosshair />
        </button>
      </div>
    </section>
  )
}

export const gestureGuide = [
  { title: 'Index Point', subtitle: 'Move the cursor', icon: MousePointer2, color: 'cyan' },
  { title: 'Pinch', subtitle: 'Select a key or button', icon: Fingerprint, color: 'violet' },
  { title: 'Pinch & Drag', subtitle: 'Draw or adjust a slider', icon: Move, color: 'blue' },
  { title: 'Open Palm', subtitle: 'Pause gesture input', icon: Hand, color: 'pink' },
  {
    title: 'Fist',
    subtitle: 'In Drawing mode, point first, then hold a fist to open the clear confirmation.',
    icon: HandFist,
    color: 'violet',
  },
  { title: 'Two Fingers', subtitle: 'Hold to switch modes', icon: ArrowLeftRight, color: 'green' },
  { title: 'Swipe', subtitle: 'Navigate in Control mode', icon: Zap, color: 'amber' },
]

export function GestureLibrary({ onHelp }: { onHelp: (gesture?: string) => void }) {
  const quickActions = [
    { title: 'Pinch', detail: 'Select', icon: Fingerprint },
    { title: 'Open Palm', detail: 'Pause', icon: Hand },
    { title: 'Fist', detail: 'Clear', icon: HandFist },
    { title: 'Two Fingers', detail: 'Mode', icon: Move },
    { title: 'Swipe', detail: 'Back/Next', icon: ArrowLeftRight },
  ]
  return (
    <section className="panel gesture-panel" aria-labelledby="gestures-title">
      <div className="panel-heading">
        <div className="panel-title">
          <span className="panel-icon violet">
            <Hand />
          </span>
          <div>
            <h2 id="gestures-title">Gesture Library</h2>
          </div>
        </div>
        <button
          className="icon-button help-button"
          type="button"
          title="Gesture help"
          aria-label="Gesture help"
          onClick={() => onHelp()}
        >
          <span>Quick Actions</span>
          <CircleHelp />
        </button>
      </div>
      <div className="gesture-tiles">
        {quickActions.map(({ title, detail, icon: Icon }) => (
          <button
            type="button"
            className="gesture-tile"
            key={title}
            onClick={() => onHelp(title)}
            aria-label={`${title} gesture help`}
          >
            <Icon />
            <strong>{title}</strong>
            <small>{detail}</small>
          </button>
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
      label: 'FPS',
      value: stats.fps === null ? '—' : Math.round(stats.fps),
      unit: '',
      icon: Gauge,
      color: 'cyan',
    },
    {
      label: 'Latency',
      value: stats.latency === null ? '—' : stats.latency.toFixed(1),
      unit: 'ms',
      icon: Zap,
      color: 'violet',
      description: stats.inference === null
        ? 'Time from submitting a camera frame to updating gesture controls.'
        : `Frame processing includes ${stats.inference.toFixed(1)} ms of model inference on average.`,
    },
    {
      label: 'Typing speed',
      value: wpm === null ? '—' : Math.round(wpm),
      unit: 'wpm',
      icon: Keyboard,
      color: 'green',
    },
  ]
  const orderedMetrics = [metrics[2], metrics[0], metrics[1]]
  return (
    <section className="panel system-panel" aria-labelledby="system-title">
      <div className="panel-heading">
        <div className="panel-title">
          <span className="panel-icon cyan">
            <ChartNoAxesColumnIncreasing />
          </span>
          <div>
            <h2 id="system-title">System Dashboard</h2>
          </div>
        </div>
      </div>
      <div className="confidence-block" title="Handedness confidence estimates left or right classification">
        <Crosshair />
        <div>
          <div className="confidence-heading">
            <span>Hand ID Confidence</span>
            <strong>{stats.confidence === null ? '—' : `${(stats.confidence * 100).toFixed(1)}%`}</strong>
          </div>
          <div className="confidence-track" aria-hidden="true">
            <span style={{ width: `${(stats.confidence ?? 0) * 100}%` }} />
          </div>
        </div>
      </div>
      <div className="metrics">
        {orderedMetrics.map(({ label, value, unit, icon: Icon, color, description }) => (
          <div className="metric" key={label} title={description}>
            <Icon className={color} />
            <span>{label}</span>
            <strong>
              {value} <small>{unit}</small>
            </strong>
          </div>
        ))}
      </div>
      <div className="system-actions">
        <div className="engine-status">
          <Cpu />
          <span>{stats.engine ?? 'Engine idle'}</span>
        </div>
        <button type="button" className="subtle-button test-button" onClick={onTest}>
          <Crosshair /> Accuracy Test
        </button>
      </div>
    </section>
  )
}
