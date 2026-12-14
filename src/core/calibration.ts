import type { Point, Pose } from './gestures'
import type { Preferences } from './preferences'

export type CalibrationSample = Point & { ratio: number; pose: Pose; hand: string }
export type CalibrationStep = 'upper-left' | 'lower-right' | 'pinch'
type CalibrationResult = Pick<Preferences, 'bounds' | 'pinch' | 'pinchRelease'>
export type CalibrationProgress = {
  step: CalibrationStep
  progress: number
  ratio?: number
  settings?: CalibrationResult
}

const holdTime = 440
const minimumSamples = 5
const minimumReach = 0.16
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2
}

export class HandCalibration {
  private step: CalibrationStep = 'upper-left'
  private hand?: string
  private upperLeft?: CalibrationSample
  private lowerRight?: CalibrationSample
  private lastTime = -Infinity
  private held: CalibrationSample[] = []
  private heldSince = 0

  private acceptable(sample: CalibrationSample) {
    if (this.hand && sample.hand !== this.hand) return false
    if (this.step === 'pinch') {
      const open = Math.min(this.upperLeft!.ratio, this.lowerRight!.ratio)
      return sample.ratio <= Math.min(0.38, open - 0.12) && sample.pose !== 'palm'
    }
    if (sample.pose !== 'point') return false
    if (this.step === 'upper-left') return sample.x <= 0.65 && sample.y <= 0.65 && sample.ratio >= 0.34
    return sample.x - this.upperLeft!.x >= minimumReach &&
      sample.y - this.upperLeft!.y >= minimumReach && sample.ratio >= 0.34
  }

  update(sample: CalibrationSample | null, time: number): CalibrationProgress {
    if (time - this.lastTime > 220) this.held = []
    this.lastTime = time
    if (!sample || !this.acceptable(sample)) {
      this.held = []
      return { step: this.step, progress: 0, ratio: sample?.ratio }
    }

    const anchor = this.held[0]
    if (!anchor || Math.hypot(sample.x - anchor.x, sample.y - anchor.y) > 0.045 ||
      (this.step === 'pinch' && Math.abs(sample.ratio - anchor.ratio) > 0.075)) {
      this.held = []
      this.heldSince = time
    }
    this.held.push(sample)
    const elapsed = time - this.heldSince
    if (elapsed < holdTime || this.held.length < minimumSamples) {
      return { step: this.step, progress: Math.min(90, Math.floor(elapsed / holdTime * 10) * 10), ratio: sample.ratio }
    }

    const measured = {
      ...sample,
      x: median(this.held.map(item => item.x)),
      y: median(this.held.map(item => item.y)),
      ratio: median(this.held.map(item => item.ratio)),
    }
    this.held = []
    if (this.step === 'upper-left') {
      this.upperLeft = measured
      this.hand = sample.hand
      this.step = 'lower-right'
    } else if (this.step === 'lower-right') {
      this.lowerRight = measured
      this.step = 'pinch'
    } else {
      const first = this.upperLeft!, last = this.lowerRight!
      const open = Math.min(first.ratio, last.ratio)
      const press = clamp(measured.ratio + (open - measured.ratio) * 0.32, 0.11, 0.42)
      const release = clamp(measured.ratio + (open - measured.ratio) * 0.67, press + 0.04, 0.68)
      return {
        step: this.step,
        progress: 100,
        ratio: sample.ratio,
        settings: {
          bounds: { left: clamp(first.x, 0, 1), right: clamp(last.x, 0, 1), top: clamp(first.y, 0, 1), bottom: clamp(last.y, 0, 1) },
          pinch: press,
          pinchRelease: release,
        },
      }
    }
    return { step: this.step, progress: 0, ratio: sample.ratio }
  }
}
