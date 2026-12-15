import type { Bounds, Mode } from './preferences'

export type Point = { x: number; y: number }
export type Landmark = Point & { z: number }
export type Pose = 'point' | 'pinch' | 'palm' | 'two' | 'fist' | 'neutral'
export type CursorMode = Pose | 'writing' | 'eraser'
export type Target = { id: string; kind: 'button' | 'canvas' | 'range' }
export type GestureAction =
  | {
      type:
        | 'click'
        | 'dragstart'
        | 'dragmove'
        | 'dragend'
        | 'erasestart'
        | 'erasemove'
        | 'eraseend'
        | 'cancel'
      target: Target
      point: Point
    }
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
const maxPinchTravel = 0.095
const pinchEdgeTime = 10
const postClickGrace = 180

export function pinchRatio(hand: Landmark[], aspect = 1) {
  const imageDistance = (a: Point, b: Point) => Math.hypot((a.x - b.x) * aspect, a.y - b.y)
  const palmSize = (imageDistance(hand[0], hand[9]) + imageDistance(hand[5], hand[17])) / 2
  return imageDistance(hand[4], hand[8]) / Math.max(0.001, palmSize)
}

export function handPose(hand: Landmark[], pinching: boolean, recognizeFist = true): Pose {
  const wrist = hand[0]
  if (recognizeFist) {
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
  const extended = (base: number) => {
    const root = hand[base],
      joint = hand[base + 1],
      tip = hand[base + 3]
    const a = { x: joint.x - root.x, y: joint.y - root.y, z: joint.z - root.z }
    const b = { x: tip.x - joint.x, y: tip.y - joint.y, z: tip.z - joint.z }
    const straightness =
      (a.x * b.x + a.y * b.y + a.z * b.z) /
      Math.max(0.000001, Math.hypot(a.x, a.y, a.z) * Math.hypot(b.x, b.y, b.z))
    return (
      straightness > 0.36 &&
      distance(tip, root) > distance(joint, root) * 1.28 &&
      distance(tip, wrist) > distance(joint, wrist) * 1.06
    )
  }
  const index = extended(5),
    middle = extended(9),
    ring = extended(13),
    pinky = extended(17)
  if (index && middle && ring && (pinky || distance(hand[20], wrist) > distance(hand[18], wrist) * 1.06)) {
    return 'palm'
  }
  if (pinching) return 'pinch'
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
    const velocity = blend(last.velocity, { x: (raw.x - last.raw.x) / dt, y: (raw.y - last.raw.y) / dt }, alpha(12))
    const cutoff = 2.0 + sensitivity * 0.085 + Math.hypot(velocity.x, velocity.y) * (6 + sensitivity * 0.32)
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

type ActiveCanvasStroke = {
  kind: 'write' | 'erase'
  target: Target
  point: Point
}

function mapCameraPoint(landmark: Point, opts: GestureOptions): Point {
  const nx = opts.mirror === false ? landmark.x : 1 - landmark.x
  if (opts.arFrame?.direct) {
    const box = videoFrameBox(
      opts.arFrame.viewportWidth,
      opts.arFrame.viewportHeight,
      opts.aspect ?? 4 / 3,
      opts.arFrame.fit,
    )
    return {
      x: clamp((box.left + nx * box.width) / Math.max(1, opts.arFrame.viewportWidth)),
      y: clamp((box.top + landmark.y * box.height) / Math.max(1, opts.arFrame.viewportHeight)),
    }
  }
  return {
    x: clamp((nx - opts.bounds.left) / Math.max(0.05, opts.bounds.right - opts.bounds.left)),
    y: clamp((landmark.y - opts.bounds.top) / Math.max(0.05, opts.bounds.bottom - opts.bounds.top)),
  }
}

export class GestureEngine {
  private filter = new OneEuroFilter()
  private palmFilter = new OneEuroFilter()
  private cursor?: Point
  private palmCursor?: Point
  private hovering: { target: Target; at: number; origin: Point; point: Point } | null = null
  private press: Press | null = null
  private canvasStroke: ActiveCanvasStroke | null = null
  private pinching = false
  private needsRelease = true
  private lastAction = -Infinity
  private lastButtonAction = -Infinity
  private pose: Pose = 'neutral'
  private poseAt = 0
  private poseFired = false
  private fistArmed = false
  private swipeStart: { point: Point; at: number } | null = null
  private lastSwipe = -Infinity
  private lastFrame = -Infinity

  private endCanvasStroke(actions: GestureAction[]) {
    if (!this.canvasStroke) return
    actions.push({
      type: this.canvasStroke.kind === 'erase' ? 'eraseend' : 'dragend',
      target: this.canvasStroke.target,
      point: this.canvasStroke.point,
    })
    this.canvasStroke = null
  }

  reset(): GestureAction[] {
    const events: GestureAction[] = []
    this.endCanvasStroke(events)
    if (this.press?.confirmed && this.press.drag) {
      events.push({ type: 'cancel', target: this.press.target, point: this.press.drag.point })
    }
    this.press = null
    this.hovering = null
    this.pinching = false
    this.needsRelease = true
    this.pose = 'neutral'
    this.poseFired = false
    this.fistArmed = false
    this.swipeStart = null
    this.lastFrame = -Infinity
    this.filter.reset()
    this.palmFilter.reset()
    this.cursor = undefined
    this.palmCursor = undefined
    return events
  }

  update(hand: Landmark[] | null, time: number, opts: GestureOptions, hitTest: (point: Point) => Target | null) {
    const actions: GestureAction[] = []
    if (!hand || hand.length < 21) {
      return {
        actions: this.reset(),
        point: null,
        target: null,
        pose: 'neutral' as CursorMode,
        progress: 0,
        paused: false,
      }
    }
    if (time - this.lastFrame > 250) actions.push(...this.reset())
    this.lastFrame = time

    const effectiveSensitivity = opts.accessibility ? Math.min(opts.sensitivity, 42) : opts.sensitivity
    const effectiveHoverDelay = opts.accessibility ? Math.max(opts.hoverDelay, 85) : opts.hoverDelay

    const raw = mapCameraPoint(hand[8], opts)
    const filtered = this.filter.update(raw, time, effectiveSensitivity)
    const deadzone = (this.canvasStroke || this.press?.drag ? 0.0005 : 0.0014 + (100 - effectiveSensitivity) * 0.000025) * (opts.accessibility ? 1.45 : 1)
    const point = this.cursor
      ? blend(this.cursor, filtered, Math.max(0, 1 - deadzone / Math.max(distance(this.cursor, filtered), deadzone)))
      : filtered
    this.cursor = point

    const palmCenter = {
      x: hand[9].x * 0.72 + hand[0].x * 0.28,
      y: hand[9].y * 0.72 + hand[0].y * 0.28,
    }
    const rawPalm = mapCameraPoint(palmCenter, opts)
    const filteredPalm = this.palmFilter.update(rawPalm, time, effectiveSensitivity)
    const palmPoint = this.palmCursor
      ? blend(
          this.palmCursor,
          filteredPalm,
          Math.max(0, 1 - 0.001 / Math.max(distance(this.palmCursor, filteredPalm), 0.001)),
        )
      : filteredPalm
    this.palmCursor = palmPoint

    const ratio = pinchRatio(hand, opts.aspect)
    const wasPinching = this.pinching
    const releaseThreshold = opts.pinchRelease ?? opts.pinch + 0.13
    this.pinching = ratio < (wasPinching || this.press?.confirmed ? releaseThreshold : opts.pinch)
    if (!this.pinching) this.needsRelease = false

    const canClear = opts.mode === 'drawing' && opts.allowClear === true && opts.fistClearEnabled !== false
    const pose = handPose(hand, this.pinching, canClear && !this.press && !this.canvasStroke)
    if (pose !== this.pose) {
      this.pose = pose
      this.poseAt = time
      this.poseFired = false
    }

    if (pose === 'point' || pose === 'two') {
      if (time - this.poseAt >= 80) this.fistArmed = true
    }

    // Mode 1: Drawing Mode -> One finger writes immediately, Full hand erases immediately!
    if (opts.mode === 'drawing') {
      if (pose === 'point' && !this.press) {
        if (this.canvasStroke?.kind === 'erase') {
          this.endCanvasStroke(actions)
          this.lastAction = time
        }
        if (this.canvasStroke?.kind === 'write') {
          this.canvasStroke.point = point
          actions.push({ type: 'dragmove', target: this.canvasStroke.target, point })
        } else if (time - this.lastButtonAction >= postClickGrace) {
          const hitNow = hitTest(point)
          if (hitNow?.kind === 'canvas') {
            this.hovering = null
            this.canvasStroke = { kind: 'write', target: hitNow, point }
            actions.push({ type: 'dragstart', target: hitNow, point })
            actions.push({ type: 'dragmove', target: hitNow, point })
          }
        }
      } else if (pose === 'palm' && !this.press) {
        if (this.canvasStroke?.kind === 'write') {
          this.endCanvasStroke(actions)
          this.lastAction = time
        }
        if (this.canvasStroke?.kind === 'erase') {
          this.canvasStroke.point = palmPoint
          actions.push({ type: 'erasemove', target: this.canvasStroke.target, point: palmPoint })
        } else {
          const hitPalm = hitTest(palmPoint)
          if (hitPalm?.kind === 'canvas') {
            this.hovering = null
            this.canvasStroke = { kind: 'erase', target: hitPalm, point: palmPoint }
            actions.push({ type: 'erasestart', target: hitPalm, point: palmPoint })
            actions.push({ type: 'erasemove', target: hitPalm, point: palmPoint })
          }
        }
      } else if (this.canvasStroke) {
        this.endCanvasStroke(actions)
        this.lastAction = time
      }
    } else if (this.canvasStroke) {
      this.endCanvasStroke(actions)
      this.lastAction = time
    }

    // Hold closed fist to request clear-canvas confirmation
    const holdingFist = pose === 'fist' && canClear && this.fistArmed && !this.canvasStroke
    const fistProgress = holdingFist ? clamp((time - this.poseAt) / fistHoldTime) : 0
    if (fistProgress === 1) {
      this.fistArmed = false
      actions.push({ type: 'request-clear' })
    }

    // Hold two fingers to toggle mode
    if (pose === 'two' && opts.twoFingerEnabled !== false && !this.poseFired && time - this.poseAt >= 450) {
      this.poseFired = true
      this.hovering = null
      actions.push({ type: 'mode' })
    }

    // UI Control Hover & Pinch Click/Drag (buttons, tools, swatches, sliders)
    const rawHover = (pose === 'point' || pose === 'two') && !this.press && !this.canvasStroke ? hitTest(point) : null
    const uiOver = rawHover && rawHover.kind !== 'canvas' ? rawHover : null
    const stable = Boolean(this.hovering && time - this.hovering.at >= effectiveHoverDelay)

    if (
      this.pinching &&
      pose === 'pinch' &&
      !wasPinching &&
      !this.press &&
      !this.canvasStroke &&
      !this.needsRelease &&
      stable &&
      this.hovering &&
      this.hovering.target.kind !== 'canvas' &&
      distance(this.hovering.point, point) <= maxPinchTravel &&
      time - this.lastAction >= opts.debounce
    ) {
      const target = this.hovering.target
      const drag =
        target.kind === 'range'
          ? { point, offset: { x: 0, y: 0 } }
          : undefined
      this.press = { target, from: point, at: time, confirmed: false, releasedAt: null, drag, cancelled: false }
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
          press.releasedAt - press.at >= 20 &&
          time - press.at <= 1800
        ) {
          actions.push({ type: 'click', target: press.target, point })
        }
        if (press.confirmed) {
          this.lastAction = time
          this.lastButtonAction = time
        }
        this.press = null
        this.hovering = null
      }
    }

    if (!this.press && !this.pinching && !this.canvasStroke && (pose === 'point' || pose === 'two')) {
      const sticky =
        stable &&
        this.hovering &&
        this.hovering.target.kind !== 'range' &&
        ratio < releaseThreshold + 0.06 &&
        distance(point, this.hovering.origin) <= 0.032
      if (!sticky) {
        if (!uiOver) this.hovering = null
        else if (
          !this.hovering ||
          uiOver.id !== this.hovering.target.id ||
          distance(point, this.hovering.origin) > 0.042
        ) {
          this.hovering = { target: uiOver, at: time, origin: point, point }
        } else {
          this.hovering.point = point
        }
      } else if (this.hovering) {
        this.hovering.point = point
      }
    } else if (!this.pinching) {
      this.hovering = null
    }

    // Swipes: Two-finger horizontal swipe in Drawing mode (Undo/Redo) or Point/Two-finger swipe in Control mode
    const swipePose = opts.mode === 'drawing' ? pose === 'two' : pose === 'point' || pose === 'two'
    if (
      opts.swipeEnabled !== false &&
      swipePose &&
      !this.press &&
      !this.canvasStroke &&
      time - this.lastSwipe > 650 &&
      time - this.lastAction > 260
    ) {
      if (!this.swipeStart || time - this.swipeStart.at > 250) this.swipeStart = { point, at: time }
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
    } else {
      this.swipeStart = null
    }

    const activeEraser = this.canvasStroke?.kind === 'erase' || (opts.mode === 'drawing' && pose === 'palm' && !this.press)
    const activeWriting = this.canvasStroke?.kind === 'write'
    const displayPoint = activeEraser ? palmPoint : point
    const displayPose: CursorMode = activeEraser ? 'eraser' : activeWriting ? 'writing' : pose
    const target = this.press?.target ?? this.hovering?.target ?? this.canvasStroke?.target ?? null
    const progress =
      this.press && !this.press.cancelled
        ? 1
        : this.hovering && !this.pinching
          ? clamp((time - this.hovering.at) / effectiveHoverDelay)
          : fistProgress
    const cursorVisible = pose !== 'neutral' || activeWriting || activeEraser
    return {
      actions,
      point: cursorVisible ? displayPoint : null,
      target,
      pose: displayPose,
      progress,
      paused: pose === 'fist',
    }
  }
}
