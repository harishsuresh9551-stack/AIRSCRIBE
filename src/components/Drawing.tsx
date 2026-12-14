import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Circle,
  Download,
  Eraser,
  Highlighter,
  Layers,
  Minus,
  Paintbrush,
  PenLine,
  Pencil,
  Plus,
  Rainbow,
  Redo2,
  Save,
  Slash,
  Sparkles,
  Square,
  Trash2,
  Triangle,
  Undo2,
  type LucideIcon,
} from 'lucide-react'
import { paint, shapes, type Stroke } from '../core/drawing'
import { videoFrameBox, type Point } from '../core/gestures'
import type { Preferences, Tool } from '../core/preferences'

export const colors = [
  ['Red', '#ff344f'],
  ['Orange', '#ffa41f'],
  ['Yellow', '#ffed1a'],
  ['Green', '#00e985'],
  ['Cyan', '#28e2fc'],
  ['Blue', '#296bff'],
  ['Purple', '#a336ff'],
  ['Pink', '#f621d8'],
  ['White', '#f1f5ff'],
] as const
export const brushes: { tool: Tool; label: string; icon: LucideIcon }[] = [
  { tool: 'pen', label: 'Pen', icon: PenLine },
  { tool: 'pencil', label: 'Pencil', icon: Pencil },
  { tool: 'marker', label: 'Marker', icon: Paintbrush },
  { tool: 'highlighter', label: 'Highlighter', icon: Highlighter },
  { tool: 'neon', label: 'Neon brush', icon: Sparkles },
  { tool: 'rainbow', label: 'Rainbow pen', icon: Rainbow },
  { tool: 'eraser', label: 'Eraser', icon: Eraser },
]
export const shapeTools: { tool: Tool; label: string; icon: LucideIcon }[] = [
  { tool: 'line', label: 'Line', icon: Slash },
  { tool: 'rectangle', label: 'Rectangle', icon: Square },
  { tool: 'ellipse', label: 'Circle', icon: Circle },
  { tool: 'arrow', label: 'Arrow', icon: ArrowUpRight },
  { tool: 'triangle', label: 'Triangle', icon: Triangle },
]

export type CanvasHistory = { entries: Stroke[][]; index: number }
type StrokeSource = 'pointer' | 'keyboard' | 'gesture'
type CommittedInk = { canvas: HTMLCanvasElement; width: number; height: number; strokes: Stroke[] }
const savedDrawingKey = 'airscribe.saved-drawing.v1'

export function initialCanvas(): CanvasHistory {
  try {
    const raw = localStorage.getItem(savedDrawingKey)
    if (raw) {
      const parsed = JSON.parse(raw) as Stroke[]
      if (Array.isArray(parsed)) return { entries: [[], parsed], index: 1 }
    }
  } catch {
    /* Fall back to empty transparent canvas. */
  }
  return { entries: [[]], index: 0 }
}

export function saveDrawingToStorage(strokes: Stroke[], notify: (message: string) => void) {
  try {
    localStorage.setItem(savedDrawingKey, JSON.stringify(strokes))
    notify('Drawing saved in browser storage.')
  } catch {
    notify('Could not save drawing locally.')
  }
}

export function useDrawingCanvas({
  preferences,
  history,
  setHistory,
  notify,
  videoRef,
}: {
  preferences: Preferences
  history: CanvasHistory
  setHistory: React.Dispatch<React.SetStateAction<CanvasHistory>>
  notify: (message: string) => void
  videoRef?: React.RefObject<HTMLVideoElement | null>
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const committed = useRef<CommittedInk | null>(null)
  const pendingPaint = useRef(0)
  const stroke = useRef<Stroke | null>(null)
  const strokeSource = useRef<StrokeSource | null>(null)
  const pointer = useRef<number | null>(null)
  const keyboardPoint = useRef<Point>({ x: 0.5, y: 0.5 })
  const keyboardCursor = useRef<HTMLSpanElement>(null)
  const [active, setActive] = useState(false)
  const callbacks = useRef({ preferences, history })
  callbacks.current = { preferences, history }
  const strokes = history.entries[history.index]

  const surface = () => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    const { width, height } = canvas.getBoundingClientRect()
    if (width < 1 || height < 1) return
    const scale = Math.min(window.devicePixelRatio || 1, 2)
    if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
    }
    context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0)
    return { canvas, context, width, height }
  }

  const redraw = useCallback(() => {
    const bounds = surface()
    if (!bounds) return
    const { canvas, context, width, height } = bounds
    const { history } = callbacks.current
    const strokes = history.entries[history.index]
    const cache = committed.current
    const sameSize =
      cache?.width === width &&
      cache.height === height &&
      cache.canvas.width === canvas.width &&
      cache.canvas.height === canvas.height
    const layer = cache?.canvas ?? document.createElement('canvas')
    if (!sameSize) {
      layer.width = canvas.width
      layer.height = canvas.height
    }
    if (!sameSize || cache.strokes !== strokes) {
      const layerContext = layer.getContext('2d')
      if (!layerContext) return
      layerContext.setTransform(layer.width / width, 0, 0, layer.height / height, 0, 0)
      const appended =
        sameSize && cache.strokes.length < strokes.length && cache.strokes.every((item, index) => item === strokes[index])
      if (!appended) layerContext.clearRect(0, 0, width, height)
      const start = appended ? cache.strokes.length : 0
      for (let index = start; index < strokes.length; index++) paint(layerContext, strokes[index], width, height)
      committed.current = { canvas: layer, width, height, strokes }
    }
    context.clearRect(0, 0, width, height)
    context.drawImage(layer, 0, 0, width, height)
    if (stroke.current) paint(context, stroke.current, width, height)
  }, [])

  const schedulePaint = useCallback(() => {
    if (pendingPaint.current) return
    pendingPaint.current = requestAnimationFrame(() => {
      pendingPaint.current = 0
      redraw()
    })
  }, [redraw])

  useEffect(redraw, [redraw, strokes])
  useEffect(() => {
    const observer = new ResizeObserver(redraw)
    if (canvasRef.current) observer.observe(canvasRef.current)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(pendingPaint.current)
    }
  }, [redraw])

  const begin = useCallback(
    (point: Point, source: StrokeSource) => {
      if (stroke.current) return
      const { tool, color, width, eraserWidth } = callbacks.current.preferences
      stroke.current = {
        tool,
        color,
        width: tool === 'eraser' ? eraserWidth : width,
        points: [point],
      }
      strokeSource.current = source
      setActive(true)
      schedulePaint()
    },
    [schedulePaint],
  )

  const move = useCallback(
    (point: Point) => {
      const item = stroke.current
      if (!item) return
      const last = item.points.at(-1)!
      if (Math.hypot(last.x - point.x, last.y - point.y) < 0.001) return
      if (shapes.includes(item.tool)) item.points[1] = point
      else item.points.push(point)
      schedulePaint()
    },
    [schedulePaint],
  )

  const push = useCallback(
    (next: (items: Stroke[]) => Stroke[]) =>
      setHistory((previous) => {
        const items = next(previous.entries[previous.index])
        const entries = [...previous.entries.slice(Math.max(0, previous.index - 59), previous.index + 1), items]
        return { entries, index: entries.length - 1 }
      }),
    [setHistory],
  )

  const end = useCallback(
    (cancelled = false) => {
      const item = stroke.current
      if (!item) return
      stroke.current = null
      strokeSource.current = null
      setActive(false)
      if (cancelled || (shapes.includes(item.tool) && item.points.length < 2)) redraw()
      else push((items) => [...items, item])
    },
    [push, redraw],
  )

  const localPoint = (x: number, y: number, rect = canvasRef.current!.getBoundingClientRect()) => {
    const limit = (value: number) => Math.min(1, Math.max(0, value))
    return {
      x: limit((x - rect.left) / Math.max(1, rect.width)),
      y: limit((y - rect.top) / Math.max(1, rect.height)),
    }
  }

  useEffect(() => {
    const canvas = canvasRef.current
    const handle = (event: Event) => {
      const { type, x, y } = (event as CustomEvent<{ type: string; x: number; y: number }>).detail
      if (pointer.current !== null || !canvasRef.current) return
      const point = localPoint(x, y)
      if (type === 'dragstart') {
        begin(point, 'gesture')
        return
      }
      if (strokeSource.current !== 'gesture') return
      if (type === 'dragmove') move(point)
      if (type === 'dragend') {
        move(point)
        end()
      }
      if (type === 'cancel') {
        const current = stroke.current
        const keep = current && !shapes.includes(current.tool) && current.points.length >= 6
        end(!keep)
      }
    }
    canvas?.addEventListener('airdrag', handle)
    return () => canvas?.removeEventListener('airdrag', handle)
  }, [begin, end, move])

  const undo = useCallback(() => {
    end(true)
    setHistory((previous) => ({ ...previous, index: Math.max(0, previous.index - 1) }))
  }, [end, setHistory])

  const redo = useCallback(() => {
    end(true)
    setHistory((previous) => ({ ...previous, index: Math.min(previous.entries.length - 1, previous.index + 1) }))
  }, [end, setHistory])

  const stampText = useCallback(
    (text: string, point: Point = { x: 0.5, y: 0.36 }) => {
      const trimmed = text.trim()
      if (!trimmed) return
      const { color, width } = callbacks.current.preferences
      push((items) => [...items, { tool: 'pen', color, width, points: [point], text: trimmed }])
      notify('Text placed on AR canvas.')
    },
    [notify, push],
  )

  const exportPng = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    redraw()
    canvas.toBlob((blob) => {
      if (!blob) {
        notify('PNG export failed.')
        return
      }
      const url = URL.createObjectURL(blob),
        link = document.createElement('a')
      link.href = url
      link.download = 'airscribe-drawing.png'
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 2000)
      notify('Transparent PNG exported.')
    }, 'image/png')
  }, [notify, redraw])

  const exportSnapshot = useCallback(
    (options: { mirror: boolean; fit: 'cover' | 'contain' }) => {
      const canvas = canvasRef.current
      if (!canvas) return
      redraw()
      const snapshot = document.createElement('canvas')
      snapshot.width = canvas.width
      snapshot.height = canvas.height
      const ctx = snapshot.getContext('2d')
      if (!ctx) return
      ctx.fillStyle = '#050a1c'
      ctx.fillRect(0, 0, snapshot.width, snapshot.height)
      const video = videoRef?.current
      if (video && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        const box = videoFrameBox(snapshot.width, snapshot.height, video.videoWidth / video.videoHeight, options.fit)
        ctx.save()
        if (options.mirror) {
          ctx.translate(snapshot.width, 0)
          ctx.scale(-1, 1)
          ctx.drawImage(video, snapshot.width - box.left - box.width, box.top, box.width, box.height)
        } else {
          ctx.drawImage(video, box.left, box.top, box.width, box.height)
        }
        ctx.restore()
      }
      ctx.drawImage(canvas, 0, 0, snapshot.width, snapshot.height)
      snapshot.toBlob((blob) => {
        if (!blob) {
          notify('Snapshot capture failed.')
          return
        }
        const url = URL.createObjectURL(blob),
          link = document.createElement('a')
        link.href = url
        link.download = 'airscribe-snapshot.png'
        link.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 2000)
        notify('AR camera snapshot saved.')
      }, 'image/png')
    },
    [notify, redraw, videoRef],
  )

  const save = useCallback(() => {
    saveDrawingToStorage(callbacks.current.history.entries[callbacks.current.history.index], notify)
  }, [notify])

  const canvasProps = {
    ref: canvasRef,
    tabIndex: 0,
    'aria-label': 'Drawing canvas. Use arrow keys to move and Space to start or finish a stroke. Escape cancels.',
    'data-gesture': 'canvas',
    onPointerDown: (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (event.button !== 0 || stroke.current) return
      pointer.current = event.pointerId
      event.currentTarget.setPointerCapture(event.pointerId)
      begin(localPoint(event.clientX, event.clientY), 'pointer')
    },
    onPointerMove: (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (pointer.current !== event.pointerId) return
      const samples = event.nativeEvent.getCoalescedEvents?.()
      if (samples?.length) {
        const rect = event.currentTarget.getBoundingClientRect()
        for (const sample of samples) move(localPoint(sample.clientX, sample.clientY, rect))
      } else move(localPoint(event.clientX, event.clientY))
    },
    onPointerUp: (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (pointer.current !== event.pointerId) return
      move(localPoint(event.clientX, event.clientY))
      pointer.current = null
      end()
    },
    onLostPointerCapture: () => {
      if (pointer.current !== null) {
        pointer.current = null
        end(true)
      }
    },
    onPointerCancel: () => {
      pointer.current = null
      end(true)
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLCanvasElement>) => {
      const point = keyboardPoint.current
      const step = event.shiftKey ? 0.04 : 0.012
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
        return
      }
      if (event.key === 'Escape') {
        end(true)
        return
      }
      if (event.code === 'Space') {
        event.preventDefault()
        if (!event.repeat) {
          if (strokeSource.current === 'keyboard') end()
          else if (!stroke.current) begin({ ...point }, 'keyboard')
        }
        return
      }
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return
      event.preventDefault()
      if (event.key === 'ArrowLeft') point.x = Math.max(0, point.x - step)
      if (event.key === 'ArrowRight') point.x = Math.min(1, point.x + step)
      if (event.key === 'ArrowUp') point.y = Math.max(0, point.y - step)
      if (event.key === 'ArrowDown') point.y = Math.min(1, point.y + step)
      if (keyboardCursor.current) {
        keyboardCursor.current.style.left = `${point.x * 100}%`
        keyboardCursor.current.style.top = `${point.y * 100}%`
      }
      if (strokeSource.current === 'keyboard') move({ ...point })
    },
    onBlur: () => {
      if (strokeSource.current === 'keyboard') end()
    },
  }

  return {
    active,
    strokes,
    canvasProps,
    keyboardCursor,
    undo,
    redo,
    exportPng,
    exportSnapshot,
    stampText,
    save,
    clear: () => {
      end(true)
      push(() => [])
    },
  }
}

interface Props {
  preferences: Preferences
  setPreferences: (patch: Partial<Preferences>) => void
  history: CanvasHistory
  setHistory: React.Dispatch<React.SetStateAction<CanvasHistory>>
  confirm: (title: string, action: () => void) => void
  notify: (message: string) => void
  onOpenAr?: () => void
}

export function DrawingPanel({ preferences, setPreferences, history, setHistory, confirm, notify, onOpenAr }: Props) {
  const { active, strokes, canvasProps, keyboardCursor, undo, redo, exportPng, save, clear } = useDrawingCanvas({
    preferences,
    history,
    setHistory,
    notify,
  })
  const [showShapes, setShowShapes] = useState(false)
  const shapesWrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!showShapes) return
    const onPointerDown = (event: PointerEvent) => {
      if (!shapesWrapRef.current?.contains(event.target as Node)) setShowShapes(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowShapes(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [showShapes])

  return (
    <section className="panel drawing-panel" aria-labelledby="drawing-title">
      <div className="panel-heading">
        <div className="panel-title">
          <span className="panel-icon cyan">
            <PenLine />
          </span>
          <div>
            <h2 id="drawing-title">Drawing Canvas</h2>
            <span className="panel-subtitle">(Air Drawing)</span>
          </div>
        </div>
        <div className="drawing-heading-actions">
          {onOpenAr && (
            <button
              type="button"
              className="subtle-button ar-launch-chip"
              title="Open fullscreen transparent AR webcam canvas"
              onClick={onOpenAr}
            >
              <Layers /> AR Canvas
            </button>
          )}
          {preferences.mode === 'drawing' ? (
            <span className="drawing-mode-tag">
              <i />
              Drawing Mode
            </span>
          ) : (
            strokes.length === 1 && strokes[0].neon && <span className="drawing-mode-tag">Sample Stroke</span>
          )}
        </div>
      </div>
      <div className="drawing-tools">
        <div className="brushes" aria-label="Drawing tools">
          {brushes.map(({ tool, label, icon: Icon }) => (
            <button
              key={tool}
              type="button"
              className={`icon-button tool-button ${preferences.tool === tool ? 'selected-tool' : ''}`}
              aria-label={label}
              title={label}
              aria-pressed={preferences.tool === tool}
              onClick={() => {
                setPreferences({ tool })
                setShowShapes(false)
              }}
            >
              <Icon />
            </button>
          ))}
          <div className="shapes-wrap" ref={shapesWrapRef}>
            <button
              type="button"
              className={`icon-button tool-button ${shapes.includes(preferences.tool) || showShapes ? 'selected-tool' : ''}`}
              aria-label="Shapes"
              title="Shapes"
              aria-expanded={showShapes}
              onClick={() => setShowShapes(!showShapes)}
            >
              <Square />
            </button>
            {showShapes && (
              <div className="shape-options">
                {shapeTools.map(({ tool, label, icon: Icon }) => (
                  <button
                    key={tool}
                    type="button"
                    className={`subtle-button ${preferences.tool === tool ? 'selected-tool' : ''}`}
                    aria-pressed={preferences.tool === tool}
                    onClick={() => {
                      setPreferences({ tool })
                      setShowShapes(false)
                    }}
                  >
                    <Icon />
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="artboard">
        {!active && !strokes.length && (
          <div className="artboard-placeholder" aria-hidden="true">
            <PenLine />
            <strong>Make your mark</strong>
            <span>
              {preferences.mode === 'drawing'
                ? 'Pinch and drag to draw'
                : 'Draw with your mouse or switch to Drawing mode'}
            </span>
          </div>
        )}
        <canvas {...canvasProps} />
        <span className="canvas-keyboard-cursor" ref={keyboardCursor} aria-hidden="true" />
        <span className="board-corner top-left" />
        <span className="board-corner top-right" />
        <span className="board-corner bottom-left" />
        <span className="board-corner bottom-right" />
      </div>
      <div className="drawing-actions">
        <div className="history-tools">
          <button
            type="button"
            className="icon-button"
            title="Undo"
            aria-label="Undo"
            disabled={history.index === 0}
            onClick={undo}
          >
            <Undo2 />
          </button>
          <button
            type="button"
            className="icon-button"
            title="Redo"
            aria-label="Redo"
            disabled={history.index === history.entries.length - 1}
            onClick={redo}
          >
            <Redo2 />
          </button>
          <button
            type="button"
            className="icon-button"
            title="Save drawing"
            aria-label="Save drawing"
            onClick={save}
          >
            <Save />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={exportPng}
            title="Export PNG"
            aria-label="Export PNG"
          >
            <Download />
          </button>
        </div>
        <button
          type="button"
          id="clear-canvas"
          className="subtle-button danger-hover"
          disabled={!strokes.length}
          onClick={() => confirm('Clear the canvas?', clear)}
        >
          <Trash2 /> Clear Canvas
        </button>
      </div>
    </section>
  )
}

export function BrushSettings({ preferences, setPreferences }: Pick<Props, 'preferences' | 'setPreferences'>) {
  const isEraser = preferences.tool === 'eraser'
  const currentWidth = isEraser ? preferences.eraserWidth : preferences.width
  const maxWidth = isEraser ? 48 : 28
  const minWidth = isEraser ? 2 : 1
  const setThickness = (value: number) =>
    setPreferences(isEraser ? { eraserWidth: value } : { width: value })

  return (
    <section className="panel brush-panel" aria-labelledby="brush-title">
      <div className="panel-heading">
        <div className="panel-title">
          <span className="panel-icon cyan">
            <PenLine />
          </span>
          <h2 id="brush-title">Pen &amp; Brush Settings</h2>
        </div>
      </div>
      <div className="brush-body">
        <div className="brush-label">
          <label htmlFor="brush-thickness">{isEraser ? 'Eraser Thickness' : 'Brush Thickness'}</label>
          <span>{currentWidth} px</span>
        </div>
        <div className="brush-size">
          <button
            type="button"
            className="icon-button tool-button"
            title="Thinner brush"
            aria-label="Thinner brush"
            disabled={currentWidth <= minWidth}
            onClick={() => setThickness(currentWidth - 1)}
          >
            <Minus />
          </button>
          <input
            id="brush-thickness"
            type="range"
            min={minWidth}
            max={maxWidth}
            value={currentWidth}
            onChange={(event) => setThickness(+event.target.value)}
          />
          <button
            type="button"
            className="icon-button tool-button"
            title="Thicker brush"
            aria-label="Thicker brush"
            disabled={currentWidth >= maxWidth}
            onClick={() => setThickness(currentWidth + 1)}
          >
            <Plus />
          </button>
        </div>
        <div className="brush-label color-label">Pen Color</div>
        <div className="swatches" aria-label="Drawing colors">
          {colors.map(([label, color]) => (
            <button
              key={color}
              type="button"
              className={color === preferences.color ? 'active-swatch' : ''}
              style={{ '--swatch': color } as React.CSSProperties}
              title={label}
              aria-label={`${label} pen color`}
              aria-pressed={color === preferences.color}
              onClick={() => setPreferences({ color })}
            />
          ))}
          <label className="custom-color-swatch" title="Custom color" aria-label="Custom color">
            <input
              type="color"
              value={preferences.color}
              aria-label="Custom pen color picker"
              onChange={(event) => setPreferences({ color: event.target.value })}
            />
          </label>
        </div>
      </div>
    </section>
  )
}
