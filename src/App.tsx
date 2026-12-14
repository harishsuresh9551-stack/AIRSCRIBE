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
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { ARWorkspace } from './components/ARWorkspace'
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
import { HandCalibration, type CalibrationProgress } from './core/calibration'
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
  type Preferences,
} from './core/preferences'
import { useTracking } from './core/useTracking'
import type { HandResult, TrackingFrame } from './core/vision'

const navigation = [
  { id: 'ar', label: 'AR View', icon: Sparkles },
  { id: 'dashboard', label: 'Dashboard', icon: ChartNoAxesColumnIncreasing },
  { id: 'home', label: 'Home', icon: HomeIcon },
  { id: 'settings', label: 'Settings', icon: SlidersHorizontal },
  { id: 'presets', label: 'Presets', icon: Layers },
  { id: 'about', label: 'About', icon: Info },
] as const
type Page = (typeof navigation)[number]['id']
type Overlay =
  | { kind: 'help'; gesture?: string }
  | { kind: 'calibrate' | 'test' }
  | { kind: 'confirm'; title: string; action: () => void }
type Capture = { sampleAfter: number; samples: Pose[]; finish: (samples: Pose[]) => void; timer: number }
const calibrationPrompts = {
  'upper-left': '1. Point to your upper-left reach',
  'lower-right': '2. Point to your lower-right reach',
  pinch: '3. Hold your thumb and index together',
}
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

const readPage = (): Page => navigation.find(({ id }) => location.hash === `#${id}`)?.id ?? 'ar'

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
  const [autoRunTest, setAutoRunTest] = useState(false)
  const [calibrationTab, setCalibrationTab] = useState<'auto' | 'manual'>('auto')
  const [calibration, setCalibration] = useState<CalibrationProgress | null>(null)
  const [liveSample, setLiveSample] = useState<{ x: number; y: number; ratio: number; pose: Pose; hand: string } | null>(null)
  const [trials, setTrials] = useState<(Pose | 'missing')[]>([])
  const [paused, setPaused] = useState(false)
  const pausedRef = useRef(false)
  const cursor = useRef<HTMLDivElement>(null)
  const skeleton = useRef<HTMLCanvasElement>(null)
  const arSkeleton = useRef<HTMLCanvasElement>(null)
  const latestSkeleton = useRef<{ hands: Landmark[][]; aspect: number } | null>(null)
  const capture = useRef<Capture | null>(null)
  const autoCalibration = useRef<HandCalibration | null>(null)
  const lastCalibrationProgress = useRef<CalibrationProgress | null>(null)
  const lastLiveSampleAt = useRef(0)
  const autoTestTimer = useRef(0)
  const savedAccuracyKey = useRef('')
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
        (state.current.page === 'dashboard' || state.current.page === 'ar') &&
        state.current.preferences.mode === 'drawing'
      ) {
        if (state.current.page === 'dashboard') {
          document.querySelector<HTMLButtonElement>('#clear-canvas:not(:disabled)')?.click()
        } else {
          setHistory((current) => {
            if (!current.entries[current.index].length) return current
            confirm('Clear the canvas?', () =>
              setHistory((previous) => {
                const entries = [...previous.entries.slice(Math.max(0, previous.index - 59), previous.index + 1), []]
                return { entries, index: entries.length - 1 }
              }),
            )
            return current
          })
        }
      }
      return
    }
    if (action.type === 'mode') {
      if (!state.current.overlay) {
        const setting = state.current.preferences.twoFingerAction
        if (setting === 'off') return
        const current = state.current.preferences.mode
        const mode =
          setting === 'cycle-all'
            ? modes[(modes.indexOf(current) + 1) % modes.length]
            : current === 'drawing'
              ? 'typing'
              : 'drawing'
        update({ mode })
        notify(`${mode[0].toUpperCase()}${mode.slice(1)} mode`)
      }
      return
    }
    if (action.type === 'swipe') {
      if (state.current.overlay) return
      const swipeMode = state.current.preferences.swipeAction
      if (swipeMode === 'off') return
      if (swipeMode === 'undo-redo' && state.current.preferences.mode === 'drawing') {
        if (action.direction === 'left') {
          setHistory((previous) => {
            if (previous.index === 0) return previous
            notify('Undo')
            return { ...previous, index: previous.index - 1 }
          })
        } else if (action.direction === 'right') {
          setHistory((previous) => {
            if (previous.index >= previous.entries.length - 1) return previous
            notify('Redo')
            return { ...previous, index: previous.index + 1 }
          })
        }
        return
      }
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
      if (target.dataset.placing === 'true') {
        target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y }))
      } else if (target.matches('textarea, input')) target.focus({ preventScroll: true })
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
      let nearest = 11
      for (const key of keyboard.querySelectorAll<HTMLElement>('button:not(:disabled)')) {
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
    const controlZone = top?.closest(
      '.ar-toolbar, .ar-palette, .ar-mode-pills, .ar-size-presets, .brushes, .swatches, .drawing-actions, .mode-switch, .capabilities',
    )
    if (controlZone && !candidate) {
      let nearest = 10
      for (const control of controlZone.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)')) {
        const rect = control.getBoundingClientRect()
        const distance = Math.hypot(
          Math.max(rect.left - x, 0, x - rect.right),
          Math.max(rect.top - y, 0, y - rect.bottom),
        )
        if (distance < nearest) {
          nearest = distance
          candidate = control
        }
      }
    }
    if (!candidate || (dialog && !dialog.contains(candidate))) return null
    const kind =
      candidate.dataset.gesture === 'key'
        ? 'key'
        : candidate.dataset.gesture === 'canvas'
          ? candidate.dataset.placing === 'true'
            ? 'button'
            : 'canvas'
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
    if (hands.length || latestSkeleton.current?.hands.length) {
      paintHand(skeleton.current, hands, frame.aspect, { mirror: opts.mirror, fit: 'contain' })
      paintHand(arSkeleton.current, hands, frame.aspect, { mirror: opts.mirror, fit: opts.arFit })
    }
    latestSkeleton.current = { hands, aspect: frame.aspect }
    const now = performance.now()
    lastTrackingFrame.current = now
    const hand = selected?.landmarks
    const ratio = hand ? pinchRatio(hand, frame.aspect) : 0
    const mappedX = hand ? (opts.mirror ? 1 - hand[8].x : hand[8].x) : 0
    const mappedY = hand ? hand[8].y : 0

    if (state.current.overlay?.kind === 'calibrate' && now - lastLiveSampleAt.current >= 55) {
      lastLiveSampleAt.current = now
      setLiveSample(
        hand && selected
          ? { x: mappedX, y: mappedY, ratio, pose: handPose(hand, ratio < opts.pinch), hand: selected.hand }
          : null,
      )
    }

    if (autoCalibration.current) {
      const result = autoCalibration.current.update(
        hand && selected ? { x: mappedX, y: mappedY, ratio, pose: handPose(hand, false), hand: selected.hand } : null,
        now,
      )
      if (result.settings) {
        update(result.settings)
        closeOverlay()
        notify('Tracking calibration saved.')
      } else if (lastCalibrationProgress.current?.step !== result.step || lastCalibrationProgress.current.progress !== result.progress) {
        lastCalibrationProgress.current = result
        setCalibration(result)
      }
      return selected
    }
    const sample = capture.current
    if (sample) {
      if (selected && now >= sample.sampleAfter) {
        sample.samples.push(handPose(selected.landmarks, ratio < opts.pinch))
      }
      return selected
    }
    const result = engine.current.update(
      selected?.landmarks ?? null,
      now,
      {
        ...opts,
        aspect: frame.aspect,
        allowClear: (state.current.page === 'dashboard' || state.current.page === 'ar') && !state.current.overlay,
        twoFingerEnabled: opts.twoFingerAction !== 'off',
        swipeEnabled: opts.swipeAction !== 'off',
        arFrame:
          state.current.page === 'ar'
            ? {
                viewportWidth: window.innerWidth,
                viewportHeight: window.innerHeight,
                fit: opts.arFit,
                direct: opts.arDirectMapping,
              }
            : undefined,
      },
      hit,
    )
    if (pausedRef.current !== result.paused) {
      pausedRef.current = result.paused
      setPaused(result.paused)
    }
    const modalCursor = document.querySelector<HTMLElement>('[data-modal-cursor]')
    const node = state.current.overlay ? modalCursor : cursor.current
    if (state.current.overlay && cursor.current) cursor.current.hidden = true
    if (!state.current.overlay && modalCursor) modalCursor.hidden = true
    const target = result.target ? elementFor(result.target) : null
    if (node) {
      const wasVisible = !node.hidden
      node.hidden = !result.point
      if (result.point) {
        const snapRect =
          result.progress === 1 &&
          target &&
          (result.target?.kind === 'key' ||
            target.matches('.tool-button, .ar-tool-btn, .ar-swatch, .swatches button, .ar-action-btn'))
            ? target.getBoundingClientRect()
            : null
        const point = snapRect ? { x: snapRect.left + snapRect.width / 2, y: snapRect.top + snapRect.height / 2 } : viewport(result.point)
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
    stopCalibration()
    pausedRef.current = false
    setPaused(false)
    priorHand.current = undefined
    latestSkeleton.current = null
    setLiveSample(null)
    paintHand(skeleton.current, [], 1, { mirror: state.current.preferences.mirror, fit: 'contain' })
    paintHand(arSkeleton.current, [], 1, { mirror: state.current.preferences.mirror, fit: state.current.preferences.arFit })
  }
  const camera = useTracking(processFrame, resetTracking)
  useSkeleton(camera.status, skeleton, latestSkeleton, { mirror: preferences.mirror, fit: 'contain' })
  useSkeleton(camera.status, arSkeleton, latestSkeleton, { mirror: preferences.mirror, fit: preferences.arFit })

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
      window.clearTimeout(autoTestTimer.current)
      if (capture.current) window.clearTimeout(capture.current.timer)
    }
  }, [])

  useEffect(() => {
    clearGesture()
  }, [page, preferences.hand, preferences.mirror, overlay?.kind])

  useEffect(() => {
    if (trials.length !== gestureTrials.length) return
    setAutoRunTest(false)
    const correct = trials.filter((pose, index) => pose === gestureTrials[index]).length
    const key = trials.join(',')
    if (savedAccuracyKey.current === key) return
    savedAccuracyKey.current = key
    update({
      lastAccuracy: {
        correct,
        total: trials.length,
        rate: Math.round((100 * correct) / trials.length),
        testedAt: Date.now(),
      },
    })
  }, [trials, update])

  useEffect(() => {
    if (!autoRunTest || overlay?.kind !== 'test' || camera.status !== 'live') return
    if (captureBusy || trials.length >= gestureTrials.length) return
    autoTestTimer.current = window.setTimeout(() => runTrial(), trials.length === 0 ? 350 : 900)
    return () => window.clearTimeout(autoTestTimer.current)
  }, [autoRunTest, overlay?.kind, camera.status, captureBusy, trials.length])

  const fullScreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      notify('Fullscreen is unavailable in this browser context.')
    }
  }

  const closeOverlay = () => {
    window.clearTimeout(autoTestTimer.current)
    setAutoRunTest(false)
    if (capture.current) window.clearTimeout(capture.current.timer)
    capture.current = null
    setCaptureBusy(false)
    stopCalibration()
    setLiveSample(null)
    setOverlay(null)
  }
  const show = (kind: 'help' | 'calibrate' | 'test', gesture?: string) => {
    if (kind === 'test') {
      savedAccuracyKey.current = ''
      setAutoRunTest(false)
      setTrials([])
    }
    if (kind === 'calibrate') setCalibrationTab('auto')
    if (kind === 'help') setOverlay({ kind, gesture })
    else setOverlay({ kind })
  }
  const confirm = (title: string, action: () => void) => setOverlay({ kind: 'confirm', title, action })
  const onCamera = (id: string) => {
    if (id === preferences.cameraId) return
    update({ cameraId: id })
    if (camera.status === 'live' || camera.status === 'starting') void camera.start(id)
  }
  const switchMode = (mode: Preferences['mode']) => {
    if (mode === preferences.mode) return
    clearGesture()
    update({ mode })
  }

  const samplePose = (duration: number, finish: Capture['finish']) => {
    if (capture.current || camera.status !== 'live') return
    clearGesture()
    setCaptureBusy(true)
    const sample: Capture = { sampleAfter: performance.now() + duration - 650, finish, samples: [], timer: 0 }
    sample.timer = window.setTimeout(() => {
      capture.current = null
      setCaptureBusy(false)
      sample.finish(sample.samples)
    }, duration)
    capture.current = sample
  }

  const stopCalibration = () => {
    autoCalibration.current = null
    lastCalibrationProgress.current = null
    setCalibration(null)
  }

  const startCalibration = () => {
    if (camera.status !== 'live' || autoCalibration.current) return
    clearGesture()
    const session = new HandCalibration()
    autoCalibration.current = session
    const initial = session.update(null, performance.now())
    lastCalibrationProgress.current = initial
    setCalibration(initial)
  }

  const runTrial = () =>
    samplePose(2100, (samples) => {
      const counts = new Map<Pose, number>()
      for (const pose of samples) counts.set(pose, (counts.get(pose) ?? 0) + 1)
      const majority = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0]
      setTrials((prior) => [...prior, samples.length >= 4 && majority ? majority : 'missing'])
    })
  const testCorrect = trials.filter((pose, index) => pose === gestureTrials[index]).length

  return (
    <div className={`app-shell ${preferences.theme === 'light' ? 'hud-light' : ''} ${preferences.accessibility ? 'a11y-mode' : ''}`}>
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
              className="subtle-button ar-header-launch"
              type="button"
              title="Open Transparent AR Webcam Workspace"
              onClick={() => navigate(page === 'ar' ? 'dashboard' : 'ar')}
            >
              <Sparkles />
              <span>{page === 'ar' ? 'Dashboard' : 'AR Workspace'}</span>
            </button>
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
                mirror={preferences.mirror}
                strokes={history.entries[history.index]}
                start={() => void camera.start(preferences.cameraId)}
                stop={camera.stop}
                onCamera={onCamera}
                onCalibration={() => show('calibrate')}
                onOpenAr={() => navigate('ar')}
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
                onOpenAr={() => navigate('ar')}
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
                <SystemPanel
                  stats={camera.stats}
                  wpm={wpm}
                  accuracy={preferences.lastAccuracy}
                  onTest={() => show('test')}
                />
                <BrushSettings preferences={preferences} setPreferences={update} />
              </div>
            </div>
          </div>
          {page === 'ar' && (
            <ARWorkspace
              videoRef={camera.overlayVideoRef}
              skeletonRef={arSkeleton}
              cameraState={camera.status}
              cameraError={camera.error}
              stats={camera.stats}
              wpm={wpm}
              devices={camera.devices}
              cameraId={preferences.cameraId}
              onCamera={onCamera}
              startCamera={() => void camera.start(preferences.cameraId)}
              stopCamera={camera.stop}
              watchPreferredVideo={camera.watchPreferredVideo}
              preferences={preferences}
              setPreferences={update}
              history={history}
              setHistory={setHistory}
              text={text}
              setText={setText}
              onTyped={(chars) => typing.current.push({ chars, time: performance.now() })}
              paused={paused}
              isFullscreen={full}
              onToggleFullscreen={() => void fullScreen()}
              onCalibrate={() => show('calibrate')}
              onOpenTutorial={() => show('help')}
              onOpenAccuracyTest={() => show('test')}
              onOpenDashboard={() => navigate('dashboard')}
              onResetDefaults={() => confirm('Reset all preferences?', () => update(defaults))}
              notify={notify}
              confirm={confirm}
            />
          )}
          {page === 'home' && (
            <Home open={() => navigate('dashboard')} openAr={() => navigate('ar')} help={() => show('help')} />
          )}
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
        <Dialog key="help" title="Gesture Guide &amp; Tutorial" close={closeOverlay}>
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
            <strong>Quick start:</strong> Point with your index finger until the glowing cursor ring fills, then pinch
            thumb and index together to select or hold-and-drag to draw. Hold an open palm and release to pause or
            resume. Hold two fingers to switch between Drawing and Typing modes, or swipe left/right in Drawing mode to
            undo/redo.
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
          <div className="calibration-tabs" role="tablist" aria-label="Calibration mode">
            <button
              type="button"
              role="tab"
              aria-selected={calibrationTab === 'auto'}
              className={calibrationTab === 'auto' ? 'tab-active' : ''}
              onClick={() => setCalibrationTab('auto')}
            >
              Auto Calibration
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={calibrationTab === 'manual'}
              className={calibrationTab === 'manual' ? 'tab-active' : ''}
              disabled={Boolean(calibration)}
              onClick={() => setCalibrationTab('manual')}
            >
              Manual Calibration
            </button>
          </div>

          {calibrationTab === 'auto' ? (
            <>
              <p>Use the same hand for all three poses. Hold each pose steady until AIRSCRIBE advances.</p>
              <div className="capture-card">
                <Crosshair />
                <div className="calibration-progress">
                  <strong aria-live="polite">
                    {calibration ? calibrationPrompts[calibration.step] : 'Automatic reach and pinch calibration'}
                  </strong>
                  {calibration ? (
                    <progress aria-label="Current pose progress" value={calibration.progress} max={100} />
                  ) : (
                    <span>Position yourself comfortably in view of the camera.</span>
                  )}
                </div>
              </div>
              {liveSample && (
                <div className="live-calibration-meta">
                  <span>Hand: <strong>{liveSample.hand}</strong></span>
                  <span>Pose: <strong>{poseNames[liveSample.pose]}</strong></span>
                  <span>Pinch ratio: <strong>{liveSample.ratio.toFixed(2)}</strong></span>
                </div>
              )}
              {camera.status !== 'live' && <p>Start the camera on the dashboard to calibrate.</p>}
              <div className="dialog-actions">
                <button
                  type="button"
                  className="subtle-button"
                  disabled={Boolean(calibration)}
                  onClick={() => {
                    update({ bounds: defaultBounds, pinch: defaults.pinch, pinchRelease: defaults.pinchRelease })
                    closeOverlay()
                    notify('Calibration reset.')
                  }}
                >
                  Reset Calibration
                </button>
                <button
                  type="button"
                  className="primary-button"
                  disabled={camera.status !== 'live'}
                  onClick={calibration ? stopCalibration : startCalibration}
                >
                  {calibration ? 'Cancel Calibration' : 'Start Auto Calibration'}
                </button>
              </div>
            </>
          ) : (
            <div className="manual-calibration">
              <div className="calibration-preview-row">
                <div className="reach-preview" aria-label="Active reach area preview">
                  <div
                    className="reach-box"
                    style={{
                      left: `${preferences.bounds.left * 100}%`,
                      top: `${preferences.bounds.top * 100}%`,
                      width: `${(preferences.bounds.right - preferences.bounds.left) * 100}%`,
                      height: `${(preferences.bounds.bottom - preferences.bounds.top) * 100}%`,
                    }}
                  />
                  {liveSample && (
                    <span
                      className="reach-dot"
                      style={{ left: `${liveSample.x * 100}%`, top: `${liveSample.y * 100}%` }}
                    />
                  )}
                </div>
                <div className="manual-live-stats">
                  <div>
                    <span>Live Pinch Ratio</span>
                    <strong>{liveSample ? liveSample.ratio.toFixed(2) : '—'}</strong>
                  </div>
                  <div>
                    <span>Hand / Pose</span>
                    <strong>{liveSample ? `${liveSample.hand} · ${poseNames[liveSample.pose]}` : 'No hand'}</strong>
                  </div>
                  <div className="manual-capture-btns">
                    <button
                      type="button"
                      className="subtle-button"
                      disabled={!liveSample}
                      onClick={() => {
                        if (!liveSample) return
                        const press = Math.min(0.45, Math.max(0.12, Number((liveSample.ratio + 0.06).toFixed(2))))
                        const release = Math.max(
                          press + 0.08,
                          preferences.pinchRelease ?? defaults.pinch + 0.13,
                        )
                        update({ pinch: press, pinchRelease: Number(Math.min(0.68, release).toFixed(2)) })
                        notify(`Pinch trigger set to ${press.toFixed(2)}.`)
                      }}
                    >
                      Set Pinch
                    </button>
                    <button
                      type="button"
                      className="subtle-button"
                      disabled={!liveSample}
                      onClick={() => {
                        if (!liveSample) return
                        const release = Math.min(
                          0.68,
                          Math.max(preferences.pinch + 0.06, Number((liveSample.ratio * 0.72).toFixed(2))),
                        )
                        update({ pinchRelease: release })
                        notify(`Pinch release set to ${release.toFixed(2)}.`)
                      }}
                    >
                      Set Open
                    </button>
                  </div>
                </div>
              </div>

              <div className="manual-sliders">
                <label className="manual-slider">
                  <span>Pinch trigger ({preferences.pinch.toFixed(2)})</span>
                  <input
                    type="range"
                    min="0.14"
                    max="0.45"
                    step="0.01"
                    value={preferences.pinch}
                    onChange={(event) => {
                      const next = Number(event.target.value)
                      const currentRelease = preferences.pinchRelease ?? next + 0.13
                      update({
                        pinch: next,
                        pinchRelease: Number(Math.max(next + 0.05, currentRelease).toFixed(2)),
                      })
                    }}
                  />
                </label>
                <label className="manual-slider">
                  <span>Pinch release ({(preferences.pinchRelease ?? preferences.pinch + 0.13).toFixed(2)})</span>
                  <input
                    type="range"
                    min="0.20"
                    max="0.68"
                    step="0.01"
                    value={preferences.pinchRelease ?? Number((preferences.pinch + 0.13).toFixed(2))}
                    onChange={(event) => {
                      const next = Math.max(preferences.pinch + 0.04, Number(event.target.value))
                      update({ pinchRelease: Number(next.toFixed(2)) })
                    }}
                  />
                </label>
                <label className="manual-slider">
                  <span>Left reach ({Math.round(preferences.bounds.left * 100)}%)</span>
                  <input
                    type="range"
                    min="0"
                    max="0.45"
                    step="0.01"
                    value={preferences.bounds.left}
                    onChange={(event) =>
                      update({
                        bounds: {
                          ...preferences.bounds,
                          left: Math.min(preferences.bounds.right - 0.16, Number(event.target.value)),
                        },
                      })
                    }
                  />
                </label>
                <label className="manual-slider">
                  <span>Right reach ({Math.round(preferences.bounds.right * 100)}%)</span>
                  <input
                    type="range"
                    min="0.55"
                    max="1"
                    step="0.01"
                    value={preferences.bounds.right}
                    onChange={(event) =>
                      update({
                        bounds: {
                          ...preferences.bounds,
                          right: Math.max(preferences.bounds.left + 0.16, Number(event.target.value)),
                        },
                      })
                    }
                  />
                </label>
                <label className="manual-slider">
                  <span>Top reach ({Math.round(preferences.bounds.top * 100)}%)</span>
                  <input
                    type="range"
                    min="0"
                    max="0.45"
                    step="0.01"
                    value={preferences.bounds.top}
                    onChange={(event) =>
                      update({
                        bounds: {
                          ...preferences.bounds,
                          top: Math.min(preferences.bounds.bottom - 0.16, Number(event.target.value)),
                        },
                      })
                    }
                  />
                </label>
                <label className="manual-slider">
                  <span>Bottom reach ({Math.round(preferences.bounds.bottom * 100)}%)</span>
                  <input
                    type="range"
                    min="0.55"
                    max="1"
                    step="0.01"
                    value={preferences.bounds.bottom}
                    onChange={(event) =>
                      update({
                        bounds: {
                          ...preferences.bounds,
                          bottom: Math.max(preferences.bounds.top + 0.16, Number(event.target.value)),
                        },
                      })
                    }
                  />
                </label>
              </div>

              <div className="manual-options-row">
                <div className="segmented" aria-label="Dominant hand">
                  {(['Any', 'Left', 'Right'] as const).map((hand) => (
                    <button
                      type="button"
                      key={hand}
                      className={preferences.hand === hand ? 'selected' : ''}
                      aria-pressed={preferences.hand === hand}
                      onClick={() => update({ hand })}
                    >
                      {hand} Hand
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className={`subtle-button ${preferences.mirror ? 'selected' : ''}`}
                  aria-pressed={preferences.mirror}
                  onClick={() => update({ mirror: !preferences.mirror })}
                >
                  Mirror: {preferences.mirror ? 'On' : 'Off'}
                </button>
              </div>

              <div className="dialog-actions">
                <button
                  type="button"
                  className="subtle-button"
                  onClick={() => {
                    update({ bounds: defaultBounds, pinch: defaults.pinch, pinchRelease: defaults.pinchRelease })
                    notify('Calibration reset.')
                  }}
                >
                  Reset Calibration
                </button>
                <button type="button" className="primary-button" onClick={closeOverlay}>
                  Done
                </button>
              </div>
            </div>
          )}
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
                    : autoRunTest
                      ? `Preparing next trial: ${poseNames[gestureTrials[trials.length]]}…`
                      : trials.length
                        ? `Previous detection: ${trials.at(-1) === 'missing' ? 'No hand detected' : poseNames[trials.at(-1) as Pose]}`
                        : 'Start a trial or Auto-Run all 15 poses hands-free.'}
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
              <>
                <button
                  type="button"
                  className="subtle-button"
                  disabled={camera.status !== 'live'}
                  onClick={() => setAutoRunTest(!autoRunTest)}
                >
                  {autoRunTest ? 'Pause Auto-Run' : 'Auto-Run All'}
                </button>
                <button
                  type="button"
                  className="primary-button"
                  disabled={captureBusy || autoRunTest || camera.status !== 'live'}
                  onClick={runTrial}
                >
                  Start Trial
                </button>
              </>
            ) : (
              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  savedAccuracyKey.current = ''
                  setAutoRunTest(false)
                  setTrials([])
                }}
              >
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
