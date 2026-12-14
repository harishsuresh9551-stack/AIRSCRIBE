import type { Bounds, Mode } from './preferences'

export type Point = { x: number; y: number }
export type Landmark = Point & { z: number }
export type Pose = 'point' | 'pinch' | 'palm' | 'two' | 'fist' | 'neutral'
export type Target = { id: string; kind: 'button' | 'key' | 'canvas' | 'range' }
export type GestureAction =
  | { type: 'click' | 'dragstart' | 'dragmove' | 'dragend' | 'cancel'; target: Target; point: Point }
  | { type: 'mode' }
  | { type: 'request-clear' }
  | { type: 'swipe'; direction: 'left' | 'right' | 'up' | 'down'; point: Point }

export interface ArFrameOptions {
  viewportWidth: number
  viewportHeight: number
  fit: 'cover' | 'contain'
  direct: boolean
}

export interface GestureOptions {
  sensitivity: number
  hoverDelay: number
  debounce: number
  pinch: number
  pinchRelease?: number | null
  bounds: Bounds
  mode: Mode
  aspect?: number
  allowClear?: boolean
  mirror?: boolean
  accessibility?: boolean
  palmPauseEnabled?: boolean
  twoFingerEnabled?: boolean
  swipeEnabled?: boolean
  fistClearEnabled?: boolean
  arFrame?: ArFrameOptions
}

export function videoFrameBox(width: number, height: number, aspect: number, fit: 'cover' | 'contain' = 'contain') {
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 4 / 3
  const w = fit === 'cover' ? Math.max(width, height * safeAspect) : Math.min(width, height * safeAspect)
  const h = fit === 'cover' ? Math.max(height, width / safeAspect) : Math.min(height, width / safeAspect)
  return { left: (width - w) / 2, top: (height - h) / 2, width: w, height: h }
}

const clamp = (n: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n))
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const blend = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
const fistHoldTime = 850
const maxPinchTravel = 0.085
const pinchEdgeTime = 24

export function pinchRatio(hand: Landmark[], aspect = 1) {
  const imageDistance = (a: Point, b: Point) => Math.hypot((a.x - b.x) * aspect, a.y - b.y)
  const palmSize = (imageDistance(hand[0], hand[9]) + imageDistance(hand[5], hand[17])) / 2
  return imageDistance(hand[4], hand[8]) / Math.max(0.001, palmSize)
}

export function handPose(hand: Landmark[], pinching: boolean, recognizeFist = true): Pose {
  if (recognizeFist) {
    const wrist = hand[0]
    const palm = distance(wrist, hand[9])
    const thumbFolded = distance(hand[4], hand[10]) < palm * 0.82
    const fingersFolded = [5, 9, 13, 17].every((base) => {
      const root = hand[base],
        joint = hand[base + 1],
        tip = hand[base + 3]
      return (
        distance(tip, root) <= Math.max(distance(joint, root) * 1.2, palm * 0.17) &&
        distance(tip, wrist) <= distance(joint, wrist) + palm * 0.04
      )
    })
    if (palm > 0.001 && thumbFolded && fingersFolded) return 'fist'
  }
  if (pinching) return 'pinch'
  const extended = (base: number) => {
    const root = hand[base],
      joint = hand[base + 1],
      tip = hand[base + 3]
    const a = { x: joint.x - root.x, y: joint.y - root.y, z: joint.z - root.z }
    const b = { x: tip.x - joint.x, y: tip.y - joint.y, z: tip.z - joint.z }
    const straightness =
      (a.x * b.x + a.y * b.y + a.z * b.z) /
      Math.max(0.000001, Math.hypot(a.x, a.y, a.z) * Math.hypot(b.x, b.y, b.z))
    return straightness > 0.34 && distance(tip, root) > distance(joint, root) * 1.28
  }
  const index = extended(5),
    middle = extended(9),
    ring = extended(13),
    pinky = extended(17)
  if (index && middle && ring && pinky) return 'palm'
  if (index && middle && !ring && !pinky) return 'two'
  if (index && !middle && !ring && !pinky) return 'point'
  return 'neutral'
}

export class OneEuroFilter {
  private previous?: { raw: Point; value: Point; velocity: Point; time: number }

  update(raw: Point, time: number, sensitivity: number) {
    const last = this.previous
    if (!last || time - last.time > 250) {
      this.previous = { raw, value: raw, velocity: { x: 0, y: 0 }, time }
      return raw
    }
    const dt = Math.max(0.001, (time - last.time) / 1000)
    const alpha = (cutoff: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt))
    const velocity = blend(last.velocity, { x: (raw.x - last.raw.x) / dt, y: (raw.y - last.raw.y) / dt }, alpha(1))
    const cutoff = 0.95 + sensitivity * 0.035 + Math.hypot(velocity.x, velocity.y) * (2 + sensitivity * 0.09)
    const value = blend(last.value, raw, alpha(cutoff))
    this.previous = { raw, value, velocity, time }
    return value
  }

  reset() {
    this.previous = undefined
  }
}

type Press = {
  target: Target
  from: Point
  at: number
  confirmed: boolean
  releasedAt: number | null
  drag?: { point: Point; offset: Point }
  cancelled: boolean
}

export class GestureEngine {
  private filter = new OneEuroFilter()
  private cursor?: Point
  private hovering: { target: Target; at: number; origin: Point; point: Point } | null = null
  private press: Press | null = null
  private pinching = false
  private needsRelease = true
  private lastAction = -Infinity
  private pose: Pose = 'neutral'
  private poseAt = 0
  private poseFired = false
  private fistArmed = false
  private paused = false
  private palmToggleArmed = true
  private palmResumeArmed = false
  private swipeStart: { point: Point; at: number } | null = null
  private lastSwipe = -Infinity
  private lastFrame = -Infinity

  reset(): GestureAction[] {
    const events: GestureAction[] = this.press?.confirmed && this.press.drag
      ? [{ type: 'cancel', target: this.press.target, point: this.press.drag.point }]
      : []
    this.press = null
    this.hovering = null
    this.pinching = false
    this.needsRelease = true
    this.pose = 'neutral'
    this.poseFired = false
    this.fistArmed = false
    this.paused = false
    this.palmToggleArmed = true
    this.palmResumeArmed = false
    this.swipeStart = null
    this.lastFrame = -Infinity
    this.filter.reset()
    this.cursor = undefined
    return events
  }

  update(hand: Landmark[] | null, time: number, opts: GestureOptions, hitTest: (point: Point) => Target | null) {
    const actions: GestureAction[] = []
    if (!hand || hand.length < 21)
      return {
        actions: this.reset(),
        point: null,
        target: null,
        pose: 'neutral' as Pose,
        progress: 0,
        paused: false,
      }
    if (time - this.lastFrame > 250) actions.push(...this.reset())
    this.lastFrame = time

    const index = hand[8]
    const nx = opts.mirror === false ? index.x : 1 - index.x
    let raw: Point
    if (opts.arFrame?.direct) {
      const box = videoFrameBox(
        opts.arFrame.viewportWidth,
        opts.arFrame.viewportHeight,
        opts.aspect ?? 4 / 3,
        opts.arFrame.fit,
      )
      raw = {
        x: clamp((box.left + nx * box.width) / Math.max(1, opts.arFrame.viewportWidth)),
        y: clamp((box.top + index.y * box.height) / Math.max(1, opts.arFrame.viewportHeight)),
      }
    } else {
      raw = {
        x: clamp((nx - opts.bounds.left) / Math.max(0.05, opts.bounds.right - opts.bounds.left)),
        y: clamp((index.y - opts.bounds.top) / Math.max(0.05, opts.bounds.bottom - opts.bounds.top)),
      }
    }
    const effectiveSensitivity = opts.accessibility ? Math.min(opts.sensitivity, 34) : opts.sensitivity
    const effectiveHoverDelay = opts.accessibility ? Math.max(opts.hoverDelay, 135) : opts.hoverDelay
    const filtered = this.filter.update(raw, time, effectiveSensitivity)
    const baseRadius = this.press?.drag ? 0.001 : 0.002 + (100 - effectiveSensitivity) * 0.000035
    const radius = baseRadius * (opts.accessibility ? 1.5 : 1)
    const point = this.cursor
      ? blend(this.cursor, filtered, Math.max(0, 1 - radius / Math.max(distance(this.cursor, filtered), radius)))
      : filtered
    this.cursor = point
    const ratio = pinchRatio(hand, opts.aspect)
    const wasPinching = this.pinching
    const releaseThreshold = opts.pinchRelease ?? opts.pinch + 0.13
    this.pinching = ratio < (wasPinching || this.press?.confirmed ? releaseThreshold : opts.pinch)
    if (!this.pinching) this.needsRelease = false
    const canClear = opts.mode === 'drawing' && opts.allowClear === true && opts.fistClearEnabled !== false
    const pose = handPose(hand, this.pinching, canClear && !this.press)
    if (pose !== this.pose) {
      this.pose = pose
      this.poseAt = time
      this.poseFired = false
    }

    if (pose === 'palm' && opts.palmPauseEnabled !== false) {
      if (this.press?.confirmed && this.press.drag)
        actions.push({ type: 'cancel', target: this.press.target, point: this.press.drag.point })
      this.press = null
      this.hovering = null
      this.fistArmed = false
      if (!this.paused && this.palmToggleArmed && time - this.poseAt >= 180) {
        this.paused = true
        this.palmToggleArmed = false
      } else if (this.paused && this.palmToggleArmed && time - this.poseAt >= 180) {
        this.palmResumeArmed = true
      }
    } else {
      this.palmToggleArmed = true
      if (this.palmResumeArmed) {
        this.paused = false
        this.palmResumeArmed = false
      }
    }
    if (this.paused && pose === 'point' && time - this.poseAt > 150) this.paused = false

    if (pose === 'point' && !this.paused && time - this.poseAt >= 120) this.fistArmed = true
    if (pose === 'fist') this.hovering = null
    const holdingFist = pose === 'fist' && canClear && this.fistArmed && !this.paused
    const fistProgress = holdingFist ? clamp((time - this.poseAt) / fistHoldTime) : 0
    if (fistProgress === 1) {
      this.fistArmed = false
      actions.push({ type: 'request-clear' })
    }

    if (
      pose === 'two' &&
      opts.twoFingerEnabled !== false &&
      !this.paused &&
      !this.poseFired &&
      time - this.poseAt >= 500
    ) {
      this.poseFired = true
      this.hovering = null
      actions.push({ type: 'mode' })
    }

    const over = !this.paused && pose === 'point' && !this.press ? hitTest(point) : null
    const stable = Boolean(this.hovering && time - this.hovering.at >= effectiveHoverDelay)

    if (
      this.pinching &&
      pose === 'pinch' &&
      !wasPinching &&
      !this.press &&
      !this.needsRelease &&
      !this.paused &&
      stable &&
      this.hovering &&
      distance(this.hovering.point, point) <= maxPinchTravel &&
      time - this.lastAction >= opts.debounce
    ) {
      const target = this.hovering.target
      if (target.kind !== 'canvas' || opts.mode === 'drawing') {
        const anchor = target.kind === 'canvas' ? this.hovering.point : point
        const drag =
          target.kind === 'canvas' || target.kind === 'range'
            ? { point: anchor, offset: { x: anchor.x - point.x, y: anchor.y - point.y } }
            : undefined
        this.press = { target, from: point, at: time, confirmed: false, releasedAt: null, drag, cancelled: false }
      }
    }

    if (this.press && this.pinching) {
      const press = this.press
      press.releasedAt = null
      if (!press.confirmed && time - press.at >= pinchEdgeTime) {
        press.confirmed = true
        if (press.drag) actions.push({ type: 'dragstart', target: press.target, point: press.drag.point })
      }
      if (press.drag && press.confirmed) {
        press.drag.point = { x: clamp(point.x + press.drag.offset.x), y: clamp(point.y + press.drag.offset.y) }
        actions.push({ type: 'dragmove', target: press.target, point: press.drag.point })
      } else if (!press.drag && (distance(press.from, point) > maxPinchTravel || time - press.at > 1800)) {
        press.cancelled = true
      }
    }

    if (!this.pinching && this.press) {
      const press = this.press
      press.releasedAt ??= time
      if (!press.confirmed || time - press.releasedAt >= pinchEdgeTime) {
        if (press.confirmed && press.drag) {
          actions.push({ type: 'dragend', target: press.target, point: press.drag.point })
        } else if (
          press.confirmed &&
          !press.cancelled &&
          distance(press.from, point) <= maxPinchTravel &&
          press.releasedAt - press.at >= 55 &&
          time - press.at <= 1800
        ) actions.push({ type: 'click', target: press.target, point })
        if (press.confirmed) this.lastAction = time
        this.press = null
        this.hovering = null
      }
    }

    if (!this.press && !this.pinching && !this.paused && pose === 'point') {
      const sticky =
        stable &&
        this.hovering &&
        this.hovering.target.kind !== 'canvas' &&
        this.hovering.target.kind !== 'range' &&
        ratio < releaseThreshold + 0.06 &&
        distance(point, this.hovering.origin) <= 0.028
      if (!sticky) {
        if (!over) this.hovering = null
        else if (
          !this.hovering ||
          over.id !== this.hovering.target.id ||
          distance(point, this.hovering.origin) > 0.038
        ) {
          this.hovering = { target: over, at: time, origin: point, point }
        } else this.hovering.point = point
      } else if (this.hovering) {
        this.hovering.point = point
      }
    } else if (!this.pinching) this.hovering = null

    const swipeAllowed =
      opts.swipeEnabled !== false &&
      (opts.mode === 'control' || (opts.mode === 'drawing' && time - this.lastAction > 320))
    if (swipeAllowed && pose === 'point' && !this.press && !this.paused && time - this.lastSwipe > 700) {
      if (!this.swipeStart || time - this.swipeStart.at > 260) this.swipeStart = { point, at: time }
      const dx = point.x - this.swipeStart.point.x,
        dy = point.y - this.swipeStart.point.y
      const horizontal = Math.abs(dx) > Math.abs(dy) * 1.4 && Math.abs(dx) > 0.34
      const vertical = opts.mode === 'control' && Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > 0.34
      if (horizontal || vertical) {
        const direction = horizontal ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'
        actions.push({ type: 'swipe', direction, point })
        this.lastSwipe = time
        this.swipeStart = null
        this.hovering = null
      }
    } else this.swipeStart = null

    const target = this.press?.target ?? this.hovering?.target ?? null
    const progress =
      this.press && !this.press.cancelled
        ? 1
        : this.hovering && !this.pinching
          ? clamp((time - this.hovering.at) / effectiveHoverDelay)
          : fistProgress
    const cursorVisible = this.paused || pose === 'point' || pose === 'pinch' || pose === 'fist'
    return { actions, point: cursorVisible ? point : null, target, pose, progress, paused: this.paused }
  }
}
