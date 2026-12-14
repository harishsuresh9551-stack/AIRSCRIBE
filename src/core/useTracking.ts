import { useCallback, useEffect, useRef, useState } from 'react'
import type { TrackingFrame } from './vision'

export type CameraState = 'idle' | 'starting' | 'live' | 'error'
export type TrackingStats = {
  fps: number | null
  latency: number | null
  hands: number
  hand: string | null
  confidence: number | null
  engine: string | null
}
export const emptyStats: TrackingStats = {
  fps: null,
  latency: null,
  hands: 0,
  hand: null,
  confidence: null,
  engine: null,
}

async function hasLocalModel(assets: string) {
  try {
    const result = await fetch(`${assets}models/hand_landmarker.task`, { method: 'HEAD' })
    return result.ok && !result.headers.get('content-type')?.includes('text/html')
  } catch {
    return false
  }
}

export function useTracking(onFrame: (frame: TrackingFrame) => HandResultChoice, onReset: () => void) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const stopLoop = useRef<(() => void) | null>(null)
  const generation = useRef(0)
  const callbacks = useRef({ onFrame, onReset })
  callbacks.current = { onFrame, onReset }
  const [status, setStatus] = useState<CameraState>('idle')
  const [error, setError] = useState('')
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [stats, setStats] = useState(emptyStats)

  const discover = useCallback(async () => {
    try {
      setDevices(
        ((await navigator.mediaDevices?.enumerateDevices()) ?? []).filter(
          (device) => device.kind === 'videoinput',
        ),
      )
    } catch {
      setDevices([])
    }
  }, [])

  const release = useCallback(() => {
    generation.current++
    stopLoop.current?.()
    stopLoop.current = null
    stream.current?.getTracks().forEach((track) => track.stop())
    stream.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    callbacks.current.onReset()
  }, [])

  const stop = useCallback(() => {
    release()
    setStatus('idle')
    setStats(emptyStats)
    setError('')
  }, [release])

  const start = useCallback(
    async (deviceId: string) => {
      release()
      const session = generation.current
      const current = () => generation.current === session
      setStatus('starting')
      setError('')
      setStats(emptyStats)
      const fail = (message: string) => {
        if (!current()) return
        release()
        setStatus('error')
        setStats(emptyStats)
        setError(message)
      }

      let worker: Worker | undefined
      let closeDetector: (() => void) | undefined
      let stopFrameCallback: (() => void) | undefined
      let raf = 0
      let busy = false
      let lastFrame = -1
      let lastSubmission = -Infinity
      let watchdog = 0
      let engine = 'Web Worker'
      let published = performance.now()
      let frames = 0
      let latency = 0
      let ready = false
      const receive = (frame: TrackingFrame) => {
        if (!current()) return
        const selected = callbacks.current.onFrame(frame)
        frames++
        latency += frame.latency
        const now = performance.now()
        if (now - published >= 750) {
          setStats({
            fps: (frames * 1000) / (now - published),
            latency: latency / frames,
            hands: frame.hands.length,
            hand: selected?.hand ?? null,
            confidence: selected?.score ?? null,
            engine,
          })
          published = now
          frames = 0
          latency = 0
        }
      }
      stopLoop.current = () => {
        cancelAnimationFrame(raf)
        window.clearTimeout(watchdog)
        worker?.terminate()
        closeDetector?.()
        stopFrameCallback?.()
      }

      try {
        if (!navigator.mediaDevices?.getUserMedia)
          throw new Error('Camera access requires localhost or a secure HTTPS connection.')
        const media = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { ideal: 30, max: 30 },
            ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
          },
        })
        if (!current()) {
          media.getTracks().forEach((track) => track.stop())
          return
        }
        stream.current = media
        const video = videoRef.current
        if (!video) throw new Error('Camera preview is unavailable.')
        video.srcObject = media
        await video.play()
        if (!current()) return
        media
          .getVideoTracks()[0]
          ?.addEventListener('ended', () =>
            fail('The camera disconnected. Select an available camera and try again.'),
          )
        void discover()
        const assets = new URL(import.meta.env.BASE_URL, document.baseURI).href
        const localModel = await hasLocalModel(assets)
        if (!current()) return

        let presentedFrame = -1
        let lastPresentation = -Infinity
        const observesFrames = typeof video.requestVideoFrameCallback === 'function'
        if (observesFrames) {
          let callbackId = 0
          const observe: VideoFrameRequestCallback = (time, metadata) => {
            if (!current()) return
            presentedFrame = metadata.presentedFrames
            lastPresentation = time
            callbackId = video.requestVideoFrameCallback(observe)
          }
          callbackId = video.requestVideoFrameCallback(observe)
          stopFrameCallback = () => video.cancelVideoFrameCallback(callbackId)
        }
        let detectOnMain: ((time: number) => void) | undefined
        const tick = (time: number) => {
          if (!current()) return
          raf = requestAnimationFrame(tick)
          // A hidden preview may stop receiving compositor callbacks while its stream is still active.
          const presenting = observesFrames && time - lastPresentation < 180
          const frame = presenting ? presentedFrame : video.currentTime
          if (!ready || busy || video.readyState < 2 || frame === lastFrame) return
          if (!presenting && time - lastSubmission < 33) return
          lastFrame = frame
          lastSubmission = time
          if (detectOnMain) {
            detectOnMain(time)
            return
          }
          if (!worker) return
          busy = true
          createImageBitmap(video)
            .then((bitmap) => {
              if (!current() || !worker) {
                bitmap.close()
                busy = false
                return
              }
              try {
                worker.postMessage({ type: 'frame', bitmap, time }, [bitmap])
                watchdog = window.setTimeout(() => {
                  void fallback()
                }, 3500)
              } catch {
                bitmap.close()
                void fallback()
              }
            })
            .catch(() => {
              void fallback()
            })
        }
        const activate = () => {
          ready = true
          busy = false
          published = performance.now()
          setStatus('live')
        }
        let fallingBack = false
        const fallback = async () => {
          if (!current() || fallingBack) return
          fallingBack = true
          ready = false
          window.clearTimeout(watchdog)
          worker?.terminate()
          worker = undefined
          callbacks.current.onReset()
          try {
            const vision = await import('./vision')
            let detector
            try {
              detector = await vision.createDetector(assets, 'GPU', localModel)
            } catch {
              detector = await vision.createDetector(assets, 'CPU', localModel)
            }
            if (!current()) {
              detector.close()
              return
            }
            closeDetector = () => detector.close()
            engine = 'Main thread'
            detectOnMain = (time: number) => {
              try {
                receive(vision.infer(detector, video, time, video.videoWidth / video.videoHeight))
              } catch {
                fail('Hand tracking stopped unexpectedly. Restart the camera to try again.')
              }
            }
            activate()
          } catch {
            fail(
              'Could not load the hand model. Check your connection or install the local model described in the README.',
            )
          }
        }
        raf = requestAnimationFrame(tick)
        if (
          typeof Worker !== 'undefined' &&
          typeof OffscreenCanvas !== 'undefined' &&
          typeof createImageBitmap === 'function'
        ) {
          try {
            worker = new Worker(`${assets}generated/tracking-worker.js`)
            worker.onmessage = ({ data }: MessageEvent<{ type: string; frame?: TrackingFrame }>) => {
              if (!current()) return
              window.clearTimeout(watchdog)
              if (data.type === 'ready') activate()
              else if (data.type === 'result' && data.frame) {
                busy = false
                receive(data.frame)
              } else if (data.type === 'error') void fallback()
            }
            worker.onerror = (event) => {
              event.preventDefault()
              void fallback()
            }
            worker.postMessage({ type: 'init', assets, localModel })
            watchdog = window.setTimeout(() => {
              void fallback()
            }, 20000)
          } catch {
            void fallback()
          }
        } else void fallback()
      } catch (cause) {
        const name = cause instanceof Error ? cause.name : ''
        if (name === 'NotAllowedError') {
          const systemDenied = cause instanceof Error && /(?:by|from) (?:the )?system/i.test(cause.message)
          if (systemDenied) {
            fail(
              navigator.userAgent.includes('Windows')
                ? 'Windows blocked camera access. In Settings → Privacy & security → Camera, allow desktop apps to access the camera.'
                : 'The operating system blocked camera access. Allow camera access for your browser in system settings.',
            )
          } else fail('Camera permission was declined. Allow access in your browser and try again.')
        } else if (name === 'NotFoundError' || name === 'OverconstrainedError')
          fail('The selected camera is unavailable. Choose another camera and try again.')
        else if (name === 'NotReadableError') fail('The camera is busy or could not be opened.')
        else fail(cause instanceof Error ? cause.message : 'Camera access failed.')
      }
    },
    [discover, release],
  )

  useEffect(() => {
    void discover()
    navigator.mediaDevices?.addEventListener('devicechange', discover)
    return () => {
      navigator.mediaDevices?.removeEventListener('devicechange', discover)
      release()
    }
  }, [discover, release])

  return { videoRef, status, devices, stats, error, start, stop }
}

type HandResultChoice = TrackingFrame['hands'][number] | undefined
