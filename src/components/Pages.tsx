import {
  ArrowRight,
  Crosshair,
  Hand,
  Keyboard,
  Monitor,
  PenLine,
  Settings2,
  ShieldCheck,
  Sparkles,
  Waves,
  Zap,
} from 'lucide-react'
import { defaults, presets, type Preferences } from '../core/preferences'

export const appModes = [
  {
    id: 'typing',
    label: 'Typing',
    icon: Keyboard,
    description: 'Point to a key, settle, then pinch and release to type.',
  },
  {
    id: 'drawing',
    label: 'Drawing',
    icon: PenLine,
    description: 'Pinch and drag on the canvas to sketch or place shapes.',
  },
  {
    id: 'control',
    label: 'Control',
    icon: Monitor,
    description: 'Point and pinch to navigate, or swipe to change pages and scroll.',
  },
] as const

export function Home({ open, openAr, help }: { open: () => void; openAr: () => void; help: () => void }) {
  return (
    <div className="subpage">
      <section className="panel page-hero">
        <span className="brand-mark">
          <Waves />
        </span>
        <h1>
          Type. Draw. Control.
          <br />
          <em>In the Air.</em>
        </h1>
        <p>Use your hand as a keyboard, a brush, and a cursor with a webcam and AIRSCRIBE.</p>
        <div className="action-row">
          <button type="button" className="primary-button" onClick={open}>
            Open Dashboard <ArrowRight />
          </button>
          <button type="button" className="subtle-button" onClick={openAr}>
            <Sparkles /> Launch Transparent AR
          </button>
          <button type="button" className="subtle-button" onClick={help}>
            Learn the Gestures
          </button>
        </div>
      </section>
      <div className="page-card-grid">
        {appModes.map(({ label, icon: Icon, description }) => (
          <section key={label} className="panel info-card">
            <span className="panel-icon violet">
              <Icon />
            </span>
            <h2>{label}</h2>
            <p>{description}</p>
          </section>
        ))}
      </div>
    </div>
  )
}

export function Settings({
  preferences,
  update,
  calibrate,
  confirm,
}: {
  preferences: Preferences
  update: (patch: Partial<Preferences>) => void
  calibrate: () => void
  confirm: (title: string, action: () => void) => void
}) {
  const settings = [
    {
      key: 'sensitivity',
      label: 'Cursor sensitivity',
      description: 'A higher value follows fast hand movements more closely.',
      min: 0,
      max: 100,
      unit: '%',
    },
    {
      key: 'hoverDelay',
      label: 'Stable hover time',
      description: 'How long the cursor must settle before a pinch can lock the target.',
      min: 60,
      max: 350,
      unit: ' ms',
    },
    {
      key: 'debounce',
      label: 'Click debounce',
      description: 'Minimum gap between successful pinch cycles.',
      min: 80,
      max: 550,
      unit: ' ms',
    },
  ] as const
  const toggles = [
    { key: 'sounds', label: 'Keyboard sounds' },
    { key: 'autocorrect', label: 'Autocorrect common typos' },
    { key: 'predictive', label: 'Predictive text suggestions' },
    { key: 'skeleton', label: 'Neon skeleton overlay' },
    { key: 'mirror', label: 'Mirror webcam feed' },
    { key: 'arDirectMapping', label: '1:1 AR fingertip lock' },
    { key: 'accessibility', label: 'Accessibility mode (large targets + tremor filter)' },
    { key: 'palmPauseEnabled', label: 'Open palm pause / resume gesture' },
    { key: 'fistClearEnabled', label: 'Closed fist clear-canvas gesture' },
  ] as const
  return (
    <div className="subpage">
      <div className="page-heading">
        <h1>Settings</h1>
        <p>Tune the workspace for your hand and typing style.</p>
      </div>
      <div className="settings-grid">
        <section className="panel settings-card">
          <div className="panel-title">
            <span className="panel-icon cyan">
              <Hand />
            </span>
            <h2>Tracking preferences</h2>
          </div>
          <div className="setting">
            <strong>Dominant hand</strong>
            <p>
              Any hand uses the most confident initial detection. A tracked hand stays locked until it leaves the
              frame.
            </p>
            <div className="segmented" aria-label="Dominant hand">
              {(['Any', 'Left', 'Right'] as const).map((hand) => (
                <button
                  type="button"
                  className={preferences.hand === hand ? 'selected' : ''}
                  aria-pressed={preferences.hand === hand}
                  onClick={() => update({ hand })}
                  key={hand}
                >
                  {hand}
                </button>
              ))}
            </div>
          </div>
          {settings.map(({ key, label, description, min, max, unit }) => (
            <label className="setting" key={key}>
              <div>
                <strong>{label}</strong>
                <span>
                  {preferences[key]}
                  {unit}
                </span>
              </div>
              <p>{description}</p>
              <input
                type="range"
                min={min}
                max={max}
                value={preferences[key]}
                onChange={(event) => update({ [key]: Number(event.target.value) })}
              />
            </label>
          ))}
          <button type="button" className="subtle-button" onClick={calibrate}>
            <Crosshair /> Calibrate Tracking
          </button>
        </section>
        <section className="panel settings-card">
          <div className="panel-title">
            <span className="panel-icon violet">
              <Settings2 />
            </span>
            <h2>Workspace preferences</h2>
          </div>
          {toggles.map(({ key, label }) => (
            <button
              type="button"
              className="setting switch-setting"
              key={key}
              role="switch"
              aria-checked={preferences[key]}
              onClick={() => update({ [key]: !preferences[key] })}
            >
              <strong>{label}</strong>
              <span className={`switch ${preferences[key] ? 'switch-on' : ''}`} />
            </button>
          ))}
          <button
            type="button"
            className="subtle-button danger-hover"
            onClick={() => confirm('Reset all preferences?', () => update(defaults))}
          >
            Restore Defaults
          </button>
        </section>
      </div>
    </div>
  )
}

export function Presets({
  preferences,
  update,
  notify,
}: {
  preferences: Preferences
  update: (patch: Partial<Preferences>) => void
  notify: (message: string) => void
}) {
  return (
    <div className="subpage">
      <div className="page-heading">
        <h1>Presets</h1>
        <p>Apply a tracking profile for the way you work.</p>
      </div>
      <div className="page-card-grid">
        {presets.map(({ name, description, sensitivity, debounce, hoverDelay }, index) => {
          const active =
            preferences.sensitivity === sensitivity &&
            preferences.debounce === debounce &&
            preferences.hoverDelay === hoverDelay
          const Icon = [Settings2, Crosshair, Zap][index]
          return (
            <section className="panel info-card" key={name}>
              <span className="panel-icon violet">
                <Icon />
              </span>
              <h2>{name}</h2>
              <p>{description}</p>
              <dl>
                <div>
                  <dt>Sensitivity</dt>
                  <dd>{sensitivity}%</dd>
                </div>
                <div>
                  <dt>Stable hover</dt>
                  <dd>{hoverDelay} ms</dd>
                </div>
                <div>
                  <dt>Click debounce</dt>
                  <dd>{debounce} ms</dd>
                </div>
              </dl>
              <button
                type="button"
                className={active ? 'subtle-button' : 'primary-button'}
                disabled={active}
                onClick={() => {
                  update({ sensitivity, debounce, hoverDelay })
                  notify(`${name} preset applied.`)
                }}
              >
                {active ? 'Current Preset' : 'Apply Preset'}
              </button>
            </section>
          )
        })}
      </div>
    </div>
  )
}

export function About() {
  return (
    <div className="subpage">
      <section className="panel page-hero">
        <span className="brand-mark">
          <Waves />
        </span>
        <h1>
          <em>AIRSCRIBE</em>
        </h1>
        <p>Gesture-Based Virtual Typing &amp; Smart Drawing</p>
        <strong>Designed by HARISH SAI KRISHNAN</strong>
      </section>
      <div className="page-card-grid">
        <section className="panel info-card">
          <span className="panel-icon cyan">
            <ShieldCheck />
          </span>
          <h2>On-device processing</h2>
          <p>
            Webcam frames stay in your browser. Camera access begins when you start it, and preferences are stored
            locally.
          </p>
        </section>
        <section className="panel info-card">
          <span className="panel-icon violet">
            <Hand />
          </span>
          <h2>Hand tracking</h2>
          <p>
            MediaPipe Hands tracks 21 landmarks per hand. Calibrated reach, adaptive filtering and a separate pinch
            release help select small targets.
          </p>
        </section>
        <section className="panel info-card">
          <span className="panel-icon green">
            <Sparkles />
          </span>
          <h2>Made for the browser</h2>
          <p>
            Use a webcam, mouse, touch, or physical keyboard. The workspace runs without a backend or a paid API.
          </p>
        </section>
      </div>
    </div>
  )
}
