import { useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { BaseEdge, EdgeLabelRenderer, useReactFlow } from '@xyflow/react'
import type { EdgeProps } from '@xyflow/react'
import { useProjectStore } from '../../store/useProjectStore'
import type { AppEdge } from '../../types'
import { computePipeGeometry } from '../../lib/pipeGeometry'
import type { Point } from '../../lib/pipeGeometry'

/**
 * Ребро схемы с HTML-подписью и одним подвижным средним участком.
 *
 * Стандартный `label` в React Flow рисуется внутри SVG `<text>` и измеряется
 * через `getBBox()`. HTML-разметка внутри SVG даёт нулевой bbox, и подпись
 * получает `visibility: hidden`. Поэтому подпись выводится отдельным
 * HTML-слоем через `EdgeLabelRenderer`.
 */
export function PipeEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  markerStart,
  style,
  label,
  selected,
  data,
}: EdgeProps<AppEdge>) {
  const updateEdgeRoute = useProjectStore((state) => state.updateEdgeRoute)
  const updateEdgeLabelOffset = useProjectStore((state) => state.updateEdgeLabelOffset)
  const selectEdge = useProjectStore((state) => state.selectEdge)
  const snapRadius = useProjectStore((state) => state.project.settings.snapRadius)
  // Масштаб читаем только в момент жеста: подписка на viewport заставляла
  // каждое ребро перерисовываться на каждом кадре панорамирования.
  const { getZoom } = useReactFlow()
  const [labelPreview, setLabelPreview] = useState<Point | null>(null)
  const [labelHovered, setLabelHovered] = useState(false)
  const [preview, setPreview] = useState<Point | null>(null)
  const latestRef = useRef<Point | null>(null)
  const dragRef = useRef<{
    startClient: number
    startValue: number
    axis: 'x' | 'y'
    moved: boolean
  } | null>(null)

  const storedOffset = data?.routeOffset ?? { x: 0, y: 0 }
  const offset = preview ?? storedOffset
  const storedLabelOffset = data?.labelOffset ?? { x: 0, y: 0 }
  const labelOffset = labelPreview ?? storedLabelOffset
  const { labelAnchor, handlePoint, movableAxis, movable, path: edgePath } =
    computePipeGeometry({
      sourceX,
      sourceY,
      targetX,
      targetY,
      sourcePosition,
      targetPosition,
      routeOffset: offset,
      snapRadius,
    })

  const startLabelDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.stopPropagation()
    event.preventDefault()
    selectEdge(id)

    const startX = event.clientX
    const startY = event.clientY
    const startOffset = labelOffset
    const zoom = getZoom()
    let moved = false
    let latest = startOffset

    const move = (moveEvent: PointerEvent) => {
      const deltaX = (moveEvent.clientX - startX) / zoom
      const deltaY = (moveEvent.clientY - startY) / zoom
      if (Math.abs(deltaX) > 0.5 || Math.abs(deltaY) > 0.5) moved = true
      latest = {
        x: startOffset.x + deltaX,
        y: startOffset.y + deltaY,
      }
      setLabelPreview(latest)
    }

    const finish = (cancelled = false) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('blur', onCancel)
      setLabelPreview(null)
      if (!cancelled && moved) updateEdgeLabelOffset(id, latest)
    }

    const onUp = () => finish()
    // Отмена жеста (например, браузер забрал указатель) не должна оставлять
    // подпись «приклеенной» к курсору и не должна сохранять смещение.
    const onCancel = () => finish(true)

    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('blur', onCancel)
  }

  const startShelfDrag = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !movableAxis || !handlePoint) return
    event.stopPropagation()
    event.preventDefault()

    const axis = movableAxis
    const startValue = axis === 'x' ? offset.x : offset.y
    const zoom = getZoom()
    const drag = {
      startClient: axis === 'x' ? event.clientX : event.clientY,
      startValue,
      axis,
      moved: false,
    }
    dragRef.current = drag
    latestRef.current = null

    const move = (moveEvent: PointerEvent) => {
      const client = axis === 'x' ? moveEvent.clientX : moveEvent.clientY
      const delta = (client - drag.startClient) / zoom
      if (Math.abs(delta) > 0.5) drag.moved = true
      const value = drag.startValue + delta
      const next = axis === 'x' ? { x: value, y: 0 } : { x: 0, y: value }
      latestRef.current = next
      setPreview(next)
    }

    const finish = (cancelled = false) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('blur', onCancel)
      const next = latestRef.current
      const moved = dragRef.current?.moved
      dragRef.current = null
      latestRef.current = null
      setPreview(null)
      if (!cancelled && moved && next) updateEdgeRoute(id, next)
    }

    const onUp = () => finish()
    const onCancel = () => finish(true)

    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('blur', onCancel)
  }

  const labelPoint = {
    x: labelAnchor.x + labelOffset.x,
    y: labelAnchor.y + labelOffset.y,
  }
  const draggingLabel = labelPreview !== null
  const labelMoved =
    Math.abs(labelOffset.x) > 0.5 || Math.abs(labelOffset.y) > 0.5
  const showLeader = Boolean(label) && (draggingLabel || labelMoved)
  const emphasizeLabel = draggingLabel || labelHovered
  const emphasizeEdge = emphasizeLabel || selected
  const leaderColor = emphasizeLabel ? '#1d4ed8' : '#64748b'
  const edgeStyle = emphasizeEdge
    ? {
        ...style,
        stroke: '#1d4ed8',
      }
    : style

  return (
    <>
      <BaseEdge
        path={edgePath}
        markerEnd={markerEnd}
        markerStart={markerStart}
        style={edgeStyle}
      />
      {showLeader ? (
        <EdgeLabelRenderer>
          <svg
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: 1,
              height: 1,
              overflow: 'visible',
              pointerEvents: 'none',
              zIndex: 5,
            }}
          >
            <line
              x1={labelPoint.x}
              y1={labelPoint.y}
              x2={labelAnchor.x}
              y2={labelAnchor.y}
              stroke={leaderColor}
              strokeWidth={emphasizeLabel ? 2.5 : 2}
              strokeDasharray="5 4"
              opacity={1}
            />
            <circle
              cx={labelAnchor.x}
              cy={labelAnchor.y}
              r={emphasizeLabel ? 4 : 3.5}
              fill={leaderColor}
            />
          </svg>
        </EdgeLabelRenderer>
      ) : null}
      {label ? (
        <EdgeLabelRenderer>
          <div
            className={`edge-label-wrap nopan nodrag${draggingLabel ? ' is-dragging' : ''}`}
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelPoint.x}px, ${labelPoint.y}px)`,
            }}
            onPointerDown={startLabelDrag}
            onPointerEnter={() => setLabelHovered(true)}
            onPointerLeave={() => setLabelHovered(false)}
            title="Перетащите подпись, чтобы сместить её от связи"
          >
            {label}
          </div>
        </EdgeLabelRenderer>
      ) : null}
      {selected && movable && handlePoint ? (
        <EdgeLabelRenderer>
          <button
            type="button"
            className="edge-segment-handle nodrag nopan"
            style={{
              transform: `translate(${handlePoint.x}px, ${handlePoint.y}px) translate(-50%, -50%)`,
              cursor: movableAxis === 'x' ? 'ew-resize' : 'ns-resize',
            }}
            onPointerDown={startShelfDrag}
            aria-label="Сместить средний участок связи"
            title="Сместить средний участок"
          />
        </EdgeLabelRenderer>
      ) : null}
    </>
  )
}
