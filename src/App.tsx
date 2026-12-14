import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ChartNoAxesColumnIncreasing,
  Check,
  Crosshair,
  Grid2X2,
  Home as HomeIcon,
  Info,
  Layers,
  Maximize,
  Menu,
  Minimize,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { BrushSettings, DrawingPanel, initialCanvas } from './components/Drawing'
import { KeyboardPanel } from './components/Keyboard'
import { About, appModes, Home, Presets, Settings } from './components/Pages'
import {
  CameraPanel,
  GestureLibrary,
  gestureGuide,
  paintHand,
  SystemPanel,
  useSkeleton,
} from './components/Tracking'
import { CapabilityBar, NeonRibbons, OrbitHand, WorkspaceFooter } from './components/WorkspaceChrome'
import {
  GestureEngine,
  handPose,
  pinchRatio,
  type GestureAction,
  type Landmark,
  type Point,
  type Pose,
  type Target,
} from './core/gestures'
import {
  defaultBounds,
  defaults,
  modes,
  readPreferences,
  savePreferences,
  type Mode,
  type Preferences,
} from './core/preferences'
import { useTracking } from './core/useTracking'
import type { HandResult, TrackingFrame } from './core/vision'

const navigation = [
  { id: 'home', label: 'Home', icon: HomeIcon },
  { id: 'dashboard', label: 'Dashboard', icon: ChartNoAxesColumnIncreasing },
  { id: 'settings', label: 'Settings', icon: SlidersHorizontal },
  { id: 'presets', label: 'Presets', icon: Layers },
  { id: 'about', label: 'About', icon: Info },
] as const
type Page = (typeof navigation)[number]['id']
type Overlay =
  | { kind: 'help'; gesture?: string }
  | { kind: 'calibrate' | 'test' }
  | { kind: 'confirm'; title: string; action: () => void }
type Sample = { x: number; y: number; ratio: number; pose: Pose }
type Capture = { sampleAfter: number; samples: Sample[]; finish: (samples: Sample[]) => void; timer: number }
const gestureTrials = [
  'point',
  'pinch',
  'palm',
  'two',
  'fist',
  'pinch',
  'two',
  'point',
  'palm',
  'fist',
  'two',
  'palm',
  'pinch',
  'point',
  'fist',
] as const
const testedPoses = ['point', 'pinch', 'palm', 'two', 'fist'] as const
const poseNames: Record<Pose, string> = {
  point: 'Index Point',
  pinch: 'Pinch',
  palm: 'Open Palm',
  two: 'Two Fingers',
  fist: 'Fist',
  neutral: 'Other pose',
}

const readPage = (): Page => navigation.find(({ id }) => location.hash === `#${id}`)?.id ?? 'dashboard'
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]

function viewport(point: Point) {
  return { x: point.x * (window.innerWidth - 1), y: point.y * (window.innerHeight - 1) }
}

function Dialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => {
      dialog?.close()
    }
  }, [])
  return (
    <dialog
      className="dialog panel"
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
    >
      <div className="dialog-heading">
        <h2 id="dialog-title">{title}</h2>
        <button type="button" className="icon-button" aria-label="Close dialog" onClick={close}>
          <X />
        </button>
      </div>
      {children}
      <div className="gesture-cursor" data-modal-cursor aria-hidden="true" hidden>
        <span />
      </div>
    </dialog>
  )
}

export default function App() {
  const [preferences, setPreferences] = useState(readPreferences)
  const [page, setPage] = useState(readPage)
  const [overlay, setOverlay] = useState<Overlay | null>(null)
  const [text, setText] = useState('')
  const [history, setHistory] = useState(initialCanvas)
  const [full, setFull] = useState(false)
  const [navOpen, setNavOpen] = useState(false)
  const [toast, setToast] = useState('')
  const [wpm, setWpm] = useState<number | null>(null)
  const [captureBusy, setCaptureBusy] = useState(false)
  const [calibration, setCalibration] = useState<Sample[]>([])
  const [trials, setTrials] = useState<(Pose | 'missing')[]>([])
  const [captureError, setCaptureError] = useState('')
  const [paused, setPaused] = useState(false)
  const pausedRef = useRef(false)
  const cursor = useRef<HTMLDivElement>(null)
  const skeleton = useRef<HTMLCanvasElement>(null)
  const latestSkeleton = useRef<{ hands: Landmark[][]; aspect: number } | null>(null)
  const capture = useRef<Capture | null>(null)
  const toastTimer = useRef(0)
  const typing = useRef<{ time: number; chars: number }[]>([])
  const engine = useRef(new GestureEngine())
  const highlight = useRef<HTMLElement | null>(null)
  const nextTarget = useRef(0)
  const priorHand = useRef<HandResult | undefined>(undefined)
  const lastTrackingFrame = useRef(0)
  const state = useRef({ preferences, page, overlay })
  state.current = { preferences, page, overlay }

  const update = useCallback(
    (patch: Partial<Preferences>) => setPreferences((previous) => ({ ...previous, ...patch })),
    [],
  )
  const notify = useCallback((message: string) => {
    setToast(message)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 3300)
  }, [])
  const navigate = useCallback((destination: Page) => {
    location.hash = destination
    setPage(destination)
    setNavOpen(false)
    window.scrollTo({ top: 0 })
  }, [])

  const elementFor = (target: Target) => document.querySelector<HTMLElement>(`[data-air-id="${target.id}"]`)
  const rangeValue = (range: HTMLInputElement, x: number) => {
    const rect = range.getBoundingClientRect(),
      min = Number(range.min || '0'),
      max = Number(range.max || '100')
    const fraction = Math.max(0, Math.min(1, (x - rect.left) / rect.width))
    const step = range.step === 'any' ? 0 : Number(range.step || '1')
    const raw = min + (max - min) * fraction
    const value = String(
      Math.min(max, step ? Number((min + Math.round((raw - min) / step) * step).toFixed(6)) : raw),
    )
    if (range.value === value) return
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(range, value)
    range.dispatchEvent(new Event('input', { bubbles: true }))
    range.dispatchEvent(new Event('change', { bubbles: true }))
  }

  const dispatch = (action: GestureAction) => {
    if (action.type === 'request-clear') {
      if (
        !state.current.overlay &&
        state.current.page === 'dashboard' &&
        state.current.preferences.mode === 'drawing'
      ) {
        document.querySelector<HTMLButtonElement>('#clear-canvas:not(:disabled)')?.click()
      }
      return
    }
    if (action.type === 'mode') {
      if (!state.current.overlay) {
        const mode = modes[(modes.indexOf(state.current.preferences.mode) + 1) % modes.length]
        update({ mode })
        notify(`${mode[0].toUpperCase()}${mode.slice(1)} mode`)
      }
      return
    }
    if (action.type === 'swipe') {
      if (state.current.overlay) return
      if (action.direction === 'up' || action.direction === 'down')
        window.scrollBy({ top: action.direction === 'up' ? 390 : -390, behavior: 'smooth' })
      else {
        const index = navigation.findIndex((item) => item.id === state.current.page)
        const destination = navigation[index + (action.direction === 'left' ? 1 : -1)]
        if (destination) navigate(destination.id)
      }
      return
    }
    const target = elementFor(action.target)
    if (!target) return
    const { x, y } = viewport(action.point)
    if (action.type === 'click') {
      if (target.matches('textarea, input')) target.focus({ preventScroll: true })
      else if (!target.matches(':disabled') && target.getClientRects().length) target.click()
    } else if (action.target.kind === 'canvas') {
      target.dispatchEvent(new CustomEvent('airdrag', { detail: { type: action.type, x, y } }))
    } else if (action.target.kind === 'range' && action.type !== 'cancel')
      rangeValue(target as HTMLInputElement, x)
  }

  const clearGesture = () => {
    engine.current.reset().forEach(dispatch)
    if (cursor.current) cursor.current.hidden = true
    const modalCursor = document.querySelector<HTMLElement>('[data-modal-cursor]')
    if (modalCursor) modalCursor.hidden = true
    highlight.current?.classList.remove('air-hover')
    highlight.current = null
  }

  const hit = (point: Point): Target | null => {
    const { x, y } = viewport(point)
    const top = document.elementFromPoint(x, y)
    const dialog = state.current.overlay ? document.querySelector('dialog:modal') : null
    const selector = 'button:not(:disabled), a[href], textarea, input:not(:disabled), [data-gesture="canvas"]'
    let candidate = top?.closest<HTMLElement>(selector)
    const keyboard = top?.closest('.keys')
    if (keyboard && state.current.preferences.mode === 'typing' && !candidate) {
      let nearest = 9
      for (const key of keyboard.querySelectorAll<HTMLElement>('button')) {
        const rect = key.getBoundingClientRect()
        const distance = Math.hypot(
          Math.max(rect.left - x, 0, x - rect.right),
          Math.max(rect.top - y, 0, y - rect.bottom),
        )
        if (distance < nearest) {
          nearest = distance
          candidate = key
        }
      }
    }
    if (!candidate || (dialog && !dialog.contains(candidate))) return null
    const kind =
      candidate.dataset.gesture === 'key'
        ? 'key'
        : candidate.dataset.gesture === 'canvas'
          ? 'canvas'
          : candidate.matches('input[type="range"]')
            ? 'range'
            : 'button'
    if (kind === 'key' && state.current.preferences.mode !== 'typing') return null
    if (kind === 'canvas' && state.current.preferences.mode !== 'drawing') return null
    candidate.dataset.airId ??= `air-${++nextTarget.current}`
    return { id: candidate.dataset.airId, kind }
  }

  const processFrame = (frame: TrackingFrame) => {
    const opts = state.current.preferences
    const candidates = frame.hands.filter((hand) => hand.landmarks.length === 21 && (opts.hand === 'Any' || hand.hand === opts.hand))
    const previous = priorHand.current
    let selected: HandResult | undefined
    if (previous) {
      const wrist = previous.landmarks[0]
      const palm = previous.landmarks[9]
      let distance = 0.23
      for (const hand of candidates) {
        if (previous.hand !== 'Unknown' && hand.hand !== 'Unknown' && previous.hand !== hand.hand) continue
        const next = (
          Math.hypot(hand.landmarks[0].x - wrist.x, hand.landmarks[0].y - wrist.y) +
          Math.hypot(hand.landmarks[9].x - palm.x, hand.landmarks[9].y - palm.y)
        ) / 2
        if (next < distance) {
          selected = hand
          distance = next
        }
      }
      if (!selected) clearGesture()
    }
    selected ??= candidates.reduce<HandResult | undefined>(
      (best, hand) => (!best || (hand.score ?? -1) > (best.score ?? -1) ? hand : best),
      undefined,
    )
    priorHand.current = selected
    const hands = opts.skeleton ? frame.hands.map((hand) => hand.landmarks) : []
    latestSkeleton.current = { hands, aspect: frame.aspect }
    paintHand(skeleton.current, hands, frame.aspect)
    const now = performance.now()
    lastTrackingFrame.current = now
    const sample = capture.current
    if (sample) {
      if (selected && now >= sample.sampleAfter) {
        const hand = selected.landmarks
        const ratio = pinchRatio(hand, frame.aspect)
        sample.samples.push({ x: 1 - hand[8].x, y: hand[8].y, ratio, pose: handPose(hand, ratio < opts.pinch) })
      }
      return selected
    }
    const result = engine.current.update(
      selected?.landmarks ?? null,
      now,
      { ...opts, aspect: frame.aspect, allowClear: state.current.page === 'dashboard' && !state.current.overlay },
      hit,
    )
    if (pausedRef.current !== result.paused) {
      pausedRef.current = result.paused
      setPaused(result.paused)
    }
    const node = state.current.overlay
      ? document.querySelector<HTMLElement>('[data-modal-cursor]')
      : cursor.current
    const target = result.target ? elementFor(result.target) : null
    if (node) {
      const wasVisible = !node.hidden
      node.hidden = !result.point
      if (result.point) {
        const key = result.target?.kind === 'key' && result.progress === 1 ? target?.getBoundingClientRect() : null
        const point = key ? { x: key.left + key.width / 2, y: key.top + key.height / 2 } : viewport(result.point)
        if (!result.paused || !wasVisible) node.style.transform = `translate3d(${point.x}px, ${point.y}px, 0)`
        node.style.setProperty('--progress', `${Math.round(result.progress * 100)}%`)
        node.dataset.pose = result.paused ? 'paused' : result.pose
      }
    }
    if (highlight.current !== target) {
      highlight.current?.classList.remove('air-hover')
      target?.classList.add('air-hover')
      highlight.current = target
    }
    result.actions.forEach(dispatch)
    return selected
  }

  const resetTracking = () => {
    clearGesture()
    pausedRef.current = false
    setPaused(false)
    priorHand.current = undefined
    latestSkeleton.current = null
    paintHand(skeleton.current, [], 1)
  }
  const camera = useTracking(processFrame, resetTracking)
  useSkeleton(camera.status, skeleton, latestSkeleton)

  useEffect(() => {
    savePreferences(preferences)
  }, [preferences])
  useEffect(() => {
    const onHash = () => setPage(readPage())
    const onFullscreen = () => setFull(Boolean(document.fullscreenElement))
    const onVisibility = () => {
      if (document.hidden) resetTracking()
    }
    const interval = window.setInterval(() => {
      const now = performance.now()
      if (lastTrackingFrame.current && now - lastTrackingFrame.current > 300) {
        clearGesture()
        lastTrackingFrame.current = 0
      }
      const entries = typing.current.filter((entry) => now - entry.time <= 60000)
      typing.current = entries
      setWpm(
        entries.length && now - entries.at(-1)!.time < 12000
          ? ((entries.reduce((sum, entry) => sum + entry.chars, 0) / 5) * 60000) /
              Math.max(5000, now - entries[0].time)
          : null,
      )
    }, 500)
    window.addEventListener('hashchange', onHash)
    document.addEventListener('fullscreenchange', onFullscreen)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('hashchange', onHash)
      document.removeEventListener('fullscreenchange', onFullscreen)
      document.removeEventListener('visibilitychange', onVisibility)
      window.clearInterval(interval)
      window.clearTimeout(toastTimer.current)
      if (capture.current) window.clearTimeout(capture.current.timer)
    }
  }, [])

  useEffect(() => {
    clearGesture()
  }, [page, preferences.hand, overlay?.kind])

  const fullScreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      notify('Fullscreen is unavailable in this browser context.')
    }
  }

  const closeOverlay = () => {
    if (capture.current) window.clearTimeout(capture.current.timer)
    capture.current = null
    setCaptureBusy(false)
    setCaptureError('')
    setOverlay(null)
  }
  const show = (kind: 'help' | 'calibrate' | 'test', gesture?: string) => {
    setCaptureError('')
    if (kind === 'calibrate') setCalibration([])
    if (kind === 'test') setTrials([])
    if (kind === 'help') setOverlay({ kind, gesture })
    else setOverlay({ kind })
  }
  const confirm = (title: string, action: () => void) => setOverlay({ kind: 'confirm', title, action })
  const onCamera = (id: string) => {
    if (id === preferences.cameraId) return
    update({ cameraId: id })
    if (camera.status === 'live' || camera.status === 'starting') void camera.start(id)
  }
  const switchMode = (mode: Mode) => {
    if (mode === preferences.mode) return
    clearGesture()
    update({ mode })
  }

  const samplePose = (duration: number, finish: Capture['finish']) => {
    if (capture.current || camera.status !== 'live') return
    clearGesture()
    setCaptureBusy(true)
    setCaptureError('')
    const sample: Capture = { sampleAfter: performance.now() + duration - 650, finish, samples: [], timer: 0 }
    sample.timer = window.setTimeout(() => {
      capture.current = null
      setCaptureBusy(false)
      sample.finish(sample.samples)
    }, duration)
    capture.current = sample
  }

  const recordCalibration = () =>
    samplePose(2200, (samples) => {
      const correct = samples.filter(
        (sample) =>
          sample.pose === (calibration.length === 2 ? 'pinch' : 'point') ||
          (calibration.length === 2 && sample.ratio < 0.46),
      )
      if (correct.length < 4 || correct.length < samples.length * 0.65) {
        setCaptureError('Hold the requested position steadily and keep your hand in view, then try again.')
        return
      }
      const result = {
        x: median(correct.map((item) => item.x)),
        y: median(correct.map((item) => item.y)),
        ratio: median(correct.map((item) => item.ratio)),
        pose: correct[0].pose,
      }
      if (calibration.length === 0) setCalibration([result])
      else if (calibration.length === 1) {
        const first = calibration[0]
        if (result.x - first.x < 0.16 || result.y - first.y < 0.16)
          setCaptureError('Choose a lower-right point farther from the upper-left position.')
        else setCalibration([...calibration, result])
      } else {
        const [first, last] = calibration
        update({
          bounds: { left: first.x, right: last.x, top: first.y, bottom: last.y },
          pinch: Math.max(0.18, Math.min(0.42, result.ratio + 0.12)),
        })
        closeOverlay()
        notify('Tracking calibration saved.')
      }
    })

  const runTrial = () =>
    samplePose(2100, (samples) => {
      const counts = new Map<Pose, number>()
      for (const { pose } of samples) counts.set(pose, (counts.get(pose) ?? 0) + 1)
      const majority = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0]
      setTrials((prior) => [...prior, samples.length >= 4 && majority ? majority : 'missing'])
    })
  const testCorrect = trials.filter((pose, index) => pose === gestureTrials[index]).length

  return (
    <div className="app-shell">
      <aside className={`sidebar ${navOpen ? 'sidebar-open' : ''}`} aria-label="Main navigation">
        <button
          type="button"
          className="icon-button close-navigation"
          aria-label="Close navigation"
          onClick={() => setNavOpen(false)}
        >
          <X />
        </button>
        <div className="sidebar-nav">
          <nav>
            {navigation.map(({ id, label, icon: Icon }) => (
              <a
                key={id}
                href={`#${id}`}
                className={page === id ? 'nav-active' : ''}
                aria-current={page === id ? 'page' : undefined}
                onClick={() => navigate(id)}
              >
                <Icon />
                <span>{label}</span>
              </a>
            ))}
          </nav>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <NeonRibbons header />
          <button
            type="button"
            className="icon-button mobile-menu"
            aria-label="Toggle navigation"
            aria-expanded={navOpen}
            onClick={() => setNavOpen(!navOpen)}
          >
            <Menu />
          </button>
          <a
            className="brand"
            href="#dashboard"
            onClick={() => navigate('dashboard')}
            aria-label="AIRSCRIBE Dashboard"
          >
            <OrbitHand />
            <strong>
              AIR<span>SCRIBE</span>
            </strong>
          </a>
          <div className="header-title">
            <p>Gesture-Based Virtual Typing &amp; Smart Drawing</p>
            <span>Type, Write, Draw and Control in the Air using Hand Gestures</span>
          </div>
          <div className="header-right">
            <span className="developer-credit">
              Designed by <strong>HARISH SAI KRISHNAN</strong>
            </span>
            <span className="header-divider" />
            <button
              className="icon-button"
              type="button"
              title={preferences.sounds ? 'Mute keyboard sounds' : 'Enable keyboard sounds'}
              aria-label="Keyboard sounds"
              aria-pressed={preferences.sounds}
              onClick={() => update({ sounds: !preferences.sounds })}
            >
              {preferences.sounds ? <Volume2 /> : <VolumeX />}
            </button>
            <button
              className="icon-button"
              type="button"
              title={full ? 'Exit fullscreen' : 'Enter fullscreen'}
              aria-label={full ? 'Exit fullscreen' : 'Enter fullscreen'}
              onClick={() => void fullScreen()}
            >
              {full ? <Minimize /> : <Maximize />}
            </button>
          </div>
        </header>
        <CapabilityBar
          calibrate={() => show('calibrate')}
          settings={() => navigate('settings')}
          guide={() => show('help')}
          chooseMode={() => {
            navigate('dashboard')
            requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.mode-active')?.focus())
          }}
          test={() => show('test')}
        />
        <main className="main-content">
          <div className="dashboard" hidden={page !== 'dashboard'}>
            <h1 className="sr-only">Gesture Dashboard</h1>
            <div className="dashboard-grid">
              <CameraPanel
                videoRef={camera.videoRef}
                skeletonRef={skeleton}
                state={camera.status}
                error={camera.error}
                cameraId={preferences.cameraId}
                devices={camera.devices}
                stats={camera.stats}
                start={() => void camera.start(preferences.cameraId)}
                stop={camera.stop}
                onCamera={onCamera}
                onCalibration={() => show('calibrate')}
              />
              <KeyboardPanel
                preferences={preferences}
                setPreferences={update}
                text={text}
                setText={setText}
                onTyped={(chars) => typing.current.push({ chars, time: performance.now() })}
                notify={notify}
                confirm={confirm}
              />
              <DrawingPanel
                preferences={preferences}
                setPreferences={update}
                history={history}
                setHistory={setHistory}
                notify={notify}
                confirm={confirm}
              />
              <div className="status-column">
                <section className="panel modes-panel" aria-labelledby="modes-title">
                  <div className="panel-heading">
                    <div className="panel-title">
                      <span className="panel-icon cyan">
                        <Grid2X2 />
                      </span>
                      <h2 id="modes-title">Modes</h2>
                    </div>
                  </div>
                  <div className="mode-switch" aria-label="Interaction mode">
                    {appModes.map(({ id, label, icon: Icon }) => (
                      <button
                        type="button"
                        key={id}
                        className={preferences.mode === id ? 'mode-active' : ''}
                        aria-pressed={preferences.mode === id}
                        onClick={() => switchMode(id)}
                      >
                        <Icon />
                        {label}
                      </button>
                    ))}
                  </div>
                </section>
                <GestureLibrary onHelp={(gesture) => show('help', gesture)} />
                <SystemPanel stats={camera.stats} wpm={wpm} onTest={() => show('test')} />
                <BrushSettings preferences={preferences} setPreferences={update} />
              </div>
            </div>
          </div>
          {page === 'home' && <Home open={() => navigate('dashboard')} help={() => show('help')} />}
          {page === 'settings' && (
            <Settings
              preferences={preferences}
              update={update}
              calibrate={() => show('calibrate')}
              confirm={confirm}
            />
          )}
          {page === 'presets' && <Presets preferences={preferences} update={update} notify={notify} />}
          {page === 'about' && <About />}
        </main>
        <WorkspaceFooter camera={camera.status} hasHand={Boolean(camera.stats.hand)} paused={paused} />
      </div>
      {overlay?.kind === 'confirm' && (
        <Dialog key="confirm" title={overlay.title} close={closeOverlay}>
          <p>Confirm to continue.</p>
          <div className="dialog-actions">
            <button type="button" className="subtle-button" autoFocus onClick={closeOverlay}>
              Cancel
            </button>
            <button
              type="button"
              className="danger-button"
              onClick={() => {
                overlay.action()
                closeOverlay()
                notify('Done.')
              }}
            >
              Confirm
            </button>
          </div>
        </Dialog>
      )}
      {overlay?.kind === 'help' && (
        <Dialog key="help" title="Gesture Guide" close={closeOverlay}>
          <div className="guide-dialog">
            {gestureGuide.map(({ title, subtitle, icon: Icon, color }) => (
              <div
                className={`gesture-row ${overlay.gesture === title ? 'gesture-guide-selected' : ''}`}
                key={title}
              >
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
          <p>
            Hold your index still over a target until the cursor ring fills. Touch your thumb to your index, then
            release. After an open-palm pause, point again to resume. In Control mode, swipe left or right to
            change pages, or up or down to scroll.
          </p>
          <div className="dialog-actions">
            <button type="button" className="primary-button" onClick={closeOverlay}>
              Got It
            </button>
          </div>
        </Dialog>
      )}
      {overlay?.kind === 'calibrate' && (
        <Dialog key="calibrate" title="Calibrate Tracking" close={closeOverlay}>
          <p>
            Set a comfortable reach and pinch threshold. After starting each capture, move into position and hold
            it for about two seconds.
          </p>
          <div className="capture-card">
            <Crosshair />
            <div>
              <strong>
                {
                  [
                    '1. Point to your upper-left reach',
                    '2. Point to your lower-right reach',
                    '3. Hold your thumb and index together',
                  ][calibration.length]
                }
              </strong>
              <span aria-live="polite">
                {captureBusy ? 'Capturing… hold your position' : 'Keep your hand visible to the camera.'}
              </span>
            </div>
          </div>
          {captureError && (
            <p className="camera-error" role="alert">
              {captureError}
            </p>
          )}
          {camera.status !== 'live' && <p>Start the camera on the dashboard to calibrate.</p>}
          <div className="dialog-actions">
            <button
              type="button"
              className="subtle-button"
              disabled={captureBusy}
              onClick={() => {
                update({ bounds: defaultBounds, pinch: defaults.pinch })
                closeOverlay()
                notify('Calibration reset.')
              }}
            >
              Reset Calibration
            </button>
            <button
              type="button"
              className="primary-button"
              disabled={captureBusy || camera.status !== 'live'}
              onClick={recordCalibration}
            >
              Capture
            </button>
          </div>
        </Dialog>
      )}
      {overlay?.kind === 'test' && (
        <Dialog key="test" title="Gesture Accuracy Test" close={closeOverlay}>
          <p>
            Compare AIRSCRIBE’s detected pose with the requested pose over {gestureTrials.length} labelled trials.
            Each trial checks the pose held during the final part of its capture window.
          </p>
          {trials.length < gestureTrials.length ? (
            <div className="capture-card">
              <Crosshair />
              <div>
                <strong>
                  Trial {trials.length + 1} of {gestureTrials.length} · {poseNames[gestureTrials[trials.length]]}
                </strong>
                <span aria-live="polite">
                  {captureBusy
                    ? 'Capturing… hold the requested pose'
                    : trials.length
                      ? `Previous detection: ${trials.at(-1) === 'missing' ? 'No hand detected' : poseNames[trials.at(-1) as Pose]}`
                      : 'Start a trial, then make the pose.'}
                </span>
              </div>
            </div>
          ) : (
            <div className="test-results">
              <strong>
                {testCorrect} / {trials.length} correct · {Math.round((100 * testCorrect) / trials.length)}%
              </strong>
              <span>
                {trials.filter((result) => result === 'missing').length} trials without enough visible hand frames
              </span>
              {testedPoses.map((pose) => (
                <div key={pose}>
                  <span>{poseNames[pose]}</span>
                  <span>
                    {trials.filter((actual, index) => actual === pose && gestureTrials[index] === pose).length} /{' '}
                    {gestureTrials.filter((expected) => expected === pose).length}
                  </span>
                </div>
              ))}
            </div>
          )}
          {camera.status !== 'live' && <p>Start the camera on the dashboard to run the test.</p>}
          <div className="dialog-actions">
            <button type="button" className="subtle-button" onClick={closeOverlay}>
              Close
            </button>
            {trials.length < gestureTrials.length ? (
              <button
                type="button"
                className="primary-button"
                disabled={captureBusy || camera.status !== 'live'}
                onClick={runTrial}
              >
                Start Trial
              </button>
            ) : (
              <button type="button" className="primary-button" onClick={() => setTrials([])}>
                Run Again
              </button>
            )}
          </div>
        </Dialog>
      )}
      <div className="gesture-cursor" ref={cursor} aria-hidden="true" hidden>
        <span />
      </div>
      {toast && (
        <div className="toast" role="status">
          <Check />
          {toast}
        </div>
      )}
    </div>
  )
}
