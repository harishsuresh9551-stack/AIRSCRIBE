import type { Point } from './gestures'
import type { Tool } from './preferences'

export type Stroke = {
  tool: Tool
  color: string
  width: number
  points: Point[]
  neon?: boolean
  text?: string
}
export const shapes: Tool[] = ['line', 'rectangle', 'ellipse', 'triangle', 'arrow']
const widthMultipliers: Partial<Record<Tool, number>> = { pencil: 0.55, marker: 2.2, highlighter: 3.3, eraser: 1 }

export function rainbowSample(): Stroke {
  const curves = [
    [
      [0.07, 0.7],
      [0.18, 0.41],
      [0.31, 0.23],
      [0.36, 0.37],
    ],
    [
      [0.36, 0.37],
      [0.4, 0.49],
      [0.36, 0.72],
      [0.46, 0.66],
    ],
    [
      [0.46, 0.66],
      [0.57, 0.6],
      [0.64, 0.24],
      [0.74, 0.41],
    ],
    [
      [0.74, 0.41],
      [0.83, 0.62],
      [0.86, 0.67],
      [0.93, 0.38],
    ],
  ]
  const points = curves.flatMap(([start, first, second, end]) =>
    Array.from({ length: 22 }, (_, index) => {
      const t = index / 21
      const v = 1 - t
      const axis = (i: number) =>
        v ** 3 * start[i] + 3 * v ** 2 * t * first[i] + 3 * v * t ** 2 * second[i] + t ** 3 * end[i]
      return { x: axis(0), y: axis(1) }
    }),
  )
  return { tool: 'rainbow', color: '#32d9ff', width: 8, points, neon: true }
}

function paintNeon(context: CanvasRenderingContext2D, stroke: Stroke, width: number, height: number) {
  const path = new Path2D()
  stroke.points.forEach(({ x, y }, index) => {
    if (index === 0) path.moveTo(x * width, y * height)
    else path.lineTo(x * width, y * height)
  })
  const colors = ['#02edff', '#02c3ff', '#4957ff', '#bf14ff', '#fb04d9', '#ff448a', '#ffab27', '#ffff27']
  const gradient = context.createLinearGradient(width * 0.07, 0, width * 0.93, 0)
  colors.forEach((color, index) => gradient.addColorStop(index / (colors.length - 1), color))
  context.strokeStyle = gradient
  const size = Math.max(6, Math.min(12, height * 0.052))
  for (const layer of [
    { width: 3.4, alpha: 0.28, blur: 1.3 },
    { width: 2.1, alpha: 0.56, blur: 0.63 },
    { width: 1, alpha: 1, blur: 0 },
  ]) {
    context.lineWidth = size * layer.width
    context.globalAlpha = layer.alpha
    context.filter = layer.blur ? `blur(${size * layer.blur}px)` : 'none'
    context.stroke(path)
  }
  const end = stroke.points.at(-1)
  if (!end) return
  const x = end.x * width,
    y = end.y * height
  const glow = context.createRadialGradient(x, y, 1, x, y, size * 2.7)
  glow.addColorStop(0, '#ffffff')
  glow.addColorStop(0.24, '#ffc0ff')
  glow.addColorStop(0.47, '#ff46f2d1')
  glow.addColorStop(1, '#da1eff00')
  context.fillStyle = glow
  context.fillRect(x - size * 3, y - size * 3, size * 6, size * 6)
}

function paintFreehand(context: CanvasRenderingContext2D, stroke: Stroke, width: number, height: number) {
  const { points, tool } = stroke
  const first = points[0]
  const rainbow = tool === 'rainbow'
  let hue = first.x * 360
  const rainbowColor = (angle: number) => `hsl(${angle % 360} 95% 65%)`

  context.beginPath()
  if (points.length === 1) {
    if (rainbow) context.fillStyle = rainbowColor(hue)
    context.arc(first.x * width, first.y * height, context.lineWidth / 2, 0, Math.PI * 2)
    context.fill()
    return
  }

  let from = { x: first.x * width, y: first.y * height }
  context.moveTo(from.x, from.y)
  for (let index = 1; index < points.length; index++) {
    const point = points[index]
    const next = points[index + 1] ?? point
    const to = { x: (point.x + next.x) * width / 2, y: (point.y + next.y) * height / 2 }
    if (rainbow) {
      const length = Math.hypot(to.x - from.x, to.y - from.y)
      if (length > 0.001) {
        const gradient = context.createLinearGradient(from.x, from.y, to.x, to.y)
        gradient.addColorStop(0, rainbowColor(hue))
        hue += length * 1.4
        gradient.addColorStop(1, rainbowColor(hue))
        context.strokeStyle = gradient
      } else context.strokeStyle = rainbowColor(hue)
      context.beginPath()
      context.moveTo(from.x, from.y)
    }
    context.quadraticCurveTo(point.x * width, point.y * height, to.x, to.y)
    if (rainbow) context.stroke()
    from = to
  }
  if (!rainbow) context.stroke()
}

function paintNeonBrush(context: CanvasRenderingContext2D, stroke: Stroke, width: number, height: number) {
  const { points, color } = stroke
  const first = points[0]
  if (!first) return
  const path = new Path2D()
  path.moveTo(first.x * width, first.y * height)
  if (points.length === 1) {
    path.arc(first.x * width, first.y * height, Math.max(1, stroke.width * 0.4), 0, Math.PI * 2)
  } else {
    let from = { x: first.x * width, y: first.y * height }
    for (let index = 1; index < points.length; index++) {
      const point = points[index]
      const next = points[index + 1] ?? point
      const to = { x: ((point.x + next.x) * width) / 2, y: ((point.y + next.y) * height) / 2 }
      path.quadraticCurveTo(point.x * width, point.y * height, to.x, to.y)
      from = to
    }
    void from
  }
  const base = Math.max(2, stroke.width)
  for (const layer of [
    { scale: 2.6, alpha: 0.22, strokeColor: color },
    { scale: 1.5, alpha: 0.48, strokeColor: color },
    { scale: 0.72, alpha: 0.96, strokeColor: '#f6fbff' },
  ]) {
    context.lineWidth = base * layer.scale
    context.globalAlpha = layer.alpha
    context.strokeStyle = layer.strokeColor
    context.stroke(path)
  }
}

function paintTextStamp(context: CanvasRenderingContext2D, stroke: Stroke, width: number, height: number) {
  const first = stroke.points[0]
  if (!first || !stroke.text) return
  const x = first.x * width
  const y = first.y * height
  const fontSize = Math.max(18, Math.min(72, stroke.width * 3.4))
  context.font = `700 ${fontSize}px 'Segoe UI', Inter, system-ui, sans-serif`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  const lines = stroke.text.split('\n')
  const lineHeight = fontSize * 1.25
  const top = y - ((lines.length - 1) * lineHeight) / 2
  lines.forEach((line, index) => {
    const py = top + index * lineHeight
    context.lineWidth = Math.max(4, fontSize * 0.14)
    context.strokeStyle = 'rgba(4, 10, 28, 0.72)'
    context.strokeText(line, x, py)
    context.shadowColor = stroke.color
    context.shadowBlur = 14
    context.fillStyle = stroke.color
    context.fillText(line, x, py)
    context.shadowBlur = 0
  })
}

export function paint(context: CanvasRenderingContext2D, stroke: Stroke, width: number, height: number) {
  const { tool, points, color } = stroke
  const first = points[0]
  if (!first) return
  context.save()
  context.lineCap = 'round'
  context.lineJoin = 'round'
  if (stroke.neon) {
    paintNeon(context, stroke, width, height)
    context.restore()
    return
  }
  if (stroke.text) {
    paintTextStamp(context, stroke, width, height)
    context.restore()
    return
  }
  if (tool === 'neon') {
    paintNeonBrush(context, stroke, width, height)
    context.restore()
    return
  }
  context.lineWidth = stroke.width * (widthMultipliers[tool] ?? 1)
  context.globalAlpha = tool === 'highlighter' ? 0.22 : tool === 'pencil' ? 0.62 : tool === 'marker' ? 0.55 : 1
  context.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over'
  context.strokeStyle = color
  context.fillStyle = color
  if (!shapes.includes(tool)) {
    paintFreehand(context, stroke, width, height)
    context.restore()
    return
  }
  const last = points.at(-1) ?? first
  const x = first.x * width,
    y = first.y * height,
    endX = last.x * width,
    endY = last.y * height
  context.beginPath()
  if (tool === 'rectangle') context.rect(x, y, endX - x, endY - y)
  else if (tool === 'ellipse')
    context.ellipse(
      (x + endX) / 2,
      (y + endY) / 2,
      Math.max(0.1, Math.abs(endX - x) / 2),
      Math.max(0.1, Math.abs(endY - y) / 2),
      0,
      0,
      Math.PI * 2,
    )
  else if (tool === 'triangle') {
    context.moveTo((x + endX) / 2, y)
    context.lineTo(endX, endY)
    context.lineTo(x, endY)
    context.closePath()
  } else if (tool === 'arrow') {
    const angle = Math.atan2(endY - y, endX - x)
    const head = Math.max(12, stroke.width * 2.8)
    context.moveTo(x, y)
    context.lineTo(endX, endY)
    context.moveTo(endX, endY)
    context.lineTo(endX - head * Math.cos(angle - Math.PI / 6), endY - head * Math.sin(angle - Math.PI / 6))
    context.moveTo(endX, endY)
    context.lineTo(endX - head * Math.cos(angle + Math.PI / 6), endY - head * Math.sin(angle + Math.PI / 6))
  } else {
    context.moveTo(x, y)
    context.lineTo(endX, endY)
  }
  context.stroke()
  context.restore()
}
