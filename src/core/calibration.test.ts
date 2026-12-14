import { describe, expect, it } from 'vitest'
import { HandCalibration, type CalibrationSample } from './calibration'

const upper: CalibrationSample = { x: 0.24, y: 0.18, ratio: 0.56, hand: 'Right', pose: 'point' }
const lower: CalibrationSample = { x: 0.78, y: 0.84, ratio: 0.51, hand: 'Right', pose: 'point' }
const closed: CalibrationSample = { x: 0.49, y: 0.52, ratio: 0.14, hand: 'Right', pose: 'pinch' }
function hold(session: HandCalibration, sample: CalibrationSample, start: number) {
  for (let i = 0; i < 5; i++) session.update(sample, start + 90 * i)
  return session.update(sample, start + 450)
}

describe('automatic hand calibration', () => {
  it('captures stable poses and derives an individual reach and two pinch thresholds', () => {
    const session = new HandCalibration()
    expect(hold(session, upper, 0).step).toBe('lower-right')
    expect(hold(session, lower, 600).step).toBe('pinch')
    const result = hold(session, closed, 1200)
    expect(result.settings?.bounds).toEqual({ left: 0.24, right: 0.78, top: 0.18, bottom: 0.84 })
    expect(result.settings?.pinch).toBeGreaterThan(closed.ratio)
    expect(result.settings!.pinchRelease).toBeGreaterThan(result.settings!.pinch)
    expect(result.settings!.pinchRelease).toBeLessThan(lower.ratio)
  })

  it('rejects moving, missing, wrong-hand, and too-close samples', () => {
    const session = new HandCalibration()
    for (let i = 0; i < 10; i++) session.update({ ...upper, x: upper.x + i * 0.055 }, i * 85)
    expect(session.update(null, 900)).toMatchObject({ step: 'upper-left', progress: 0 })
    expect(hold(session, upper, 1000).step).toBe('lower-right')
    expect(hold(session, { ...lower, hand: 'Left' }, 1600)).toMatchObject({ step: 'lower-right', progress: 0 })
    expect(hold(session, { ...lower, x: 0.31 }, 2200)).toMatchObject({ step: 'lower-right', progress: 0 })
    expect(hold(session, lower, 2800).step).toBe('pinch')
    expect(hold(session, { ...closed, ratio: 0.44 }, 3400).settings).toBeUndefined()
  })
})
