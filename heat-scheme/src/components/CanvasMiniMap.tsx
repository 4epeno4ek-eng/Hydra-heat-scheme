import { useCallback, useMemo, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useEdges, useNodes, useReactFlow, useStore, useViewport } from '@xyflow/react'
import type { Node } from '@xyflow/react'

const WIDTH = 210
const HEIGHT = 140
const PADDING = 24

const NODE_COLORS: Record<string, string> = {
  source: '#1d4ed8',
  consumer: '#0ea5e9',
  junction: '#64748b',
}

const FALLBACK_SIZE: Record<string, { width: number; height: number }> = {
  source: { width: 190, height: 96 },
  consumer: { width: 212, height: 132 },
  junction: { width: 120, height: 44 },
}

interface Rect {
  x: number
  y: number
  width: number
  height: number
}

function nodeRect(node: Node): Rect {
  const fallback = FALLBACK_SIZE[node.type ?? 'junction'] ?? FALLBACK_SIZE.junction
  return {
    x: node.position.x,
    y: node.position.y,
    width: node.measured?.width ?? node.width ?? fallback.width,
    height: node.measured?.height ?? node.height ?? fallback.height,
  }
}

/**
 * Миникарта схемы.
 *
 * Штатный `MiniMap` из React Flow рисует только узлы и маску — рёбер в нём нет
 * (нет ни слоя для них, ни слота для своих элементов). Поэтому карта собрана
 * вручную: узлы и связи берутся из того же стора, что и холст, и рисуются
 * в одной системе координат, так что расхождений с основной схемой нет.
 */
export function CanvasMiniMap() {
  const nodes = useNodes()
  const edges = useEdges()
  const viewport = useViewport()
  const flowWidth = useStore((state) => state.width)
  const flowHeight = useStore((state) => state.height)
  const { setCenter } = useReactFlow()

  const svgRef = useRef<SVGSVGElement | null>(null)
  const dragging = useRef(false)

  const rectById = useMemo(() => {
    const map = new Map<string, Rect>()
    for (const node of nodes) map.set(node.id, nodeRect(node))
    return map
  }, [nodes])

  const viewBox = useMemo(() => {
    const rects = [...rectById.values()]
    let minX = 0
    let minY = 0
    let maxX = 400
    let maxY = 300

    if (rects.length > 0) {
      minX = Infinity
      minY = Infinity
      maxX = -Infinity
      maxY = -Infinity
      for (const rect of rects) {
        minX = Math.min(minX, rect.x)
        minY = Math.min(minY, rect.y)
        maxX = Math.max(maxX, rect.x + rect.width)
        maxY = Math.max(maxY, rect.y + rect.height)
      }
    }

    const contentWidth = Math.max(maxX - minX, 1) + PADDING * 2
    const contentHeight = Math.max(maxY - minY, 1) + PADDING * 2
    const boxAspect = WIDTH / HEIGHT

    let width = contentWidth
    let height = contentHeight
    if (width / height < boxAspect) width = height * boxAspect
    else height = width / boxAspect

    return {
      x: (minX + maxX) / 2 - width / 2,
      y: (minY + maxY) / 2 - height / 2,
      width,
      height,
    }
  }, [rectById])

  const viewRect = {
    x: -viewport.x / viewport.zoom,
    y: -viewport.y / viewport.zoom,
    width: flowWidth / viewport.zoom,
    height: flowHeight / viewport.zoom,
  }

  // Элементы миникарты зависят только от схемы, а не от viewport. Без
  // мемоизации панорамирование/перетаскивание миникарты заново создавало
  // сотни <line>/<rect> на каждом кадре.
  const edgeShapes = useMemo(
    () =>
      edges.map((edge) => {
        const source = rectById.get(edge.source)
        const target = rectById.get(edge.target)
        if (!source || !target) return null
        const stroke = edge.style?.stroke
        return (
          <line
            key={edge.id}
            x1={source.x + source.width / 2}
            y1={source.y + source.height / 2}
            x2={target.x + target.width / 2}
            y2={target.y + target.height / 2}
            stroke={typeof stroke === 'string' ? stroke : '#94a3b8'}
            strokeWidth={1.6}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            opacity={0.85}
          />
        )
      }),
    [edges, rectById],
  )

  const nodeShapes = useMemo(
    () =>
      nodes
        .filter((node) => node.type !== 'comment')
        .map((node) => {
          const rect = nodeRect(node)
          return (
            <rect
              key={node.id}
              x={rect.x}
              y={rect.y}
              width={rect.width}
              height={rect.height}
              rx={6}
              ry={6}
              fill={NODE_COLORS[node.type ?? ''] ?? '#94a3b8'}
              fillOpacity={node.selected ? 1 : 0.82}
              stroke="#ffffff"
              strokeWidth={1.2}
              vectorEffect="non-scaling-stroke"
            />
          )
        }),
    [nodes],
  )

  const centerAt = useCallback(
    (clientX: number, clientY: number) => {
      const svg = svgRef.current
      if (!svg) return
      const box = svg.getBoundingClientRect()
      if (box.width === 0 || box.height === 0) return
      const x = viewBox.x + ((clientX - box.left) / box.width) * viewBox.width
      const y = viewBox.y + ((clientY - box.top) / box.height) * viewBox.height
      setCenter(x, y, { zoom: viewport.zoom, duration: 0 })
    },
    [setCenter, viewBox, viewport.zoom],
  )

  const handlePointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    event.preventDefault()
    dragging.current = true
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // ������������� ������� ����� ������ ��� ��������� ���������
    }
    centerAt(event.clientX, event.clientY)
  }

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (dragging.current) centerAt(event.clientX, event.clientY)
  }

  const handlePointerUp = (event: ReactPointerEvent<SVGSVGElement>) => {
    dragging.current = false
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }
    } catch {
      // ��. ���������� pointerdown
    }
  }

  return (
    <div className="scheme-minimap" aria-label="Миникарта схемы">
      <svg
        ref={svgRef}
        viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
        preserveAspectRatio="none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <g>{edgeShapes}</g>
        <g>{nodeShapes}</g>
        <rect
          className="scheme-minimap-viewport"
          x={viewRect.x}
          y={viewRect.y}
          width={viewRect.width}
          height={viewRect.height}
          rx={3}
          fill="rgba(15, 23, 42, 0.06)"
          stroke="#334155"
          strokeWidth={1.4}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  )
}
