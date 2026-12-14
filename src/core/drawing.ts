import type { Point } from './gestures'
import type { Tool } from './preferences'

export type Stroke = { tool: Tool; color: string; width: number; points: Point[] }
export const shapes: Tool[] = ['line', 'rectangle', 'ellipse', 'triangle']
const widthMultipliers: Partial<Record<Tool, number>> = { pencil: 0.55, marker: 2.2, highlighter: 3.3, eraser: 3 }

export function paint(
  context: CanvasRenderingContext2D,
  stroke: Stroke,
  width: number,
  height: number,
  segment?: number,
) {
  const { tool, points, color } = stroke
  const first = points[0]
  if (!first) return
  context.save()
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.lineWidth = stroke.width * (widthMultipliers[tool] ?? 1)
  context.globalAlpha = tool === 'highlighter' ? 0.22 : tool === 'pencil' ? 0.62 : tool === 'marker' ? 0.55 : 1
  context.globalCompositeOperation = tool === 'eraser' ? 'destination-out' : 'source-over'
  context.strokeStyle = color
  context.fillStyle = color
  const drawSegment = (index: number) => {
    const from = points[Math.max(0, index - 1)],
      to = points[index]
    if (!to) return
    if (tool === 'rainbow')
      context.strokeStyle = context.fillStyle = `hsl(${(index * 13 + first.x * 360) % 360}, 95%, 65%)`
    context.beginPath()
    if (!index) {
      context.arc(to.x * width, to.y * height, context.lineWidth / 2, 0, Math.PI * 2)
      context.fill()
    } else {
      context.moveTo(from.x * width, from.y * height)
      context.lineTo(to.x * width, to.y * height)
      context.stroke()
    }
  }
  if (!shapes.includes(tool)) {
    if (segment === undefined) points.forEach((_, index) => drawSegment(index))
    else drawSegment(segment)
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
  } else {
    context.moveTo(x, y)
    context.lineTo(endX, endY)
  }
  context.stroke()
  context.restore()
}
