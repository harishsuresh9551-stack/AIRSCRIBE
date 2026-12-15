import { describe, expect, it } from 'vitest'
import {
  GestureEngine,
  OneEuroFilter,
  handPose,
  pinchRatio,
  type GestureOptions,
  type Landmark,
  type Point,
  type Target,
} from './gestures'
import { defaults } from './preferences'

const button: Target = { id: 'tool', kind: 'button' }
const otherButton: Target = { id: 'color', kind: 'button' }
const canvas: Target = { id: 'canvas', kind: 'canvas' }
const bounds = { left: 0, right: 1, top: 0, bottom: 1 }

function landmarks({
  pose = 'point',
  ratio,
  x = 0.5,
  yOffset = 0,
  scale = 1,
}: {
  pose?: 'point' | 'two' | 'palm' | 'fist'
  ratio?: number
  x?: number
  yOffset?: number
  scale?: number
} = {}): Landmark[] {
  const hand: Landmark[] = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }))
  hand[0] = { x: 0.5, y: 0.83, z: 0 }
  const bases = [0.42, 0.52, 0.61, 0.69]
  bases.forEach((base, index) => {
    const start = 5 + index * 4
    const extended = pose !== 'fist' && (index === 0 || pose === 'palm' || (index === 1 && pose === 'two'))
    for (let joint = 0; joint < 4; joint++)
      hand[start + joint] = { x: base, y: extended ? 0.57 - joint * 0.085 : [0.57, 0.49, 0.54, 0.59][joint], z: 0 }
  })
  const palm = (Math.hypot(0.02, 0.26) + 0.27) / 2
  hand[4] = { ...hand[8], x: hand[8].x + (ratio ?? 0.85) * palm }
  if (pose === 'fist') hand[4] = { x: 0.46, y: 0.56, z: 0 }
  return hand.map((point) => ({
    x: 1 - x + (point.x - hand[8].x) * scale,
    y: 0.5 + (point.y - 0.5) * scale + yOffset,
    z: point.z,
  }))
}

function runner(target = (_: Point): Target | null => button, patch: Partial<GestureOptions> = {}) {
  const engine = new GestureEngine()
  const run = (time: number, hand: Landmark[] | null = landmarks()) =>
    engine.update(hand, time, { ...defaults, ...patch, bounds }, target)
  const settle = (at = 0) => [0, 30, 65].forEach((time) => run(at + time))
  return { run, settle }
}

describe('landmark geometry', () => {
  it('normalizes pinch size across distance and supports camera aspect', () => {
    expect(pinchRatio(landmarks({ ratio: 0.2, scale: 0.8 }))).toBeCloseTo(0.2)
    expect(pinchRatio(landmarks({ ratio: 0.2, scale: 1.4 }))).toBeCloseTo(0.2)
    expect(pinchRatio(landmarks({ ratio: 0.2 }), 4 / 3)).toBeGreaterThan(0.2)
  })
  it('distinguishes one finger, two fingers, full open palm, fist, and pinch', () => {
    for (const pose of ['point', 'two', 'palm'] as const) expect(handPose(landmarks({ pose }), false)).toBe(pose)
    expect(handPose(landmarks({ ratio: 0.1 }), true)).toBe('pinch')
    expect(handPose(landmarks({ pose: 'fist' }), true)).toBe('fist')
    expect(handPose(landmarks({ pose: 'palm', ratio: 0.1 }), true)).toBe('palm')
  })
  it('smooths tiny jitter while responding rapidly to deliberate motion', () => {
    const small = new OneEuroFilter(),
      large = new OneEuroFilter()
    small.update({ x: 0.1, y: 0.5 }, 0, 75)
    large.update({ x: 0.1, y: 0.5 }, 0, 75)
    const jitter = small.update({ x: 0.105, y: 0.5 }, 20, 75).x - 0.1
    const motion = large.update({ x: 0.8, y: 0.5 }, 20, 75).x - 0.1
    expect(jitter).toBeLessThan(0.005)
    expect(motion / 0.7).toBeGreaterThan(0.6)
  })
})

describe('instant air writing and full-hand erasing', () => {
  it('writes immediately on one finger without waiting for pinch or hover delay', () => {
    const { run } = runner(() => canvas, { mode: 'drawing' })
    const first = run(0, landmarks({ pose: 'point', x: 0.4 }))
    expect(first.pose).toBe('writing')
    expect(first.actions.map((a) => a.type)).toEqual(['dragstart', 'dragmove'])
    const moved = run(20, landmarks({ pose: 'point', x: 0.58 }))
    expect(moved.actions.map((a) => a.type)).toEqual(['dragmove'])
    const lifted = run(40, landmarks({ pose: 'two', x: 0.58 }))
    expect(lifted.pose).toBe('two')
    expect(lifted.actions.map((a) => a.type)).toEqual(['dragend'])
  })

  it('activates live palm eraser on full hand and returns cleanly to writing on one finger', () => {
    const { run } = runner(() => canvas, { mode: 'drawing' })
    const startWrite = run(0, landmarks({ pose: 'point', x: 0.35 }))
    expect(startWrite.actions.map((a) => a.type)).toEqual(['dragstart', 'dragmove'])

    const switchToPalm = run(25, landmarks({ pose: 'palm', x: 0.45 }))
    expect(switchToPalm.pose).toBe('eraser')
    expect(switchToPalm.actions.map((a) => a.type)).toEqual(['dragend', 'erasestart', 'erasemove'])

    const eraseMove = run(50, landmarks({ pose: 'palm', x: 0.6 }))
    expect(eraseMove.actions.map((a) => a.type)).toEqual(['erasemove'])

    const backToWrite = run(350, landmarks({ pose: 'point', x: 0.6 }))
    expect(backToWrite.pose).toBe('writing')
    expect(backToWrite.actions.map((a) => a.type)).toEqual(['eraseend', 'dragstart', 'dragmove'])
  })

  it('ends an active stroke cleanly on hand loss without leaving stuck drags', () => {
    const { run } = runner(() => canvas, { mode: 'drawing' })
    run(0, landmarks({ pose: 'point', x: 0.4 }))
    const lost = run(25, null)
    expect(lost.actions.map((a) => a.type)).toEqual(['dragend'])
    expect(lost.point).toBeNull()
  })

  it('keeps two-finger hover pen-up on canvas and does not draw on pinch alone', () => {
    const { run } = runner(() => canvas, { mode: 'drawing' })
    expect(run(0, landmarks({ pose: 'two', x: 0.4 })).actions).toEqual([])
    expect(run(25, landmarks({ ratio: 0.2, x: 0.4 })).actions).toEqual([])
  })
})

describe('UI control clicks, mode switching, clear fist, and swipes', () => {
  it('clicks UI buttons rapidly on pinch release and applies hysteresis', () => {
    const { run, settle } = runner()
    settle()
    expect(run(75, landmarks({ ratio: 0.2 })).actions).toEqual([])
    expect(run(95, landmarks({ ratio: 0.38 })).pose).toBe('pinch')
    expect(run(120, landmarks({ ratio: 0.22 })).actions).toEqual([])
    expect(run(140).actions).toEqual([])
    expect(run(160).actions).toEqual([expect.objectContaining({ type: 'click', target: button })])
    expect(run(185).actions).toEqual([])
  })

  it('supports hovering a button with two fingers and locking target during pre-pinch closure', () => {
    const { run } = runner((point) => (point.x > 0.512 ? otherButton : button))
    run(0, landmarks({ pose: 'two', x: 0.5 }))
    run(55, landmarks({ pose: 'two', x: 0.5 }))
    const closing = run(70, landmarks({ ratio: 0.36, x: 0.54 }))
    expect(closing.target).toBe(button)
    run(85, landmarks({ ratio: 0.2, x: 0.54 }))
    run(115, landmarks({ ratio: 0.2, x: 0.54 }))
    run(140, landmarks({ ratio: 0.85, x: 0.54 }))
    expect(run(165, landmarks({ ratio: 0.85, x: 0.54 })).actions).toEqual([
      expect.objectContaining({ type: 'click', target: button }),
    ])
  })

  it('debounces rapid duplicate clicks on buttons', () => {
    const { run, settle } = runner()
    settle()
    run(75, landmarks({ ratio: 0.2 }))
    run(95, landmarks({ ratio: 0.2 }))
    run(115)
    expect(run(135).actions[0]?.type).toBe('click')
    run(150)
    run(200)
    run(215, landmarks({ ratio: 0.2 }))
    expect(run(245).actions).toEqual([])
    run(270)
    run(330)
    run(345, landmarks({ ratio: 0.2 }))
    run(365, landmarks({ ratio: 0.2 }))
    run(395)
    expect(run(415).actions[0]?.type).toBe('click')
  })

  it('fires one mode toggle on held two-finger pose', () => {
    const { run } = runner()
    const two = landmarks({ pose: 'two' })
    for (const time of [0, 150, 300, 420]) expect(run(time, two).actions).toEqual([])
    expect(run(470, two).actions).toEqual([{ type: 'mode' }])
    expect(run(600, two).actions).toEqual([])
  })

  it('triggers two-finger horizontal swipe for undo/redo in drawing mode', () => {
    const { run } = runner(() => canvas, { mode: 'drawing' })
    run(0, landmarks({ pose: 'two', x: 0.8 }))
    run(60, landmarks({ pose: 'two', x: 0.55 }))
    const swiped = run(120, landmarks({ pose: 'two', x: 0.25 }))
    expect(swiped.actions).toEqual([expect.objectContaining({ type: 'swipe', direction: 'left' })])
  })

  it('requests clear confirmation after steady point/hover and deliberate fist hold', () => {
    const { run } = runner(() => canvas, { mode: 'drawing', allowClear: true })
    run(0, landmarks({ pose: 'two' }))
    run(90, landmarks({ pose: 'two' }))
    const fist = landmarks({ pose: 'fist' })
    for (const time of [120, 350, 600, 850]) expect(run(time, fist).actions).toEqual([])
    expect(run(1000, fist).actions).toEqual([{ type: 'request-clear' }])
    expect(run(1150, fist).actions).toEqual([])
  })

  it('supports unmirrored cameras and 1:1 AR fingertip mapping', () => {
    const { run } = runner(() => button, {
      mirror: false,
      arFrame: { viewportWidth: 1600, viewportHeight: 900, fit: 'cover', direct: true },
      aspect: 4 / 3,
    })
    const frame = run(0, landmarks({ x: 0.25 }))
    expect(frame.point?.x).toBeCloseTo(0.75, 2)
    expect(frame.point?.y).toBeCloseTo(0.24, 1)
  })
})
