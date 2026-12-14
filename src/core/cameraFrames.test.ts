import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { watchCameraFrames } from './cameraFrames'

let visibility: { hidden: boolean }

beforeEach(() => {
  vi.useFakeTimers()
  visibility = { hidden: false }
  vi.stubGlobal('document', visibility)
  vi.stubGlobal('window', { setTimeout, clearTimeout })
  vi.stubGlobal('HTMLMediaElement', { HAVE_CURRENT_DATA: 2 })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function preview() {
  let callback: VideoFrameRequestCallback
  let id = 0
  const video = {
    readyState: 2,
    currentTime: 0,
    requestVideoFrameCallback: (next: VideoFrameRequestCallback) => {
      callback = next
      return ++id
    },
    cancelVideoFrameCallback: vi.fn(),
  }
  return { video, present: (now: number, mediaTime: number) => callback(now, { mediaTime } as VideoFrameCallbackMetadata) }
}

it('submits fresh video frames, drops work while busy, and stops when hidden or disposed', () => {
  const { video, present } = preview()
  let busy = false
  const consume = vi.fn((_time: number) => !busy)
  const stop = watchCameraFrames(video as unknown as HTMLVideoElement, consume)
  present(40, 0.1)
  present(75, 0.1)
  busy = true
  present(110, 0.2)
  busy = false
  present(145, 0.3)
  visibility.hidden = true
  present(190, 0.4)
  stop()
  visibility.hidden = false
  present(230, 0.5)
  expect(consume.mock.calls.map(([time]) => time)).toEqual([40, 110, 145])
  expect(video.cancelVideoFrameCallback).toHaveBeenCalledWith(6)
})

it('processes advancing unpresented video without processing duplicate timestamps', () => {
  const { video } = preview()
  const consume = vi.fn(() => true)
  const stop = watchCameraFrames(video as unknown as HTMLVideoElement, consume)
  video.currentTime = 0.12
  vi.advanceTimersByTime(225)
  expect(consume).toHaveBeenCalledTimes(1)
  video.currentTime = 0.24
  vi.advanceTimersByTime(75)
  expect(consume).toHaveBeenCalledTimes(2)
  stop()
  vi.advanceTimersByTime(300)
  expect(consume).toHaveBeenCalledTimes(2)
})
