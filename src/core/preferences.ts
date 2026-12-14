export type Mode = 'typing' | 'drawing' | 'control'
export type Tool =
  | 'pen'
  | 'pencil'
  | 'marker'
  | 'highlighter'
  | 'eraser'
  | 'rainbow'
  | 'line'
  | 'rectangle'
  | 'ellipse'
  | 'triangle'
export type Bounds = { left: number; right: number; top: number; bottom: number }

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
  cameraId: string
  bounds: Bounds
  pinch: number
  pinchRelease: number | null
  tool: Tool
  color: string
  width: number
}

export const modes: Mode[] = ['typing', 'drawing', 'control']
export const defaultBounds: Bounds = { left: 0.18, right: 0.82, top: 0.13, bottom: 0.86 }
export const defaults: Preferences = {
  mode: 'typing',
  hand: 'Any',
  sensitivity: 55,
  debounce: 170,
  hoverDelay: 105,
  sounds: false,
  autocorrect: false,
  predictive: true,
  skeleton: true,
  cameraId: '',
  bounds: defaultBounds,
  pinch: 0.31,
  pinchRelease: null,
  tool: 'pen',
  color: '#ffed1a',
  width: 6,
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

export function readPreferences(): Preferences {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem('airscribe.preferences.v1') ?? '{}') }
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
