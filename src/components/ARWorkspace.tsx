import { useEffect, useRef, useState } from 'react'
import {
  Activity,
  Camera,
  ChevronDown,
  CircleHelp,
  Crosshair,
  Download,
  Expand,
  Eye,
  EyeOff,
  FlipHorizontal2,
  ImageDown,
  Keyboard as KeyboardIcon,
  LayoutDashboard,
  Maximize,
  Minimize,
  Minus,
  Moon,
  Paintbrush,
  PenLine,
  Plus,
  Redo2,
  Save,
  ScanLine,
  Settings2,
  SlidersHorizontal,
  Square,
  Sun,
  Trash2,
  Type,
  Undo2,
  Video,
  X,
} from 'lucide-react'
import { shapes } from '../core/drawing'
import type { Point } from '../core/gestures'
import type { Preferences, SwipeAction, TwoFingerAction } from '../core/preferences'
import type { CameraState, TrackingStats } from '../core/useTracking'
import { brushes, colors, shapeTools, useDrawingCanvas, type CanvasHistory } from './Drawing'
import { KeyboardPanel } from './Keyboard'
import { appModes } from './Pages'
import { OrbitHand } from './WorkspaceChrome'

interface ARWorkspaceProps {
  videoRef: React.RefObject<HTMLVideoElement | null>
  skeletonRef: React.RefObject<HTMLCanvasElement | null>
  cameraState: CameraState
  cameraError: string
  stats: TrackingStats
  wpm: number | null
  devices: MediaDeviceInfo[]
  cameraId: string
  onCamera: (id: string) => void
  startCamera: () => void
  stopCamera: () => void
  watchPreferredVideo: () => void
  preferences: Preferences
  setPreferences: (patch: Partial<Preferences>) => void
  history: CanvasHistory
  setHistory: React.Dispatch<React.SetStateAction<CanvasHistory>>
  text: string
  setText: (text: string) => void
  onTyped: (amount: number) => void
  paused: boolean
  isFullscreen: boolean
  onToggleFullscreen: () => void
  onCalibrate: () => void
  onOpenTutorial: () => void
  onOpenAccuracyTest: () => void
  onOpenDashboard: () => void
  onResetDefaults: () => void
  notify: (message: string) => void
  confirm: (title: string, action: () => void) => void
}

const thicknessPresets = [
  ['S', 3],
  ['M', 7],
  ['L', 14],
  ['XL', 22],
] as const

export function ARWorkspace({
  videoRef,
  skeletonRef,
  cameraState,
  cameraError,
  stats,
  wpm,
  devices,
  cameraId,
  onCamera,
  startCamera,
  stopCamera,
  watchPreferredVideo,
  preferences,
  setPreferences,
  history,
  setHistory,
  text,
  setText,
  onTyped,
  paused,
  isFullscreen,
  onToggleFullscreen,
  onCalibrate,
  onOpenTutorial,
  onOpenAccuracyTest,
  onOpenDashboard,
  onResetDefaults,
  notify,
  confirm,
}: ARWorkspaceProps) {
  const { active, strokes, canvasProps, keyboardCursor, undo, redo, exportPng, exportSnapshot, stampText, save, clear } =
    useDrawingCanvas({
      preferences,
      history,
      setHistory,
      notify,
      videoRef,
    })
  const [showKeyboard, setShowKeyboard] = useState(preferences.mode === 'typing')
  const [immersive, setImmersive] = useState(false)
  const [drawer, setDrawer] = useState<'analytics' | 'settings' | null>(null)
  const [placingText, setPlacingText] = useState(false)
  const [cameraMenu, setCameraMenu] = useState(false)
  const menuWrapRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const live = cameraState === 'live'
  const camActive = live || cameraState === 'starting'
  const chosen = devices.find((device) => device.deviceId === cameraId)
  const isEraser = preferences.tool === 'eraser'
  const activeWidth = isEraser ? preferences.eraserWidth : preferences.width
  const minWidth = isEraser ? 2 : 1
  const maxWidth = isEraser ? 48 : 28

  const setActiveWidth = (value: number) => {
    const clamped = Math.min(maxWidth, Math.max(minWidth, value))
    setPreferences(isEraser ? { eraserWidth: clamped } : { width: clamped })
  }

  useEffect(() => {
    watchPreferredVideo()
    return () => {
      watchPreferredVideo()
    }
  }, [watchPreferredVideo, cameraState])

  useEffect(() => {
    if (preferences.mode === 'typing') setShowKeyboard(true)
  }, [preferences.mode])

  useEffect(() => {
    if (!cameraMenu) return
    const onPointerDown = (event: PointerEvent) => {
      if (!menuWrapRef.current?.contains(event.target as Node)) setCameraMenu(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setCameraMenu(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [cameraMenu])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.matches('input, textarea, select')) return
      if (event.key.toLowerCase() === 'h' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        setImmersive((prev) => !prev)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const placeAtCanvasCoord = (clientX: number, clientY: number) => {
    const stage = stageRef.current
    if (!stage || !placingText) return
    const rect = stage.getBoundingClientRect()
    const point: Point = {
      x: Math.min(0.95, Math.max(0.05, (clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.min(0.92, Math.max(0.08, (clientY - rect.top) / Math.max(1, rect.height))),
    }
    stampText(text, point)
    setPlacingText(false)
  }

  const hudStyle = {
    '--hud-alpha': preferences.toolbarOpacity,
    '--kb-alpha': preferences.keyboardOpacity,
    '--kb-scale': preferences.keyboardScale / 100,
  } as React.CSSProperties

  return (
    <div
      className={`ar-workspace ${preferences.theme === 'light' ? 'hud-light' : 'hud-dark'} ${
        preferences.accessibility ? 'a11y-mode' : ''
      }`}
      style={hudStyle}
      role="region"
      aria-label="Fullscreen Transparent AR Workspace"
    >
      <div
        ref={stageRef}
        className={`ar-stage ${preferences.arFit === 'contain' ? 'ar-fit-contain' : 'ar-fit-cover'}`}
      >
        {!camActive && (
          <div className="ar-live-reticle" aria-hidden="true">
            <div className="ar-reticle-ring" />
          </div>
        )}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`ar-video ${camActive ? 'ar-video-live' : ''} ${preferences.mirror ? '' : 'unmirrored'}`}
          aria-label="Live fullscreen AR camera feed"
        />
        <canvas
          {...canvasProps}
          data-placing={placingText ? 'true' : undefined}
          className={`ar-drawing-canvas ${placingText ? 'ar-canvas-placing' : ''}`}
          onClick={(event) => {
            if (placingText) placeAtCanvasCoord(event.clientX, event.clientY)
          }}
        />
        <span className="canvas-keyboard-cursor" ref={keyboardCursor} aria-hidden="true" />
        <canvas ref={skeletonRef} className="ar-skeleton-canvas" aria-hidden="true" />
      </div>

      {immersive ? (
        <div className="ar-immersive-bar">
          <button
            type="button"
            className="subtle-button glass-hud"
            title="Show toolbars (H)"
            onClick={() => setImmersive(false)}
          >
            <Eye /> Show Toolbars
          </button>
        </div>
      ) : (
        <div className="ar-hud">
          <header className="ar-topbar glass-hud">
            <div className="ar-brand-group">
              <OrbitHand />
              <div className="ar-brand-copy">
                <strong>
                  AIR<span>SCRIBE</span> <em>AR</em>
                </strong>
                <span>Type. Draw. Control. In the Air.</span>
              </div>
            </div>

            <div className="ar-mode-pills" role="group" aria-label="Interaction mode">
              {appModes.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  className={`subtle-button ${preferences.mode === id ? 'ar-pill-active' : ''}`}
                  aria-pressed={preferences.mode === id}
                  onClick={() => setPreferences({ mode: id })}
                >
                  <Icon />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <div className="ar-hud-right">
              <span className="ar-credit-badge">
                Designed by <strong>HARISH SAI KRISHNAN</strong>
              </span>
              <div className="ar-hud-actions">
                <span className={`tag ${live ? 'online' : ''}`}>
                  <i />
                  {live ? 'LIVE' : cameraState === 'starting' ? 'LOADING' : cameraState === 'error' ? 'ERROR' : 'STANDBY'}
                </span>
                {devices.length > 0 && (
                  <div className="ar-camera-wrap" ref={menuWrapRef}>
                    <button
                      type="button"
                      className="subtle-button ar-chip"
                      aria-expanded={cameraMenu}
                      title="Select camera"
                      onClick={() => setCameraMenu(!cameraMenu)}
                    >
                      <Video />
                      <span>{chosen?.label ? chosen.label.slice(0, 12) : 'Camera'}</span>
                      <ChevronDown />
                    </button>
                    {cameraMenu && (
                      <div className="camera-menu ar-camera-menu">
                        <button
                          type="button"
                          onClick={() => {
                            setCameraMenu(false)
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
                                setCameraMenu(false)
                                onCamera(device.deviceId)
                              }}
                            >
                              {device.label || `Camera ${index + 1}`}
                            </button>
                          ))}
                      </div>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  className={`primary-button ar-camera-btn ${camActive ? 'stop-camera' : ''}`}
                  onClick={camActive ? stopCamera : startCamera}
                >
                  {camActive ? <Square /> : <Camera />}
                  <span>{camActive ? 'Stop Camera' : 'Start Camera'}</span>
                </button>
                <button
                  type="button"
                  className={`icon-button ${preferences.mirror ? 'ar-btn-on' : ''}`}
                  title={preferences.mirror ? 'Mirrored camera (click to unmirror)' : 'Unmirrored camera (click to mirror)'}
                  aria-label="Toggle mirror webcam"
                  aria-pressed={preferences.mirror}
                  onClick={() => setPreferences({ mirror: !preferences.mirror })}
                >
                  <FlipHorizontal2 />
                </button>
                <button
                  type="button"
                  className={`icon-button ${preferences.skeleton ? 'ar-btn-on' : ''}`}
                  title={preferences.skeleton ? 'Hide hand skeleton' : 'Show hand skeleton'}
                  aria-label="Toggle hand skeleton"
                  aria-pressed={preferences.skeleton}
                  onClick={() => setPreferences({ skeleton: !preferences.skeleton })}
                >
                  {preferences.skeleton ? <Eye /> : <EyeOff />}
                </button>
                <button
                  type="button"
                  className={`subtle-button ar-chip ${showKeyboard ? 'ar-btn-on' : ''}`}
                  title="Show or hide transparent virtual keyboard"
                  aria-pressed={showKeyboard}
                  onClick={() => setShowKeyboard(!showKeyboard)}
                >
                  <KeyboardIcon />
                  <span>Keyboard</span>
                </button>
                <button
                  type="button"
                  className={`icon-button ${drawer === 'analytics' ? 'ar-btn-on' : ''}`}
                  title="Analytics & Accuracy Panel"
                  aria-label="Analytics Panel"
                  aria-pressed={drawer === 'analytics'}
                  onClick={() => setDrawer(drawer === 'analytics' ? null : 'analytics')}
                >
                  <Activity />
                </button>
                <button
                  type="button"
                  className={`icon-button ${drawer === 'settings' ? 'ar-btn-on' : ''}`}
                  title="HUD & Gesture Settings"
                  aria-label="Settings Panel"
                  aria-pressed={drawer === 'settings'}
                  onClick={() => setDrawer(drawer === 'settings' ? null : 'settings')}
                >
                  <Settings2 />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  title="Calibrate Tracking"
                  aria-label="Calibrate Tracking"
                  onClick={onCalibrate}
                >
                  <ScanLine />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  title="Beginner Gesture Tutorial"
                  aria-label="Gesture Tutorial"
                  onClick={onOpenTutorial}
                >
                  <CircleHelp />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  title="Hide toolbars for immersive view (H)"
                  aria-label="Hide toolbars"
                  onClick={() => setImmersive(true)}
                >
                  <SlidersHorizontal />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                  onClick={onToggleFullscreen}
                >
                  {isFullscreen ? <Minimize /> : <Maximize />}
                </button>
                <button
                  type="button"
                  className="icon-button"
                  title="Open Classic Dashboard View"
                  aria-label="Dashboard View"
                  onClick={onOpenDashboard}
                >
                  <LayoutDashboard />
                </button>
              </div>
            </div>
          </header>

          {!camActive && (
            <div className="ar-standby-banner glass-hud">
              <Camera />
              <div>
                <strong>{cameraError ? 'Camera unavailable' : 'Live Webcam AR Canvas'}</strong>
                <span>
                  {cameraError ||
                    'Start your camera for fullscreen hand-tracked air writing, or draw and type directly with mouse/touch.'}
                </span>
              </div>
              <button type="button" className="primary-button" onClick={startCamera}>
                <Camera /> Start Camera
              </button>
            </div>
          )}

          {placingText && (
            <div className="ar-hint-pill glass-hud">
              <Type />
              <span>Click or tap anywhere on the AR camera canvas to place &ldquo;{text.trim().slice(0, 28)}&rdquo;</span>
              <button
                type="button"
                className="subtle-button"
                onClick={() => {
                  stampText(text)
                  setPlacingText(false)
                }}
              >
                Stamp Center
              </button>
              <button type="button" className="icon-button" aria-label="Cancel placing text" onClick={() => setPlacingText(false)}>
                <X />
              </button>
            </div>
          )}

          {!placingText && !active && !strokes.length && camActive && (
            <div className="ar-hint-pill glass-hud" aria-hidden="true">
              <PenLine />
              <span>
                {preferences.mode === 'drawing'
                  ? 'Pinch and drag anywhere over live video to draw · Swipe L/R to Undo/Redo · Two fingers for Typing'
                  : preferences.mode === 'typing'
                    ? 'Point at any key, settle, pinch and release to type · Hold Two Fingers to switch back to Drawing'
                    : 'Point and pinch any control · Hold Open Palm to pause or resume'}
              </span>
            </div>
          )}

          <aside className="ar-toolbar glass-hud" aria-label="AR floating drawing toolbar">
            <div className="ar-section-label">
              <Paintbrush />
              <span>Brushes</span>
            </div>
            <div className="ar-tool-grid">
              {brushes.map(({ tool, label, icon: Icon }) => (
                <button
                  key={tool}
                  type="button"
                  className={`icon-button ar-tool-btn ${preferences.tool === tool ? 'selected-tool' : ''}`}
                  title={label}
                  aria-label={label}
                  aria-pressed={preferences.tool === tool}
                  onClick={() => setPreferences({ tool })}
                >
                  <Icon />
                  <span>{label.replace(' pen', '').replace(' brush', '')}</span>
                </button>
              ))}
            </div>

            <div className="ar-section-label">
              <span>Shapes</span>
            </div>
            <div className="ar-tool-grid ar-shape-grid">
              {shapeTools.map(({ tool, label, icon: Icon }) => (
                <button
                  key={tool}
                  type="button"
                  className={`icon-button ar-tool-btn ${preferences.tool === tool ? 'selected-tool' : ''}`}
                  title={label}
                  aria-label={label}
                  aria-pressed={preferences.tool === tool}
                  onClick={() => setPreferences({ tool })}
                >
                  <Icon />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <div className="ar-thickness-box">
              <div className="ar-thickness-head">
                <label htmlFor="ar-brush-thickness">{isEraser ? 'Eraser' : 'Thickness'}</label>
                <span>{activeWidth} px</span>
              </div>
              <div className="brush-size">
                <button
                  type="button"
                  className="icon-button tool-button"
                  title="Thinner"
                  aria-label="Thinner brush"
                  disabled={activeWidth <= minWidth}
                  onClick={() => setActiveWidth(activeWidth - 1)}
                >
                  <Minus />
                </button>
                <input
                  id="ar-brush-thickness"
                  type="range"
                  min={minWidth}
                  max={maxWidth}
                  value={activeWidth}
                  onChange={(event) => setActiveWidth(+event.target.value)}
                />
                <button
                  type="button"
                  className="icon-button tool-button"
                  title="Thicker"
                  aria-label="Thicker brush"
                  disabled={activeWidth >= maxWidth}
                  onClick={() => setActiveWidth(activeWidth + 1)}
                >
                  <Plus />
                </button>
              </div>
              <div className="ar-size-presets" aria-label="Gesture thickness presets">
                {thicknessPresets.map(([label, size]) => (
                  <button
                    key={label}
                    type="button"
                    className={`subtle-button ${activeWidth === size ? 'selected-tool' : ''}`}
                    aria-pressed={activeWidth === size}
                    onClick={() => setActiveWidth(size)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="ar-action-grid">
              <button
                type="button"
                className="icon-button ar-action-btn"
                title="Undo (or Swipe Left)"
                aria-label="Undo"
                disabled={history.index === 0}
                onClick={undo}
              >
                <Undo2 />
                <span>Undo</span>
              </button>
              <button
                type="button"
                className="icon-button ar-action-btn"
                title="Redo (or Swipe Right)"
                aria-label="Redo"
                disabled={history.index === history.entries.length - 1}
                onClick={redo}
              >
                <Redo2 />
                <span>Redo</span>
              </button>
              <button
                type="button"
                className="icon-button ar-action-btn"
                title="Save drawing locally"
                aria-label="Save drawing"
                onClick={save}
              >
                <Save />
                <span>Save</span>
              </button>
              <button
                type="button"
                className="icon-button ar-action-btn"
                title="Export transparent PNG"
                aria-label="Export PNG"
                onClick={exportPng}
              >
                <Download />
                <span>PNG</span>
              </button>
              <button
                type="button"
                className="icon-button ar-action-btn ar-shot-btn"
                title="Save camera snapshot with drawings"
                aria-label="Camera snapshot"
                onClick={() => exportSnapshot({ mirror: preferences.mirror, fit: preferences.arFit })}
              >
                <ImageDown />
                <span>Snapshot</span>
              </button>
              <button
                type="button"
                className="subtle-button danger-hover ar-clear-btn"
                disabled={!strokes.length}
                onClick={() => confirm('Clear the canvas?', clear)}
              >
                <Trash2 />
                <span>Clear</span>
              </button>
            </div>
          </aside>

          <aside className="ar-palette glass-hud" aria-label="AR floating colour palette">
            <div className="ar-section-label">
              <span>Colours</span>
            </div>
            <div className="ar-swatches">
              {colors.map(([label, color]) => (
                <button
                  key={color}
                  type="button"
                  className={`ar-swatch ${color === preferences.color ? 'active-swatch' : ''}`}
                  style={{ '--swatch': color } as React.CSSProperties}
                  title={label}
                  aria-label={`${label} pen color`}
                  aria-pressed={color === preferences.color}
                  onClick={() => setPreferences({ color })}
                />
              ))}
              <label className="ar-swatch ar-custom-swatch" title="Custom color">
                <input
                  type="color"
                  value={preferences.color}
                  aria-label="Custom pen color picker"
                  onChange={(event) => setPreferences({ color: event.target.value })}
                />
              </label>
            </div>
            <div className="ar-telemetry">
              <div>
                <span>FPS</span>
                <strong>{stats.fps === null ? '—' : Math.round(stats.fps)}</strong>
              </div>
              <div>
                <span>Latency</span>
                <strong>{stats.latency === null ? '—' : `${stats.latency.toFixed(0)}ms`}</strong>
              </div>
              <div>
                <span>Hand</span>
                <strong>{paused ? 'Paused' : stats.hand ?? 'None'}</strong>
              </div>
              <div>
                <span>ID</span>
                <strong>{stats.confidence === null ? '—' : `${(stats.confidence * 100).toFixed(0)}%`}</strong>
              </div>
            </div>
          </aside>

          {drawer === 'analytics' && (
            <section className="ar-drawer glass-hud" aria-label="System analytics drawer">
              <div className="ar-drawer-head">
                <strong>System Analytics</strong>
                <button type="button" className="icon-button" aria-label="Close analytics" onClick={() => setDrawer(null)}>
                  <X />
                </button>
              </div>
              <div className="ar-drawer-body">
                <div className="ar-stat-row">
                  <span>Model Hand ID Confidence</span>
                  <strong>{stats.confidence === null ? '—' : `${(stats.confidence * 100).toFixed(1)}%`}</strong>
                </div>
                <div className="confidence-track" aria-hidden="true">
                  <span style={{ width: `${(stats.confidence ?? 0) * 100}%` }} />
                </div>
                <div className="ar-stat-grid">
                  <div>
                    <span>FPS</span>
                    <strong>{stats.fps === null ? '—' : Math.round(stats.fps)}</strong>
                  </div>
                  <div>
                    <span>Latency</span>
                    <strong>{stats.latency === null ? '—' : `${stats.latency.toFixed(1)} ms`}</strong>
                  </div>
                  <div>
                    <span>Inference</span>
                    <strong>{stats.inference === null ? '—' : `${stats.inference.toFixed(1)} ms`}</strong>
                  </div>
                  <div>
                    <span>Typing WPM</span>
                    <strong>{wpm === null ? '—' : Math.round(wpm)}</strong>
                  </div>
                </div>
                <div className="ar-stat-row">
                  <span>Tracking Engine</span>
                  <strong>{stats.engine ?? 'Engine idle'}</strong>
                </div>
                <div className="ar-stat-row">
                  <span>Measured Gesture Accuracy</span>
                  <strong>
                    {preferences.lastAccuracy
                      ? `${preferences.lastAccuracy.rate}% (${preferences.lastAccuracy.correct}/${preferences.lastAccuracy.total})`
                      : 'Not tested'}
                  </strong>
                </div>
                <div className="ar-drawer-actions">
                  <button type="button" className="primary-button" onClick={onOpenAccuracyTest}>
                    <Crosshair /> Run 15-Pose Test
                  </button>
                  <button type="button" className="subtle-button" onClick={onOpenDashboard}>
                    <LayoutDashboard /> Classic View
                  </button>
                </div>
              </div>
            </section>
          )}

          {drawer === 'settings' && (
            <section className="ar-drawer glass-hud" aria-label="HUD and gesture settings drawer">
              <div className="ar-drawer-head">
                <strong>HUD &amp; Gesture Settings</strong>
                <button type="button" className="icon-button" aria-label="Close settings" onClick={() => setDrawer(null)}>
                  <X />
                </button>
              </div>
              <div className="ar-drawer-body ar-settings-scroll">
                <div className="ar-setting-row">
                  <span>HUD Theme</span>
                  <div className="segmented">
                    <button
                      type="button"
                      className={preferences.theme === 'dark' ? 'selected' : ''}
                      aria-pressed={preferences.theme === 'dark'}
                      onClick={() => setPreferences({ theme: 'dark' })}
                    >
                      <Moon /> Dark
                    </button>
                    <button
                      type="button"
                      className={preferences.theme === 'light' ? 'selected' : ''}
                      aria-pressed={preferences.theme === 'light'}
                      onClick={() => setPreferences({ theme: 'light' })}
                    >
                      <Sun /> Light
                    </button>
                  </div>
                </div>
                <label className="ar-setting-slider">
                  <div>
                    <span>Toolbar Opacity</span>
                    <strong>{Math.round(preferences.toolbarOpacity * 100)}%</strong>
                  </div>
                  <input
                    type="range"
                    min="0.2"
                    max="0.95"
                    step="0.05"
                    value={preferences.toolbarOpacity}
                    onChange={(event) => setPreferences({ toolbarOpacity: +event.target.value })}
                  />
                </label>
                <label className="ar-setting-slider">
                  <div>
                    <span>Keyboard Size</span>
                    <strong>{preferences.keyboardScale}%</strong>
                  </div>
                  <input
                    type="range"
                    min="75"
                    max="115"
                    step="5"
                    value={preferences.keyboardScale}
                    onChange={(event) => setPreferences({ keyboardScale: +event.target.value })}
                  />
                </label>
                <label className="ar-setting-slider">
                  <div>
                    <span>Keyboard Opacity</span>
                    <strong>{Math.round(preferences.keyboardOpacity * 100)}%</strong>
                  </div>
                  <input
                    type="range"
                    min="0.2"
                    max="0.95"
                    step="0.05"
                    value={preferences.keyboardOpacity}
                    onChange={(event) => setPreferences({ keyboardOpacity: +event.target.value })}
                  />
                </label>
                <label className="ar-setting-slider">
                  <div>
                    <span>Cursor Sensitivity</span>
                    <strong>{preferences.sensitivity}%</strong>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={preferences.sensitivity}
                    onChange={(event) => setPreferences({ sensitivity: +event.target.value })}
                  />
                </label>
                <div className="ar-setting-row">
                  <span>Dominant Hand</span>
                  <div className="segmented">
                    {(['Any', 'Left', 'Right'] as const).map((hand) => (
                      <button
                        key={hand}
                        type="button"
                        className={preferences.hand === hand ? 'selected' : ''}
                        aria-pressed={preferences.hand === hand}
                        onClick={() => setPreferences({ hand })}
                      >
                        {hand}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="ar-setting-row">
                  <span>Two Fingers Gesture</span>
                  <select
                    aria-label="Two fingers gesture action"
                    value={preferences.twoFingerAction}
                    onChange={(event) => setPreferences({ twoFingerAction: event.target.value as TwoFingerAction })}
                  >
                    <option value="toggle-draw-type">Draw / Type</option>
                    <option value="cycle-all">Cycle All Modes</option>
                    <option value="off">Off</option>
                  </select>
                </div>
                <div className="ar-setting-row">
                  <span>Swipe Gesture</span>
                  <select
                    aria-label="Swipe gesture action"
                    value={preferences.swipeAction}
                    onChange={(event) => setPreferences({ swipeAction: event.target.value as SwipeAction })}
                  >
                    <option value="undo-redo">Undo / Redo</option>
                    <option value="navigate">Navigate Views</option>
                    <option value="off">Off</option>
                  </select>
                </div>
                <div className="ar-toggle-list">
                  {(
                    [
                      ['accessibility', 'Accessibility (Large + Tremor Filter)'],
                      ['arDirectMapping', '1:1 Fingertip Lock (vs Calibrated)'],
                      ['sounds', 'Keyboard Sound Feedback'],
                      ['palmPauseEnabled', 'Open Palm Pause / Resume'],
                      ['fistClearEnabled', 'Closed Fist Clear Prompt'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className="setting switch-setting"
                      role="switch"
                      aria-checked={Boolean(preferences[key])}
                      onClick={() => setPreferences({ [key]: !preferences[key] })}
                    >
                      <strong>{label}</strong>
                      <span className={`switch ${preferences[key] ? 'switch-on' : ''}`} />
                    </button>
                  ))}
                </div>
                <div className="ar-setting-row">
                  <span>Video Scaling</span>
                  <button
                    type="button"
                    className="subtle-button"
                    onClick={() => setPreferences({ arFit: preferences.arFit === 'cover' ? 'contain' : 'cover' })}
                  >
                    <Expand /> {preferences.arFit === 'cover' ? 'Fill Screen' : 'Fit Frame'}
                  </button>
                </div>
                <div className="ar-drawer-actions">
                  <button type="button" className="subtle-button" onClick={onCalibrate}>
                    <Crosshair /> Calibrate
                  </button>
                  <button type="button" className="subtle-button danger-hover" onClick={onResetDefaults}>
                    Reset Defaults
                  </button>
                </div>
              </div>
            </section>
          )}

          {showKeyboard && (
            <div className="ar-keyboard-dock">
              <KeyboardPanel
                variant="floating"
                preferences={preferences}
                setPreferences={setPreferences}
                text={text}
                setText={setText}
                onTyped={onTyped}
                notify={notify}
                confirm={confirm}
                placingText={placingText}
                onPlaceText={(value) => {
                  if (!value.trim()) return
                  if (placingText) {
                    stampText(value)
                    setPlacingText(false)
                  } else {
                    setPlacingText(true)
                    notify('Tap or pinch on the AR canvas to place text, or click Stamp Center.')
                  }
                }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
