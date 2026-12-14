import { useCallback, useEffect, useRef, useState } from 'react'
import { watchCameraFrames } from './cameraFrames'
import type { TrackingFrame } from './vision'

export type CameraState = 'idle' | 'starting' | 'live' | 'error'
export type TrackingStats = {
  fps: number | null
  latency: number | null
  inference: number | null
  hands: number
  hand: string | null
  confidence: number | null
  engine: string | null
}
export const emptyStats: TrackingStats = {
  fps: null,
  latency: null,
  inference: null,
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

async function captureFrameBitmap(video: HTMLVideoElement) {
  if (video.videoWidth > 640 && video.videoHeight > 0) {
    try {
      return await createImageBitmap(video, {
        resizeWidth: 640,
        resizeHeight: Math.max(1, Math.round((640 * video.videoHeight) / video.videoWidth)),
        resizeQuality: 'low',
      })
    } catch {
      /* Fallback to full-size bitmap when resize options are unsupported. */
    }
  }
  return createImageBitmap(video)
}

export function useTracking(
  onFrame: (frame: TrackingFrame) => HandResultChoice,
  onReset: () => void,
) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const overlayVideoRef = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const stopLoop = useRef<(() => void) | null>(null)
  const stopWatcher = useRef<(() => void) | null>(null)
  const submitFrameRef = useRef<((time: number) => boolean) | null>(null)
  const generation = useRef(0)
  const callbacks = useRef({ onFrame, onReset })
  callbacks.current = { onFrame, onReset }
  const [status, setStatus] = useState<CameraState>('idle')
  const [error, setError] = useState('')
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [stats, setStats] = useState(emptyStats)

  const syncStreams = useCallback(() => {
    const activeStream = stream.current
    for (const element of [videoRef.current, overlayVideoRef.current]) {
      if (!element) continue
      if (element.srcObject !== activeStream) element.srcObject = activeStream
      if (activeStream && element.paused) void element.play().catch(() => {})
    }
  }, [])

  const watchPreferredVideo = useCallback(() => {
    stopWatcher.current?.()
    stopWatcher.current = null
    const submit = submitFrameRef.current
    if (!submit) return
    const preferred =
      overlayVideoRef.current && overlayVideoRef.current.isConnected
        ? overlayVideoRef.current
        : videoRef.current
    if (!preferred) return
    syncStreams()
    stopWatcher.current = watchCameraFrames(preferred, submit)
  }, [syncStreams])

  const activeSource = () =>
    overlayVideoRef.current && overlayVideoRef.current.isConnected && overlayVideoRef.current.readyState >= 2
      ? overlayVideoRef.current
      : videoRef.current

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
    stopWatcher.current?.()
    stopWatcher.current = null
    submitFrameRef.current = null
    stopLoop.current?.()
    stopLoop.current = null
    stream.current?.getTracks().forEach((track) => track.stop())
    stream.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    if (overlayVideoRef.current) overlayVideoRef.current.srcObject = null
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
      let stopFrames: (() => void) | undefined
      let busy = false
      let submittedAt = 0
      let watchdog = 0
      let engine = 'Web Worker'
      let published = performance.now()
      let lastResultAt = published
      let frames = 0
      let latency = 0
      let inference = 0
      let ready = false
      const receive = (frame: TrackingFrame) => {
        if (!current() || document.hidden) return
        const selected = callbacks.current.onFrame(frame)
        const now = performance.now()
        if (now - lastResultAt > 1500) {
          published = now
          frames = 0
          latency = 0
          inference = 0
        }
        lastResultAt = now
        frames++
        latency += now - submittedAt
        inference += frame.latency
        if (now - published >= 750) {
          setStats({
            fps: (frames * 1000) / (now - published),
            latency: latency / frames,
            inference: inference / frames,
            hands: frame.hands.length,
            hand: selected?.hand ?? null,
            confidence: selected?.score ?? null,
            engine,
          })
          published = now
          frames = 0
          latency = 0
          inference = 0
        }
      }
      stopLoop.current = () => {
        stopWatcher.current?.()
        stopWatcher.current = null
        submitFrameRef.current = null
        stopFrames?.()
        window.clearTimeout(watchdog)
        worker?.terminate()
        closeDetector?.()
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
        if (!videoRef.current && !overlayVideoRef.current) throw new Error('Camera preview is unavailable.')
        syncStreams()
        const primaryVideo = activeSource() ?? videoRef.current ?? overlayVideoRef.current!
        await primaryVideo.play()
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

        let detectOnMain: ((time: number) => void) | undefined
        const submit = (time: number) => {
          const source = activeSource()
          if (!current() || !ready || busy || !source || (!worker && !detectOnMain)) return false
          submittedAt = performance.now()
          if (detectOnMain) {
            detectOnMain(time)
            return true
          }
          busy = true
          captureFrameBitmap(source)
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
          return true
        }
        const activate = () => {
          ready = true
          busy = false
          published = performance.now()
          lastResultAt = published
          frames = 0
          latency = 0
          inference = 0
          submitFrameRef.current = submit
          if (!stopFrames) {
            watchPreferredVideo()
            stopFrames = () => {
              stopWatcher.current?.()
              stopWatcher.current = null
            }
          }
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
              const source = activeSource()
              if (!source) return
              try {
                receive(vision.infer(detector, source, time, source.videoWidth / source.videoHeight))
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
        if (
          typeof Worker !== 'undefined' &&
          typeof OffscreenCanvas !== 'undefined' &&
          typeof createImageBitmap === 'function'
        ) {
          try {
            worker = new Worker(`${assets}generated/tracking-worker.js`)
            worker.onmessage = ({ data }: MessageEvent<{ type: string; delegate?: string; frame?: TrackingFrame }>) => {
              if (!current()) return
              window.clearTimeout(watchdog)
              if (data.type === 'ready') {
                engine = data.delegate ? `Web Worker (${data.delegate})` : 'Web Worker'
                activate()
              } else if (data.type === 'result' && data.frame) {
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

  return { videoRef, overlayVideoRef, watchPreferredVideo, status, devices, stats, error, start, stop }
}

type HandResultChoice = TrackingFrame['hands'][number] | undefined
