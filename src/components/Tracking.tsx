import { useEffect, useRef, useState } from 'react'
import {
  ChartNoAxesColumnIncreasing,
  ArrowLeftRight,
  Camera,
  ChevronDown,
  CircleHelp,
  Cpu,
  Crosshair,
  Eye,
  Fingerprint,
  Gauge,
  Hand,
  HandFist,
  Keyboard,
  Layers,
  MousePointer2,
  Move,
  ScanLine,
  Square,
  Video,
  Zap,
} from 'lucide-react'
import { paint, type Stroke } from '../core/drawing'
import { videoFrameBox, type Landmark } from '../core/gestures'
import type { AccuracySummary } from '../core/preferences'
import type { CameraState, TrackingStats } from '../core/useTracking'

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
export function paintHand(
  canvas: HTMLCanvasElement | null,
  hands: Landmark[][],
  aspect: number,
  options: { mirror?: boolean; fit?: 'cover' | 'contain' } = {},
) {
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
  const box = videoFrameBox(width, height, aspect, options.fit ?? 'contain')
  const mirror = options.mirror !== false
  for (const hand of hands) {
    if (hand.length < 21) continue
    const xy = (index: number) =>
      [box.left + (mirror ? 1 - hand[index].x : hand[index].x) * box.width, box.top + hand[index].y * box.height] as const
    const gradient = context.createLinearGradient(box.left + box.width, box.top, box.left, box.top + box.height)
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
    context.lineCap = 'round'
    context.lineJoin = 'round'
    context.strokeStyle = '#16d8fa38'
    context.lineWidth = 6
    context.stroke()
    context.strokeStyle = gradient
    context.lineWidth = 2.1
    context.stroke()
    for (let index = 0; index < 21; index++) {
      const [x, y] = xy(index)
      context.beginPath()
      context.arc(x, y, [4, 8, 12, 16, 20].includes(index) ? 3.5 : 2.55, 0, Math.PI * 2)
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
  options: { mirror?: boolean; fit?: 'cover' | 'contain' } = {},
) {
  const mirror = options.mirror !== false
  const fit = options.fit ?? 'contain'
  useEffect(() => {
    const draw = () => {
      if ((status === 'live' || status === 'starting') && latest.current) {
        paintHand(canvas.current, latest.current.hands, latest.current.aspect, { mirror, fit })
      } else paintHand(canvas.current, [], 1, { mirror, fit })
    }
    const observer = new ResizeObserver(draw)
    if (canvas.current) observer.observe(canvas.current)
    draw()
    return () => observer.disconnect()
  }, [canvas, latest, status, mirror, fit])
}

interface CameraProps {
  videoRef: React.RefObject<HTMLVideoElement | null>
  skeletonRef: React.RefObject<HTMLCanvasElement | null>
  state: CameraState
  error: string
  cameraId: string
  devices: MediaDeviceInfo[]
  stats: TrackingStats
  mirror?: boolean
  strokes?: Stroke[]
  start: () => void
  stop: () => void
  onCamera: (id: string) => void
  onCalibration: () => void
  onOpenAr?: () => void
}

export function CameraPanel({
  videoRef,
  skeletonRef,
  state,
  error,
  cameraId,
  devices,
  stats,
  mirror = true,
  strokes = [],
  start,
  stop,
  onCamera,
  onCalibration,
  onOpenAr,
}: CameraProps) {
  const [menu, setMenu] = useState(false)
  const [showInkPreview, setShowInkPreview] = useState(true)
  const menuWrapRef = useRef<HTMLDivElement>(null)
  const inkPreviewRef = useRef<HTMLCanvasElement>(null)
  const active = state === 'live' || state === 'starting'
  const chosen = devices.find((device) => device.deviceId === cameraId)

  useEffect(() => {
    if (!menu) return
    const onPointerDown = (event: PointerEvent) => {
      if (!menuWrapRef.current?.contains(event.target as Node)) setMenu(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [menu])

  useEffect(() => {
    const canvas = inkPreviewRef.current
    if (!canvas) return
    const render = () => {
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
      if (active && showInkPreview) {
        for (const item of strokes) paint(context, item, width, height)
      }
    }
    const observer = new ResizeObserver(render)
    observer.observe(canvas)
    render()
    return () => observer.disconnect()
  }, [active, showInkPreview, strokes])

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
        <div className="camera-heading-actions">
          {active && (
            <button
              type="button"
              className={`subtle-button camera-chip-btn ${showInkPreview ? 'chip-active' : ''}`}
              title="Toggle live drawing preview over webcam"
              aria-pressed={showInkPreview}
              onClick={() => setShowInkPreview(!showInkPreview)}
            >
              <Eye /> AR Ink
            </button>
          )}
          <span className={`tag ${state === 'live' ? 'online' : ''}`}>
            <i />
            {state === 'live' ? 'LIVE' : state === 'starting' ? 'LOADING' : state === 'error' ? 'ERROR' : 'STANDBY'}
          </span>
        </div>
      </div>
      <div className={`camera-view ${active ? 'camera-active' : ''}`}>
        {!active && (
          <div className="camera-standby-hud" aria-hidden="true">
            <Camera />
            <span>Live camera ready</span>
          </div>
        )}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={mirror ? '' : 'unmirrored'}
          aria-label="Mirrored camera feed"
        />
        <canvas ref={inkPreviewRef} className="camera-ink-preview" aria-hidden="true" />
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
        <div className="camera-options" ref={menuWrapRef}>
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
        {onOpenAr && (
          <button
            type="button"
            className="icon-button"
            title="Open AR Workspace"
            aria-label="Open AR Workspace"
            onClick={onOpenAr}
          >
            <Layers />
          </button>
        )}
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
  { title: 'Index Point', subtitle: 'Move the glowing fingertip cursor', icon: MousePointer2, color: 'cyan' },
  { title: 'Pinch', subtitle: 'Select a key, brush, colour, or button', icon: Fingerprint, color: 'violet' },
  { title: 'Pinch & Drag', subtitle: 'Write or draw in the air, or drag a slider', icon: Move, color: 'blue' },
  { title: 'Open Palm', subtitle: 'Hold and release to pause or resume tracking', icon: Hand, color: 'pink' },
  { title: 'Two Fingers', subtitle: 'Hold to switch between Drawing and Typing modes', icon: ArrowLeftRight, color: 'green' },
  { title: 'Swipe', subtitle: 'Swipe Left / Right to Undo / Redo (or navigate in Control mode)', icon: Zap, color: 'amber' },
  {
    title: 'Fist',
    subtitle: 'In Drawing mode, point first, then hold a fist to open clear confirmation',
    icon: HandFist,
    color: 'violet',
  },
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
  accuracy,
  onTest,
}: {
  stats: TrackingStats
  wpm: number | null
  accuracy: AccuracySummary | null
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
        <div className="engine-status" title={accuracy ? `Measured pose test: ${accuracy.correct}/${accuracy.total} (${accuracy.rate}%)` : 'Run the 15-pose test to measure real gesture accuracy'}>
          <Cpu />
          <span>{stats.engine ?? 'Engine idle'}</span>
          {accuracy && <span className="accuracy-badge">· {accuracy.rate}% ({accuracy.correct}/{accuracy.total})</span>}
        </div>
        <button type="button" className="subtle-button test-button" onClick={onTest}>
          <Crosshair /> {accuracy ? 'Retest' : 'Accuracy Test'}
        </button>
      </div>
    </section>
  )
}
