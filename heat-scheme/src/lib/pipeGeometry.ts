import type { Position } from '@xyflow/react'

export interface Point {
  x: number
  y: number
}

export interface PipeGeometryInput {
  sourceX: number
  sourceY: number
  targetX: number
  targetY: number
  sourcePosition: Position
  targetPosition: Position
  routeOffset: { x: number; y: number }
  snapRadius: number
}

export interface PipeGeometry {
  points: Point[]
  /** Точка, к которой привязана карточка результатов. */
  labelAnchor: Point
  /** Середина подвижной полки; null — полку двигать нельзя. */
  handlePoint: Point | null
  movableAxis: 'x' | 'y' | null
  movable: boolean
  path: string
}

export function handleDirection(position: Position): Point {
  switch (position) {
    case 'left':
      return { x: -1, y: 0 }
    case 'right':
      return { x: 1, y: 0 }
    case 'top':
      return { x: 0, y: -1 }
    case 'bottom':
      return { x: 0, y: 1 }
    default:
      return { x: 0, y: 0 }
  }
}

function segmentLength(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

export function orthogonalPath(points: Point[], radius = 5): string {
  const filtered = points.filter(
    (point, index) =>
      index === 0 ||
      Math.abs(point.x - points[index - 1].x) > 0.01 ||
      Math.abs(point.y - points[index - 1].y) > 0.01,
  )
  if (filtered.length < 2) return ''

  let path = `M${filtered[0].x},${filtered[0].y}`
  for (let index = 1; index < filtered.length - 1; index += 1) {
    const previous = filtered[index - 1]
    const current = filtered[index]
    const next = filtered[index + 1]
    const inLength = segmentLength(previous, current)
    const outLength = segmentLength(current, next)
    const corner = Math.min(radius, inLength / 2, outLength / 2)
    const before = {
      x: current.x + ((previous.x - current.x) * corner) / inLength,
      y: current.y + ((previous.y - current.y) * corner) / inLength,
    }
    const after = {
      x: current.x + ((next.x - current.x) * corner) / outLength,
      y: current.y + ((next.y - current.y) * corner) / outLength,
    }
    path += ` L${before.x},${before.y} Q${current.x},${current.y} ${after.x},${after.y}`
  }
  const last = filtered[filtered.length - 1]
  return `${path} L${last.x},${last.y}`
}

/**
 * Строит ортогональную трассу связи ровно так, как её рисует PipeEdge.
 * Вынесено из компонента, чтобы тем же расчётом пользовался экспорт в DXF.
 */
export function computePipeGeometry({
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  routeOffset,
  snapRadius,
}: PipeGeometryInput): PipeGeometry {
  const sourceDir = handleDirection(sourcePosition)
  const targetDir = handleDirection(targetPosition)
  const sourceHorizontal = sourceDir.x !== 0
  const targetHorizontal = targetDir.x !== 0
  const zRoute = sourceHorizontal === targetHorizontal
  const movableAxis: 'x' | 'y' | null = zRoute
    ? sourceHorizontal
      ? 'x'
      : 'y'
    : null

  const routeOffsetValue =
    movableAxis === 'x'
      ? routeOffset.x
      : movableAxis === 'y'
        ? routeOffset.y
        : 0
  const straightTolerance = snapRadius * 2

  const points: Point[] = []
  let labelX = (sourceX + targetX) / 2
  let labelY = (sourceY + targetY) / 2
  let handlePoint: Point | null = null

  if (zRoute && sourceHorizontal) {
    const straightHorizontal = Math.abs(targetY - sourceY) <= straightTolerance
    if (straightHorizontal) {
      points.push({ x: sourceX, y: sourceY }, { x: targetX, y: targetY })
      labelX = (sourceX + targetX) / 2
      labelY = (sourceY + targetY) / 2
    } else {
      const sameDirection = sourceDir.x === targetDir.x
      const baseX = sameDirection
        ? sourceDir.x > 0
          ? Math.max(sourceX, targetX) + 40
          : Math.min(sourceX, targetX) - 40
        : (sourceX + targetX) / 2
      const bendX = baseX + routeOffsetValue
      points.push(
        { x: sourceX, y: sourceY },
        { x: bendX, y: sourceY },
        { x: bendX, y: targetY },
        { x: targetX, y: targetY },
      )
      labelX = bendX
      labelY = (sourceY + targetY) / 2
      handlePoint = { x: bendX, y: (sourceY + targetY) / 2 }
    }
  } else if (zRoute) {
    const sameDirection = sourceDir.y === targetDir.y
    const baseY = sameDirection
      ? sourceDir.y > 0
        ? Math.max(sourceY, targetY) + 40
        : Math.min(sourceY, targetY) - 40
      : (sourceY + targetY) / 2
    const bendY = baseY + routeOffsetValue
    const straightVertical = Math.abs(sourceX - targetX) <= straightTolerance
    if (straightVertical) {
      points.push({ x: sourceX, y: sourceY }, { x: targetX, y: targetY })
      labelX = (sourceX + targetX) / 2
      labelY = (sourceY + targetY) / 2
    } else {
      points.push(
        { x: sourceX, y: sourceY },
        { x: sourceX, y: bendY },
        { x: targetX, y: bendY },
        { x: targetX, y: targetY },
      )
      labelX = (sourceX + targetX) / 2
      labelY = bendY
      handlePoint = { x: (sourceX + targetX) / 2, y: bendY }
    }
  } else if (sourceHorizontal) {
    const corner = { x: targetX, y: sourceY }
    points.push({ x: sourceX, y: sourceY }, corner, { x: targetX, y: targetY })
    if (Math.abs(targetX - sourceX) >= Math.abs(targetY - sourceY)) {
      labelX = (sourceX + targetX) / 2
      labelY = sourceY
    } else {
      labelX = targetX
      labelY = (sourceY + targetY) / 2
    }
  } else {
    const corner = { x: sourceX, y: targetY }
    points.push({ x: sourceX, y: sourceY }, corner, { x: targetX, y: targetY })
    if (Math.abs(targetY - sourceY) >= Math.abs(targetX - sourceX)) {
      labelX = sourceX
      labelY = (sourceY + targetY) / 2
    } else {
      labelX = (sourceX + targetX) / 2
      labelY = targetY
    }
  }

  const movable =
    movableAxis !== null &&
    handlePoint !== null &&
    ((movableAxis === 'x' && Math.abs(targetY - sourceY) > 8) ||
      (movableAxis === 'y' && Math.abs(targetX - sourceX) > 8))

  return {
    points,
    labelAnchor: { x: labelX, y: labelY },
    handlePoint,
    movableAxis,
    movable,
    path: orthogonalPath(points),
  }
}
