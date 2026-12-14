import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'
import type { Landmark } from './gestures'

export interface HandResult {
  landmarks: Landmark[]
  hand: string
  score: number | null
}
export interface TrackingFrame {
  hands: HandResult[]
  latency: number
  aspect: number
}
export const modelUrl =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'

export async function createDetector(
  assets: string,
  delegate: 'GPU' | 'CPU',
  localModel: boolean,
  canvas?: OffscreenCanvas,
) {
  const [fileset, response] = await Promise.all([
    FilesetResolver.forVisionTasks(`${assets}generated/wasm`),
    fetch(localModel ? `${assets}models/hand_landmarker.task` : modelUrl),
  ])
  if (!response.ok) throw new Error(`Hand model request failed (${response.status}).`)
  return HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetBuffer: new Uint8Array(await response.arrayBuffer()), delegate },
    canvas,
    runningMode: 'VIDEO',
    numHands: 2,
    minHandDetectionConfidence: 0.58,
    minHandPresenceConfidence: 0.55,
    minTrackingConfidence: 0.55,
  })
}

const lastTimestamps = new WeakMap<HandLandmarker, number>()

export function infer(
  detector: HandLandmarker,
  source: HTMLVideoElement | ImageBitmap,
  time: number,
  aspect: number,
): TrackingFrame {
  const started = performance.now()
  const timestamp = Math.max((lastTimestamps.get(detector) ?? -1) + 1, Math.round(time))
  lastTimestamps.set(detector, timestamp)
  const result = detector.detectForVideo(source, timestamp)
  return {
    hands: result.landmarks.map((landmarks, index) => ({
      landmarks,
      hand: result.handedness[index]?.[0]?.categoryName ?? 'Unknown',
      score: result.handedness[index]?.[0]?.score ?? null,
    })),
    latency: performance.now() - started,
    aspect,
  }
}
