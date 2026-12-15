const stalePresentationTime = 160
const minFrameInterval = 12

export function watchCameraFrames(video: HTMLVideoElement, consume: (time: number) => boolean) {
  let stopped = false
  let presentedAt = -Infinity
  let acceptedAt = -Infinity
  let acceptedMediaTime = -Infinity
  let frameCallback = 0
  let timer = 0
  let animationFrame = 0

  const submit = (time: number, mediaTime: number) => {
    if (document.hidden || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
      mediaTime <= acceptedMediaTime || time - acceptedAt < minFrameInterval) return
    if (consume(time)) {
      acceptedAt = time
      acceptedMediaTime = mediaTime
    }
  }
  const observe: VideoFrameRequestCallback = (time, frame) => {
    if (stopped) return
    frameCallback = video.requestVideoFrameCallback(observe)
    presentedAt = time
    submit(time, frame.mediaTime)
  }
  const pollUnpresented = () => {
    if (stopped) return
    timer = window.setTimeout(pollUnpresented, 75)
    const now = performance.now()
    // When another workspace page hides the preview, the video stream may still advance.
    if (now - presentedAt >= stalePresentationTime) submit(now, video.currentTime)
  }
  const animate = (time: number) => {
    if (stopped) return
    animationFrame = requestAnimationFrame(animate)
    submit(time, video.currentTime)
  }

  if (typeof video.requestVideoFrameCallback === 'function') {
    frameCallback = video.requestVideoFrameCallback(observe)
    timer = window.setTimeout(pollUnpresented, 75)
  } else animationFrame = requestAnimationFrame(animate)

  return () => {
    stopped = true
    video.cancelVideoFrameCallback?.(frameCallback)
    cancelAnimationFrame(animationFrame)
    window.clearTimeout(timer)
  }
}
