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

const key: Target = { id: 'a', kind: 'key' }
const otherKey: Target = { id: 's', kind: 'key' }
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

function runner(target = (_: Point): Target | null => key, patch: Partial<GestureOptions> = {}) {
  const engine = new GestureEngine()
  const run = (time: number, hand: Landmark[] | null = landmarks()) =>
    engine.update(hand, time, { ...defaults, ...patch, bounds }, target)
  const settle = (at = 0) => [0, 50, 110, 150].forEach((time) => run(at + time))
  return { run, settle }
}

describe('landmark geometry', () => {
  it('normalizes pinch size across distance and supports camera aspect', () => {
    expect(pinchRatio(landmarks({ ratio: 0.2, scale: 0.8 }))).toBeCloseTo(0.2)
    expect(pinchRatio(landmarks({ ratio: 0.2, scale: 1.4 }))).toBeCloseTo(0.2)
    expect(pinchRatio(landmarks({ ratio: 0.2 }), 4 / 3)).toBeGreaterThan(0.2)
  })
  it('distinguishes pointing, two fingers, an open palm and a pinch', () => {
    for (const pose of ['point', 'two', 'palm'] as const) expect(handPose(landmarks({ pose }), false)).toBe(pose)
    expect(handPose(landmarks({ ratio: 0.1 }), true)).toBe('pinch')
    expect(handPose(landmarks({ pose: 'fist' }), true)).toBe('fist')
  })
  it('smooths jitter and responds faster to deliberate motion', () => {
    const small = new OneEuroFilter(),
      large = new OneEuroFilter()
    small.update({ x: 0.1, y: 0.5 }, 0, 55)
    large.update({ x: 0.1, y: 0.5 }, 0, 55)
    const jitter = small.update({ x: 0.11, y: 0.5 }, 33, 55).x - 0.1
    const motion = large.update({ x: 0.8, y: 0.5 }, 33, 55).x - 0.1
    expect(jitter).toBeLessThan(0.008)
    expect(motion / 0.7).toBeGreaterThan(jitter / 0.01)
  })
})

describe('gesture state transitions', () => {
  it('clicks once on release and applies hysteresis during a held pinch', () => {
    const { run, settle } = runner()
    settle()
    expect(run(160, landmarks({ ratio: 0.2 })).actions).toEqual([])
    expect(run(220, landmarks({ ratio: 0.38 })).pose).toBe('pinch')
    expect(run(330, landmarks({ ratio: 0.22 })).actions).toEqual([])
    expect(run(350).actions).toEqual([])
    expect(run(380, landmarks({ ratio: 0.38 })).actions).toEqual([])
    expect(run(420).actions).toEqual([])
    expect(run(450).actions).toEqual([expect.objectContaining({ type: 'click', target: key })])
    expect(run(480).actions).toEqual([])
  })
  it('blocks quick pinches, initial closed hands and clicks before a stable hover', () => {
    const initial = runner()
    expect(initial.run(0, landmarks({ ratio: 0.2 })).actions).toEqual([])
    expect(initial.run(160).actions).toEqual([])
    const unstable = runner()
    unstable.run(0)
    unstable.run(40, landmarks({ ratio: 0.2 }))
    expect(unstable.run(150).actions).toEqual([])
    const quick = runner()
    quick.settle()
    quick.run(155, landmarks({ ratio: 0.2 }))
    expect(quick.run(240).actions).toEqual([])
    expect(quick.run(275).actions).toEqual([])
    const drawing = runner(() => canvas, { mode: 'drawing' })
    drawing.settle()
    expect(drawing.run(160, landmarks({ ratio: 0.2 })).actions).toEqual([])
    expect(drawing.run(200).actions).toEqual([])
  })
  it('holds the settled target instead of retargeting a pinch near a key boundary', () => {
    const { run, settle } = runner((point) => (point.x > 0.512 ? otherKey : key))
    settle()
    run(180, landmarks({ ratio: 0.2, x: 0.54 }))
    run(240, landmarks({ ratio: 0.2, x: 0.54 }))
    expect(run(280, landmarks({ x: 0.54 })).actions).toEqual([])
    expect(run(310, landmarks({ x: 0.54 })).actions).toEqual([
      expect.objectContaining({ type: 'click', target: key }),
    ])
  })
  it('rejects a pinch that moves far from its settled key before it closes', () => {
    const { run, settle } = runner()
    settle()
    run(175, landmarks({ ratio: 0.2, x: 0.83 }))
    run(205, landmarks({ ratio: 0.2, x: 0.83 }))
    expect(run(250, landmarks({ x: 0.83 })).actions).toEqual([])
    expect(run(280, landmarks({ x: 0.83 })).actions).toEqual([])
  })
  it('gives a compact pinch priority over fist clearing in Typing mode', () => {
    const { run, settle } = runner()
    settle()
    const compact = landmarks({ pose: 'fist', yOffset: -0.275 })
    expect(run(175, compact).pose).toBe('pinch')
    run(210, compact)
    expect(run(250).actions).toEqual([])
    expect(run(280).actions).toEqual([expect.objectContaining({ type: 'click', target: key })])
  })
  it('cancels a click when the hand leaves or moves too far', () => {
    const lost = runner()
    lost.settle()
    lost.run(170, landmarks({ ratio: 0.2 }))
    lost.run(200, null)
    expect(lost.run(270).actions).toEqual([])
    const moved = runner()
    moved.settle()
    moved.run(170, landmarks({ ratio: 0.2 }))
    moved.run(240, landmarks({ ratio: 0.2, x: 0.83 }))
    expect(moved.run(320, landmarks({ x: 0.83 })).actions).toEqual([])
  })
  it('debounces rapid successful-looking pinch cycles', () => {
    const { run, settle } = runner()
    settle()
    run(160, landmarks({ ratio: 0.2 }))
    run(190, landmarks({ ratio: 0.2 }))
    expect(run(230).actions).toEqual([])
    expect(run(260).actions[0]?.type).toBe('click')
    run(275)
    run(390)
    run(400, landmarks({ ratio: 0.2 }))
    run(430, landmarks({ ratio: 0.2 }))
    expect(run(460).actions).toEqual([])
    expect(run(490).actions).toEqual([])
    run(510)
    run(580, landmarks({ ratio: 0.2 }))
    run(610, landmarks({ ratio: 0.2 }))
    expect(run(650).actions).toEqual([])
    expect(run(680).actions[0]?.type).toBe('click')
  })
  it('draws by holding a pinch and cancels an unfinished stroke on hand loss', () => {
    const { run, settle } = runner(() => canvas, { mode: 'drawing' })
    settle()
    expect(run(175, landmarks({ ratio: 0.2 })).actions).toEqual([])
    expect(run(205, landmarks({ ratio: 0.2 })).actions.map((action) => action.type)).toEqual([
      'dragstart',
      'dragmove',
    ])
    expect(run(230, landmarks({ ratio: 0.2, x: 0.65 })).actions[0]?.type).toBe('dragmove')
    expect(run(260).actions).toEqual([])
    expect(run(290).actions[0]?.type).toBe('dragend')
    settle(350)
    run(530, landmarks({ ratio: 0.2 }))
    run(560, landmarks({ ratio: 0.2 }))
    expect(run(590, null).actions[0]?.type).toBe('cancel')
  })
  it('anchors a stroke before pinch closure and finishes at the last held position', () => {
    const { run, settle } = runner(() => canvas, { mode: 'drawing' })
    settle()
    run(175, landmarks({ ratio: 0.2, x: 0.53 }))
    const started = run(205, landmarks({ ratio: 0.2, x: 0.53 }))
    expect(started.actions[0]).toMatchObject({
      type: 'dragstart',
      target: canvas,
      point: { x: 0.5, y: expect.closeTo(0.315) },
    })
    const held = run(225, landmarks({ ratio: 0.2, x: 0.62 }))
    run(270, landmarks({ x: 0.82 }))
    const released = run(300, landmarks({ x: 0.82 }))
    expect(released.actions).toEqual([{ ...held.actions[0], type: 'dragend' }])
  })
  it('disables drawing pinches outside Drawing mode', () => {
    const { run, settle } = runner(() => canvas, { mode: 'typing' })
    settle()
    expect(run(175, landmarks({ ratio: 0.2 })).actions).toEqual([])
    expect(run(260).actions).toEqual([])
  })
  it('pauses after a held palm and resumes after a steady index point', () => {
    const { run, settle } = runner()
    settle()
    run(170, landmarks({ pose: 'palm' }))
    expect(run(370, landmarks({ pose: 'palm' })).paused).toBe(true)
    expect(run(385, landmarks({ ratio: 0.2 })).target).toBeNull()
    expect(run(430).paused).toBe(true)
    expect(run(600).paused).toBe(false)
  })
  it('fires one mode change per held two-finger gesture', () => {
    const { run } = runner()
    const two = landmarks({ pose: 'two' })
    for (const time of [0, 150, 300, 450]) expect(run(time, two).actions).toEqual([])
    expect(run(560, two).actions).toEqual([{ type: 'mode' }])
    expect(run(700, two).actions).toEqual([])
  })
  it('requests a single clear after a steady point and a deliberate fist hold', () => {
    const { run, settle } = runner(() => canvas, { mode: 'drawing', allowClear: true })
    settle()
    const fist = landmarks({ pose: 'fist' })
    for (const time of [180, 350, 520, 690, 860]) expect(run(time, fist).actions).toEqual([])
    expect(run(1020, fist)).toMatchObject({ actions: [], progress: 840 / 850 })
    expect(run(1050, fist).actions).toEqual([{ type: 'request-clear' }])
    expect(run(1210, fist).actions).toEqual([])
  })
  it('ignores fists outside Drawing mode, with a modal open, and after hand loss until a new point', () => {
    const fist = landmarks({ pose: 'fist' })
    for (const settings of [
      { mode: 'control', allowClear: true },
      { mode: 'drawing', allowClear: false },
    ] as const) {
      const { run, settle } = runner(() => canvas, settings)
      settle()
      for (const time of [180, 350, 520, 690, 860, 1050]) expect(run(time, fist).actions).toEqual([])
    }
    const { run, settle } = runner(() => canvas, { mode: 'drawing', allowClear: true })
    settle()
    run(175, null)
    for (const time of [180, 350, 520, 690, 860, 1050]) expect(run(time, fist).actions).toEqual([])
  })
  it('keeps a locked drawing pinch active even when a compact pose resembles a fist', () => {
    const { run, settle } = runner(() => canvas, { mode: 'drawing', allowClear: true })
    settle()
    run(175, landmarks({ ratio: 0.2 }))
    const start = run(205, landmarks({ ratio: 0.2 }))
    expect(start.actions[0]?.type).toBe('dragstart')
    const fist = landmarks({ pose: 'fist' })
    const continued = [280, 455, 630, 805, 980, 1155].flatMap((time) => run(time, fist).actions)
    expect(continued.map(({ type }) => type)).toEqual(Array(6).fill('dragmove'))
    expect(run(1190).actions).toEqual([])
    expect(run(1220).actions[0]?.type).toBe('dragend')
  })
  it('keeps a settled cursor still through small alternating fingertip noise', () => {
    const { run, settle } = runner()
    settle()
    for (let i = 0; i < 12; i++) {
      const sample = run(180 + 33 * i, landmarks({ x: i % 2 ? 0.503 : 0.497 }))
      expect(sample.point?.x).toBeCloseTo(0.5, 4)
      expect(sample.target).toBe(key)
    }
    expect(run(600, landmarks({ x: 0.64 })).point!.x).toBeGreaterThan(0.54)
  })
  it('reports fast directional swipes only in Control mode', () => {
    for (const mode of ['control', 'typing'] as const) {
      const { run } = runner(() => null, { mode })
      run(0, landmarks({ x: 0.15 }))
      run(45, landmarks({ x: 0.29 }))
      run(90, landmarks({ x: 0.49 }))
      const results = [run(135, landmarks({ x: 0.66 })), run(175, landmarks({ x: 0.8 }))].flatMap(
        (result) => result.actions,
      )
      expect(results).toEqual(
        mode === 'control' ? [expect.objectContaining({ type: 'swipe', direction: 'right' })] : [],
      )
    }
  })
  it('supports unmirrored cameras and 1:1 AR fingertip mapping', () => {
    const { run } = runner(() => key, {
      mirror: false,
      arFrame: { viewportWidth: 1600, viewportHeight: 900, fit: 'cover', direct: true },
      aspect: 4 / 3,
    })
    const frame = run(0, landmarks({ x: 0.25 }))
    expect(frame.point?.x).toBeCloseTo(0.75, 2)
    expect(frame.point?.y).toBeCloseTo(0.24, 1)
  })
  it('holds settled targets during pre-pinch thumb closure before threshold crossing', () => {
    const { run, settle } = runner((point) => (point.x > 0.512 ? otherKey : key))
    settle()
    const nearBoundaryClosing = run(170, landmarks({ ratio: 0.36, x: 0.54 }))
    expect(nearBoundaryClosing.target).toBe(key)
    run(185, landmarks({ ratio: 0.2, x: 0.54 }))
    run(220, landmarks({ ratio: 0.2, x: 0.54 }))
    run(260, landmarks({ ratio: 0.8, x: 0.54 }))
    expect(run(300, landmarks({ ratio: 0.8, x: 0.54 })).actions).toEqual([
      expect.objectContaining({ type: 'click', target: key }),
    ])
  })
  it('pauses and resumes via open palm hold-and-release and supports horizontal swipe in drawing mode', () => {
    const { run, settle } = runner(() => key, { mode: 'drawing' })
    settle()
    run(170, landmarks({ pose: 'palm' }))
    expect(run(370, landmarks({ pose: 'palm' })).paused).toBe(true)
    expect(run(410, landmarks({ pose: 'neutral' as never })).paused).toBe(true)
    run(450, landmarks({ pose: 'palm' }))
    expect(run(660, landmarks({ pose: 'palm' })).paused).toBe(true)
    expect(run(700, landmarks({ pose: 'neutral' as never })).paused).toBe(false)

    run(1100, landmarks({ x: 0.8 }))
    run(1150, landmarks({ x: 0.55 }))
    const swiped = run(1210, landmarks({ x: 0.25 }))
    expect(swiped.actions).toEqual([expect.objectContaining({ type: 'swipe', direction: 'left' })])
  })
})
