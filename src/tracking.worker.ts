import { createDetector, infer } from './core/vision'

type WorkerMessage =
  | { type: 'init'; assets: string; localModel: boolean }
  | { type: 'frame'; bitmap: ImageBitmap; time: number }
let detector: Awaited<ReturnType<typeof createDetector>> | undefined
const scope = self as unknown as DedicatedWorkerGlobalScope

scope.onmessage = async ({ data }: MessageEvent<WorkerMessage>) => {
  if (data.type === 'init') {
    try {
      let delegate: 'GPU' | 'CPU' = 'GPU'
      try {
        detector = await createDetector(data.assets, 'GPU', data.localModel, new OffscreenCanvas(640, 480))
      } catch {
        delegate = 'CPU'
        detector = await createDetector(data.assets, 'CPU', data.localModel, new OffscreenCanvas(640, 480))
      }
      scope.postMessage({ type: 'ready', delegate })
    } catch (error) {
      scope.postMessage({ type: 'error', error: String(error) })
    }
    return
  }
  try {
    if (!detector) throw new Error('Hand model is still loading.')
    scope.postMessage({
      type: 'result',
      frame: infer(detector, data.bitmap, data.time, data.bitmap.width / data.bitmap.height),
    })
  } catch (error) {
    scope.postMessage({ type: 'error', error: String(error) })
  } finally {
    data.bitmap.close()
  }
}
