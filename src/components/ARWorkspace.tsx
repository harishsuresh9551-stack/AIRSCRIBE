import { useEffect, useRef, useState } from 'react'
import {
  Camera,
  ChevronDown,
  Crosshair,
  Download,
  Expand,
  Eye,
  FlipHorizontal2,
  Keyboard as KeyboardIcon,
  Maximize,
  Minimize,
  Minus,
  Paintbrush,
  PenLine,
  Plus,
  Redo2,
  Save,
  ScanLine,
  SlidersHorizontal,
  Square,
  Trash2,
  Undo2,
  Video,
  X,
} from 'lucide-react'
import { shapes } from '../core/drawing'
import type { Preferences } from '../core/preferences'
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
  onExit: () => void
  notify: (message: string) => void
  confirm: (title: string, action: () => void) => void
}

export function ARWorkspace({
  videoRef,
  skeletonRef,
  cameraState,
  cameraError,
  stats,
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
  onExit,
  notify,
  confirm,
}: ARWorkspaceProps) {
  const { active, strokes, canvasProps, keyboardCursor, undo, redo, exportPng, save, clear } = useDrawingCanvas({
    preferences,
    history,
    setHistory,
    notify,
  })
  const [showKeyboard, setShowKeyboard] = useState(preferences.mode === 'typing')
  const [showTools, setShowTools] = useState(true)
  const [cameraMenu, setCameraMenu] = useState(false)
  const menuWrapRef = useRef<HTMLDivElement>(null)
  const live = cameraState === 'live'
  const camActive = live || cameraState === 'starting'
  const chosen = devices.find((device) => device.deviceId === cameraId)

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

  return (
    <div className="ar-workspace" role="region" aria-label="Transparent AR Workspace">
      <div className={`ar-stage ${preferences.arFit === 'contain' ? 'ar-fit-contain' : 'ar-fit-cover'}`}>
        {!camActive && (
          <img
            className="ar-standby-bg"
            src={`${import.meta.env.BASE_URL}camera-standby.jpg`}
            alt="AR camera standby background"
          />
        )}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`ar-video ${camActive ? 'ar-video-live' : ''} ${preferences.mirror ? '' : 'unmirrored'}`}
          aria-label="Live fullscreen AR camera feed"
        />
        <canvas {...canvasProps} className="ar-drawing-canvas" />
        <span className="canvas-keyboard-cursor" ref={keyboardCursor} aria-hidden="true" />
        <canvas ref={skeletonRef} className="ar-skeleton-canvas" aria-hidden="true" />
      </div>

      <div className="ar-hud">
        <header className="ar-topbar glass-hud">
          <div className="ar-brand-group">
            <OrbitHand />
            <div className="ar-brand-copy">
              <strong>
                AIR<span>SCRIBE</span> <em>AR</em>
              </strong>
              <span>Designed by HARISH SAI KRISHNAN</span>
            </div>
          </div>

          <div className="ar-mode-pills" role="group" aria-label="AR interaction mode">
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
                  <span>{chosen?.label ? chosen.label.slice(0, 14) : 'Camera'}</span>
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
              title={preferences.mirror ? 'Mirrored webcam (click to unmirror)' : 'Unmirrored webcam (click to mirror)'}
              aria-label="Toggle mirror webcam"
              aria-pressed={preferences.mirror}
              onClick={() => setPreferences({ mirror: !preferences.mirror })}
            >
              <FlipHorizontal2 />
            </button>
            <button
              type="button"
              className={`subtle-button ar-chip ${preferences.arDirectMapping ? 'ar-btn-on' : ''}`}
              title={
                preferences.arDirectMapping
                  ? '1:1 Fingertip Lock active (click for Calibrated Reach)'
                  : 'Calibrated Reach active (click for 1:1 Fingertip Lock)'
              }
              aria-pressed={preferences.arDirectMapping}
              onClick={() => setPreferences({ arDirectMapping: !preferences.arDirectMapping })}
            >
              <Crosshair />
              <span>{preferences.arDirectMapping ? '1:1 Tip' : 'Calibrated'}</span>
            </button>
            <button
              type="button"
              className={`icon-button ${preferences.arFit === 'cover' ? 'ar-btn-on' : ''}`}
              title={`Video scaling: ${preferences.arFit === 'cover' ? 'Fill screen' : 'Fit entire frame'}`}
              aria-label="Toggle AR video fit"
              onClick={() => setPreferences({ arFit: preferences.arFit === 'cover' ? 'contain' : 'cover' })}
            >
              <Expand />
            </button>
            <button
              type="button"
              className={`icon-button ${preferences.skeleton ? 'ar-btn-on' : ''}`}
              title="Toggle hand skeleton overlay"
              aria-label="Toggle hand skeleton"
              aria-pressed={preferences.skeleton}
              onClick={() => setPreferences({ skeleton: !preferences.skeleton })}
            >
              <Eye />
            </button>
            <button
              type="button"
              className={`subtle-button ar-chip ${showKeyboard ? 'ar-btn-on' : ''}`}
              title="Toggle transparent virtual keyboard"
              aria-pressed={showKeyboard}
              onClick={() => setShowKeyboard(!showKeyboard)}
            >
              <KeyboardIcon />
              <span>Keyboard</span>
            </button>
            <button
              type="button"
              className={`icon-button ${showTools ? 'ar-btn-on' : ''}`}
              title="Toggle drawing toolbar and palette"
              aria-label="Toggle drawing tools"
              aria-pressed={showTools}
              onClick={() => setShowTools(!showTools)}
            >
              <SlidersHorizontal />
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
              title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              onClick={onToggleFullscreen}
            >
              {isFullscreen ? <Minimize /> : <Maximize />}
            </button>
            <button type="button" className="subtle-button ar-exit-btn" onClick={onExit}>
              <X />
              <span>Dashboard</span>
            </button>
          </div>
        </header>

        {!camActive && (
          <div className="ar-standby-banner glass-hud">
            <Camera />
            <div>
              <strong>{cameraError ? 'Camera unavailable' : 'Transparent AR Canvas Ready'}</strong>
              <span>
                {cameraError ||
                  'Start your webcam to write and draw in the air directly over live camera footage, or draw with mouse/touch.'}
              </span>
            </div>
            <button type="button" className="primary-button" onClick={startCamera}>
              <Camera /> Start Live Camera
            </button>
          </div>
        )}

        {!active && !strokes.length && camActive && (
          <div className="ar-hint-pill glass-hud" aria-hidden="true">
            <PenLine />
            <span>
              {preferences.mode === 'drawing'
                ? 'Point and pinch-drag anywhere over the camera feed to draw in the air'
                : preferences.mode === 'typing'
                  ? 'Point at any floating key, settle, then pinch and release to type'
                  : 'Point & pinch any control, or hold Two Fingers to switch modes'}
            </span>
          </div>
        )}

        {showTools && (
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
                  <span>{label.replace(' pen', '')}</span>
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
                <label htmlFor="ar-brush-thickness">Size</label>
                <span>{preferences.width} px</span>
              </div>
              <div className="brush-size">
                <button
                  type="button"
                  className="icon-button tool-button"
                  title="Thinner brush"
                  aria-label="Thinner brush"
                  disabled={preferences.width <= 1}
                  onClick={() => setPreferences({ width: preferences.width - 1 })}
                >
                  <Minus />
                </button>
                <input
                  id="ar-brush-thickness"
                  type="range"
                  min="1"
                  max="28"
                  value={preferences.width}
                  onChange={(event) => setPreferences({ width: +event.target.value })}
                />
                <button
                  type="button"
                  className="icon-button tool-button"
                  title="Thicker brush"
                  aria-label="Thicker brush"
                  disabled={preferences.width >= 28}
                  onClick={() => setPreferences({ width: preferences.width + 1 })}
                >
                  <Plus />
                </button>
              </div>
            </div>

            <div className="ar-action-grid">
              <button
                type="button"
                className="icon-button ar-action-btn"
                title="Undo"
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
                title="Redo"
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
                aria-label="Export transparent PNG"
                onClick={exportPng}
              >
                <Download />
                <span>PNG</span>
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
        )}

        {showTools && (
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
            />
          </div>
        )}
      </div>
    </div>
  )
}
