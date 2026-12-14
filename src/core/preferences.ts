export type Mode = 'typing' | 'drawing' | 'control'
export type Tool =
  | 'pen'
  | 'pencil'
  | 'marker'
  | 'highlighter'
  | 'neon'
  | 'eraser'
  | 'rainbow'
  | 'line'
  | 'rectangle'
  | 'ellipse'
  | 'triangle'
  | 'arrow'
export type Bounds = { left: number; right: number; top: number; bottom: number }
export type AccuracySummary = { correct: number; total: number; rate: number; testedAt: number }
export type HudTheme = 'dark' | 'light'
export type TwoFingerAction = 'toggle-draw-type' | 'cycle-all' | 'off'
export type SwipeAction = 'undo-redo' | 'navigate' | 'off'

export interface Preferences {
  mode: Mode
  hand: 'Any' | 'Left' | 'Right'
  sensitivity: number
  debounce: number
  hoverDelay: number
  sounds: boolean
  autocorrect: boolean
  predictive: boolean
  skeleton: boolean
  mirror: boolean
  arDirectMapping: boolean
  arFit: 'cover' | 'contain'
  theme: HudTheme
  toolbarOpacity: number
  keyboardScale: number
  keyboardOpacity: number
  accessibility: boolean
  twoFingerAction: TwoFingerAction
  swipeAction: SwipeAction
  palmPauseEnabled: boolean
  fistClearEnabled: boolean
  cameraId: string
  bounds: Bounds
  pinch: number
  pinchRelease: number | null
  tool: Tool
  color: string
  width: number
  eraserWidth: number
  lastAccuracy: AccuracySummary | null
}

export const modes: Mode[] = ['typing', 'drawing', 'control']
export const defaultBounds: Bounds = { left: 0.18, right: 0.82, top: 0.13, bottom: 0.86 }
export const defaults: Preferences = {
  mode: 'drawing',
  hand: 'Any',
  sensitivity: 55,
  debounce: 170,
  hoverDelay: 105,
  sounds: false,
  autocorrect: false,
  predictive: true,
  skeleton: true,
  mirror: true,
  arDirectMapping: true,
  arFit: 'cover',
  theme: 'dark',
  toolbarOpacity: 0.62,
  keyboardScale: 100,
  keyboardOpacity: 0.66,
  accessibility: false,
  twoFingerAction: 'toggle-draw-type',
  swipeAction: 'undo-redo',
  palmPauseEnabled: true,
  fistClearEnabled: true,
  cameraId: '',
  bounds: defaultBounds,
  pinch: 0.31,
  pinchRelease: null,
  tool: 'pen',
  color: '#28e2fc',
  width: 6,
  eraserWidth: 16,
  lastAccuracy: null,
}

export const presets = [
  {
    name: 'Balanced',
    description: 'A steady baseline for typing, drawing and navigation.',
    sensitivity: 55,
    debounce: 170,
    hoverDelay: 105,
  },
  {
    name: 'Precision',
    description: 'More time to settle on a key before selecting it.',
    sensitivity: 37,
    debounce: 240,
    hoverDelay: 155,
  },
  {
    name: 'Expressive',
    description: 'A more responsive cursor for quick sketching.',
    sensitivity: 78,
    debounce: 115,
    hoverDelay: 75,
  },
] as const

function clamp(value: number, min: number, max: number, fallback: number) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback
}

function sanitizeBounds(bounds: Partial<Bounds> | undefined): Bounds {
  if (!bounds) return { ...defaultBounds }
  const left = clamp(Number(bounds.left), 0, 0.85, defaultBounds.left)
  const top = clamp(Number(bounds.top), 0, 0.85, defaultBounds.top)
  const right = clamp(Number(bounds.right), left + 0.12, 1, Math.max(left + 0.12, defaultBounds.right))
  const bottom = clamp(Number(bounds.bottom), top + 0.12, 1, Math.max(top + 0.12, defaultBounds.bottom))
  return { left, right, top, bottom }
}

export function readPreferences(): Preferences {
  try {
    const parsed = JSON.parse(localStorage.getItem('airscribe.preferences.v1') ?? '{}') as Partial<Preferences>
    const merged = { ...defaults, ...parsed }
    merged.bounds = sanitizeBounds(parsed.bounds)
    merged.pinch = clamp(Number(merged.pinch), 0.12, 0.55, defaults.pinch)
    merged.pinchRelease =
      merged.pinchRelease === null || merged.pinchRelease === undefined
        ? null
        : clamp(Number(merged.pinchRelease), merged.pinch + 0.04, 0.78, merged.pinch + 0.13)
    merged.toolbarOpacity = clamp(Number(merged.toolbarOpacity), 0.2, 0.95, defaults.toolbarOpacity)
    merged.keyboardOpacity = clamp(Number(merged.keyboardOpacity), 0.2, 0.95, defaults.keyboardOpacity)
    merged.keyboardScale = clamp(Number(merged.keyboardScale), 75, 115, defaults.keyboardScale)
    merged.eraserWidth = clamp(Number(merged.eraserWidth), 2, 48, defaults.eraserWidth)
    return merged
  } catch {
    return { ...defaults }
  }
}

export function savePreferences(preferences: Preferences) {
  try {
    localStorage.setItem('airscribe.preferences.v1', JSON.stringify(preferences))
  } catch {
    /* Session controls still work when storage is unavailable. */
  }
}
