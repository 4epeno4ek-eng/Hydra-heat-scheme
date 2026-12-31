import { memo, useEffect, useMemo, useRef, useState } from 'react'
import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  ViewportPortal,
  getNodesBounds,
  useNodes,
  useReactFlow,
  useStore,
} from '@xyflow/react'
import type { NodeTypes, EdgeTypes } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { DEFAULT_HIGHLIGHT_COLOR, NETWORK_COLORS, NETWORK_LABELS } from '../constants'
import {
  EMPTY_BACKDROP_FRAME,
  backdropFrameForBounds,
  normalizeBackgroundScale,
  normalizeBackgroundTransparency,
} from '../lib/canvasBackground'
import type { CanvasBounds } from '../lib/canvasBackground'
import { buildEdgeLabels } from '../lib/canvasLabels'
import type { LabelLine } from '../lib/canvasLabels'
import { registerNodesGetter } from '../lib/flowRegistry'
import { useProjectStore } from '../store/useProjectStore'
import type { AppEdge, NetworkKind } from '../types'
import { CanvasMiniMap } from './CanvasMiniMap'
import { PipeEdge } from './edges/PipeEdge'
import { CommentNode } from './nodes/CommentNode'
import { ConsumerNode } from './nodes/ConsumerNode'
import { JunctionNode } from './nodes/JunctionNode'
import { SourceNode } from './nodes/SourceNode'

const nodeTypes = {
  source: SourceNode,
  consumer: ConsumerNode,
  junction: JunctionNode,
  comment: CommentNode,
} satisfies NodeTypes

const edgeTypes = {
  pipe: PipeEdge,
} satisfies EdgeTypes

/**
 * Подложка живёт в системе координат схемы, поэтому панорамируется и
 * масштабируется вместе с узлами. При экспорте PDF она скрывается.
 */
function CanvasBackdrop({
  image,
  scale,
  transparency,
}: {
  image: string
  scale: number
  transparency: number
}) {
  const nodes = useNodes()
  const [frame, setFrame] = useState<CanvasBounds>(() => ({ ...EMPTY_BACKDROP_FRAME }))
  const fitted = useRef<{ image: string; withNodes: boolean } | null>(null)

  useEffect(() => {
    const hasNodes = nodes.length > 0
    const measured = nodes.every(
      (node) => (node.measured?.width ?? 0) > 0 && (node.measured?.height ?? 0) > 0,
    )
    if (hasNodes && !measured) return

    const previous = fitted.current
    if (previous?.image === image && (previous.withNodes || !hasNodes)) return

    setFrame(
      hasNodes
        ? backdropFrameForBounds(getNodesBounds(nodes))
        : { ...EMPTY_BACKDROP_FRAME },
    )
    fitted.current = { image, withNodes: hasNodes }
  }, [image, nodes])

  return (
    <ViewportPortal>
      <div
        className="canvas-backdrop"
        style={{
          left: frame.x,
          top: frame.y,
          width: frame.width,
          height: frame.height,
          backgroundImage: `url("${image}")`,
          opacity: 1 - normalizeBackgroundTransparency(transparency) / 100,
          transform: `scale(${normalizeBackgroundScale(scale) / 100})`,
        }}
        aria-hidden="true"
      />
    </ViewportPortal>
  )
}

const SEVERITY_COLORS = {
  ok: '#2563eb',
  warning: '#d97706',
  error: '#dc2626',
} as const

function EdgeLabel({ lines }: { lines: LabelLine[] }) {
  return (
    <div className="edge-label">
      {lines.map((line, index) => (
        <div
          key={`${line.network}-${index}`}
          className={`edge-label-line ${line.network}${line.muted ? ' muted' : ''}`}
          style={{ color: NETWORK_COLORS[line.network] }}
        >
          {line.muted ? null : <b>{NETWORK_LABELS[line.network]}</b>}
          {line.dn ? (
            <span className="edge-label-dn">
              {line.dn}
              {line.autoDn ? <span className="auto-dn-mark">*</span> : null}
            </span>
          ) : null}
          {line.text ? <span>{line.text}</span> : null}
        </div>
      ))}
    </div>
  )
}

export const Canvas = memo(function Canvas() {
  const nodes = useProjectStore((state) => state.project.nodes)
  const edges = useProjectStore((state) => state.project.edges)
  const result = useProjectStore((state) => state.result)
  const density = useProjectStore((state) => state.project.settings.density)
  const backgroundImage = useProjectStore((state) => state.project.backgroundImage)
  const backgroundScale = useProjectStore((state) => state.project.backgroundScale)
  const backgroundTransparency = useProjectStore(
    (state) => state.project.backgroundTransparency,
  )
  const networkView = useProjectStore((state) => state.networkView)
  const canvasResultMode = useProjectStore((state) => state.canvasResultMode)
  const snapRadiusPreview = useProjectStore((state) => state.snapRadiusPreview)
  const clearSnapRadiusPreview = useProjectStore(
    (state) => state.clearSnapRadiusPreview,
  )
  const effectiveResultMode =
    result && result.errors.length === 0 ? canvasResultMode : 'full'
  const onNodesChange = useProjectStore((state) => state.onNodesChange)
  const onEdgesChange = useProjectStore((state) => state.onEdgesChange)
  const connect = useProjectStore((state) => state.connect)
  const reconnectEdge = useProjectStore((state) => state.reconnectEdge)
  const selectNode = useProjectStore((state) => state.selectNode)
  const selectEdge = useProjectStore((state) => state.selectEdge)
  const clearSelection = useProjectStore((state) => state.clearSelection)
  const addComment = useProjectStore((state) => state.addComment)
  const [placingComment, setPlacingComment] = useState(false)
  const [snapPreviewVisible, setSnapPreviewVisible] = useState(false)
  const { fitView, getNodes, screenToFlowPosition } = useReactFlow()
  // Нужен только масштаб (для круга радиуса привязки). useViewport() подписывает
  // на весь viewport и перерисовывал весь холст на каждом кадре панорамирования.
  const canvasZoom = useStore((state) => state.transform[2])
  const schematicNodeCount = useMemo(
    () => nodes.filter((node) => node.type !== 'comment').length,
    [nodes],
  )
  const previousCount = useRef(schematicNodeCount)

  useEffect(() => {
    if (!snapRadiusPreview) return
    setSnapPreviewVisible(true)
    const timer = window.setTimeout(() => {
      setSnapPreviewVisible(false)
      // Подсказка одноразовая: без сброса круг оставался в разметке навсегда.
      clearSnapRadiusPreview()
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [snapRadiusPreview, clearSnapRadiusPreview])

  useEffect(() => {
    // В PDF попадают только комментарии с включённой печатью.
    registerNodesGetter(() =>
      getNodes().filter(
        (node) =>
          node.type !== 'comment' ||
          (node.data as { printInPdf?: boolean } | undefined)?.printInPdf === true,
      ),
    )
  }, [getNodes])

  useEffect(() => {
    if (schematicNodeCount > previousCount.current) {
      void fitView({ padding: 0.3, maxZoom: 1.15, duration: 200 })
    }
    previousCount.current = schematicNodeCount
  }, [schematicNodeCount, fitView])

  useEffect(() => {
    if (!placingComment) return
    const cancel = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPlacingComment(false)
    }
    window.addEventListener('keydown', cancel)
    return () => window.removeEventListener('keydown', cancel)
  }, [placingComment])

  const resultByEdge = useMemo(
    () => new Map((result?.edges ?? []).map((item) => [item.edgeId, item])),
    [result],
  )

  const displayEdges = useMemo<AppEdge[]>(() => {
    const visible = (network: NetworkKind) =>
      networkView === 'both' || networkView === network

    return edges.map((edge) => {
      const illustrative = edge.data?.kind === 'illustration'
      const item = resultByEdge.get(edge.id)
      const { lines, severity } = buildEdgeLabels({
        edge,
        item,
        mode: effectiveResultMode,
        isNetworkVisible: visible,
        density,
      })

      const highlighted = edge.data?.highlighted === true
      const color = highlighted
        ? (edge.data?.highlightColor ?? DEFAULT_HIGHLIGHT_COLOR)
        : illustrative
          ? '#64748b'
          : item
            ? SEVERITY_COLORS[severity]
            : '#94a3b8'
      const reversed = item ? item.fromNodeId !== edge.source : false
      const marker = {
        type: MarkerType.ArrowClosed,
        color,
        width: highlighted ? 28 : 14,
        height: highlighted ? 28 : 14,
        ...(highlighted ? { markerUnits: 'userSpaceOnUse' as const } : {}),
      }
      return {
        ...edge,
        type: 'pipe',
        label: lines.length > 0 ? <EdgeLabel lines={lines} /> : undefined,
        style: {
          stroke: color,
          strokeWidth: highlighted ? 4.5 : 2,
          strokeDasharray: illustrative ? '7 5' : undefined,
        },
        markerEnd: reversed ? undefined : marker,
        markerStart: reversed ? marker : undefined,
      } as AppEdge
    })
  }, [density, edges, effectiveResultMode, resultByEdge, networkView])

  return (
    <main className="center">
      <div
        className={`canvas-wrap${placingComment ? ' comment-placement' : ''}`}
      >
        {snapRadiusPreview ? (
          <div
            className={`snap-radius-hud${snapPreviewVisible ? ' visible' : ''}`}
            aria-hidden="true"
          >
            <span
              className="snap-radius-circle"
              style={{
                width: snapRadiusPreview.radius * 2 * canvasZoom,
                height: snapRadiusPreview.radius * 2 * canvasZoom,
              }}
            />
            <em>Ø {snapRadiusPreview.radius * 2} px схемы</em>
          </div>
        ) : null}
        <ReactFlow
          nodes={nodes}
          edges={displayEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={connect}
          onReconnect={reconnectEdge}
          reconnectRadius={6}
          onNodeClick={(_, node) => selectNode(node.id)}

          onEdgeClick={(_, edge) => selectEdge(edge.id)}
          onPaneClick={(event) => {
            if (!placingComment) {
              clearSelection()
              return
            }
            const point = screenToFlowPosition({
              x: event.clientX,
              y: event.clientY,
            })
            addComment({ x: point.x - 110, y: point.y - 55 })
            setPlacingComment(false)
          }}
          onInit={(instance) => {
            void instance.fitView({ padding: 0.25, maxZoom: 1.15 })
          }}
          minZoom={0.15}
          maxZoom={2.5}
          snapToGrid
          snapGrid={[10, 10]}
          deleteKeyCode={['Delete', 'Backspace']}
          defaultEdgeOptions={{ type: 'pipe' }}
        >
          {backgroundImage && (
            <CanvasBackdrop
              image={backgroundImage}
              scale={backgroundScale ?? 100}
              transparency={backgroundTransparency ?? 50}
            />
          )}
          <Background gap={18} size={1.2} color="#d7e0ec" />
          <Controls showInteractive={false} />
          <CanvasMiniMap />
        </ReactFlow>
        <button
          className={`btn btn-sm canvas-comment-add${placingComment ? ' active' : ''}`}
          onClick={() => setPlacingComment((value) => !value)}
          title={
            placingComment
              ? 'Кликните по нужному месту холста или нажмите Esc'
              : 'Добавить текстовый комментарий на холст'
          }
        >
          {placingComment ? 'Кликните по холсту' : '+ Комментарий'}
        </button>
        <div className="canvas-legend">
          <span>
            <i className="legend-dot in" /> вход
          </span>
          <span>
            <i className="legend-dot out" /> выход
          </span>
          <span className="legend-sep" />
          <span>
            <i className="legend-line heating" /> ЦО
          </span>
          <span>
            <i className="legend-line dhw" /> ГВС
          </span>
          <span>
            <i className="legend-line ventilation" /> ВЕНТ
          </span>
          <span className="legend-sep" />
          <span>
            <i className="legend-line illustration" /> иллюстрация
          </span>
        </div>
        {nodes.length === 0 && (
          <div className="canvas-empty">
            <b>Схема пуста</b>
            <span>Добавьте источник тепла и потребителей на левой панели</span>
          </div>
        )}
      </div>
    </main>
  )
})
