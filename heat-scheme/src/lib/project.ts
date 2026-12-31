import type {
  AppNode,
  ConsumerData,
  CommentNodeType,
  ConsumerNodeType,
  ConsumerType,
  EdgeKind,
  JunctionData,
  JunctionNodeType,
  NetworkKind,
  PipeData,
  Project,
  SourceNodeType,
} from '../types'
import {
  CONSUMER_TYPE_DHW_COEFFICIENTS,
  DEFAULT_HIGHLIGHT_COLOR,
  DEFAULT_PIPE_LENGTH,
  DEFAULT_SETTINGS,
  DEFAULT_SNAP_RADIUS,
  SNAP_RADIUS_MAX,
  SNAP_RADIUS_MIN,
  LEGACY_CONSUMER_TYPE_MAP,
  defaultDHWCoefficient,
} from '../constants'
import {
  normalizeBackgroundScale,
  normalizeBackgroundTransparency,
} from './canvasBackground'

/** Пустые данные участка: обе трубы подбираются автоматически. */
export function createPipeData(
  length = DEFAULT_PIPE_LENGTH,
  kind: EdgeKind = 'pipe',
): PipeData {
  return withPipeDefaults({ length, kind })
}

/**
 * Приводит данные участка к полному виду и применяет изменения.
 * Старые файлы и частично заполненные связи не должны терять поля.
 */
export function withPipeDefaults(
  data: Partial<PipeData> | undefined,
  patch: Partial<PipeData> = {},
): PipeData {
  return {
    kind: data?.kind === 'illustration' ? 'illustration' : 'pipe',
    highlighted: data?.highlighted === true,
    highlightColor: data?.highlightColor ?? DEFAULT_HIGHLIGHT_COLOR,
    hideResultsOnCanvas: data?.hideResultsOnCanvas === true,
    routeOffset: data?.routeOffset ?? { x: 0, y: 0 },
    labelOffset: data?.labelOffset ?? { x: 0, y: 0 },
    manualDnHeating: data?.manualDnHeating ?? null,
    manualDnDHW: data?.manualDnDHW ?? null,
    manualDnVentilation: data?.manualDnVentilation ?? null,
    length: data?.length ?? DEFAULT_PIPE_LENGTH,
    ...patch,
  }
}

/** Заданный вручную диаметр участка для выбранной сети. */
export function edgeManualDn(
  data: Partial<PipeData> | undefined,
  network: NetworkKind,
): number | null {
  if (!data) return null
  if (network === 'heating') return data.manualDnHeating ?? null
  if (network === 'dhw') return data.manualDnDHW ?? null
  return data.manualDnVentilation ?? null
}

export function uid(): string {
  return crypto.randomUUID()
}

export function createSourceNode(position: { x: number; y: number }, name = ''): SourceNodeType {
  return {
    id: uid(),
    type: 'source',
    position,
    data: { kind: 'source', name },
  }
}

export function createConsumerNode(
  position: { x: number; y: number },
  name: string,
): ConsumerNodeType {
  const data: ConsumerData = {
    kind: 'consumer',
    name,
    consumerType: 'residential',
    qHeating: 0,
    qDHW: 0,
    kDHW: defaultDHWCoefficient('residential'),
    qVentilation: 0,
  }
  return {
    id: uid(),
    type: 'consumer',
    position,
    data,
  }
}

export function createJunctionNode(
  position: { x: number; y: number },
  name: string,
): JunctionNodeType {
  const data: JunctionData = { kind: 'junction', name }
  return {
    id: uid(),
    type: 'junction',
    position,
    data,
  }
}

export function createCommentNode(position: { x: number; y: number }): CommentNodeType {
  return {
    id: uid(),
    type: 'comment',
    position,
    data: { kind: 'comment', text: '', printInPdf: false, locked: false },
  }
}

export function nextConsumerName(nodes: AppNode[]): string {
  let max = 0
  for (const node of nodes) {
    if (node.type !== 'consumer') continue
    const match = /^Потребитель\s+(\d+)$/.exec(String(node.data.name ?? ''))
    if (match) max = Math.max(max, Number(match[1]))
  }
  return `Потребитель ${max + 1}`
}

export function nextJunctionName(nodes: AppNode[]): string {
  const count = nodes.filter((node) => node.type === 'junction').length
  return `Узел ${count + 1}`
}

export function nextNodePosition(nodes: AppNode[]): { x: number; y: number } {
  const index = nodes.length
  return {
    x: 340 + (index % 2) * 280,
    y: 70 + Math.floor(index / 2) * 165,
  }
}

export function normalizeConsumerType(value: unknown): ConsumerType {
  if (typeof value === 'string') {
    if (value in CONSUMER_TYPE_DHW_COEFFICIENTS) return value as ConsumerType
    const mapped = LEGACY_CONSUMER_TYPE_MAP[value]
    if (mapped) return mapped
  }
  return 'residential'
}

export function normalizeProject(project: Project): Project {
  return {
    ...project,
    settings: {
      ...DEFAULT_SETTINGS,
      ...project.settings,
      snapRadius: Math.min(
        SNAP_RADIUS_MAX,
        Math.max(SNAP_RADIUS_MIN, project.settings.snapRadius ?? DEFAULT_SNAP_RADIUS),
      ),
    },
    backgroundImage:
      typeof project.backgroundImage === 'string' &&
      /^data:image\//i.test(project.backgroundImage)
        ? project.backgroundImage
        : null,
    backgroundScale: normalizeBackgroundScale(project.backgroundScale),
    backgroundTransparency: normalizeBackgroundTransparency(
      project.backgroundTransparency,
    ),
    nodes: project.nodes.map((node) => {
      if (node.type === 'source') {
        const name = typeof node.data.name === 'string' ? node.data.name.trim() : ''
        // «ЦТП» и «ЦТП 2» раньше подставлялись автоматически — это не имя пользователя.
        if (/^ЦТП(\s+\d+)?$/i.test(name)) {
          return { ...node, data: { ...node.data, name: '' } }
        }
        return node
      }
      if (node.type === 'comment') {
        return {
          ...node,
          data: {
            ...node.data,
            printInPdf: node.data.printInPdf === true,
            locked: node.data.locked === true,
          },
        }
      }
      if (node.type !== 'consumer') return node
      const consumerType = normalizeConsumerType(node.data.consumerType)
      return {
        ...node,
        data: {
          ...node.data,
          consumerType,
          kDHW:
            typeof node.data.kDHW === 'number' && Number.isFinite(node.data.kDHW)
              ? node.data.kDHW
              : defaultDHWCoefficient(consumerType),
          qVentilation:
            typeof node.data.qVentilation === 'number' ? node.data.qVentilation : 0,
        },
      }
    }),
    edges: project.edges.map((edge) => {
      const legacy = (edge.data as { manualDn?: number | null } | undefined)?.manualDn ?? null
      return {
        ...edge,
        data: {
          kind: edge.data?.kind === 'illustration' ? 'illustration' : 'pipe',
          highlighted: edge.data?.highlighted === true,
          hideResultsOnCanvas: edge.data?.hideResultsOnCanvas === true,
          highlightColor:
            typeof edge.data?.highlightColor === 'string' &&
            /^#[0-9a-f]{6}$/i.test(edge.data.highlightColor)
              ? edge.data.highlightColor
              : DEFAULT_HIGHLIGHT_COLOR,
          routeOffset: {
            x:
              typeof edge.data?.routeOffset?.x === 'number' &&
              Number.isFinite(edge.data.routeOffset.x)
                ? edge.data.routeOffset.x
                : 0,
            y:
              typeof edge.data?.routeOffset?.y === 'number' &&
              Number.isFinite(edge.data.routeOffset.y)
                ? edge.data.routeOffset.y
                : 0,
          },
          labelOffset: {
            x:
              typeof edge.data?.labelOffset?.x === 'number' &&
              Number.isFinite(edge.data.labelOffset.x)
                ? edge.data.labelOffset.x
                : 0,
            y:
              typeof edge.data?.labelOffset?.y === 'number' &&
              Number.isFinite(edge.data.labelOffset.y)
                ? edge.data.labelOffset.y
                : 0,
          },
          manualDnHeating: edge.data?.manualDnHeating ?? legacy,
          manualDnDHW: edge.data?.manualDnDHW ?? legacy,
          manualDnVentilation: edge.data?.manualDnVentilation ?? null,
          length: edge.data?.length ?? DEFAULT_PIPE_LENGTH,
        },
      }
    }),
  }
}

export function createProject(name = ''): Project {
  const now = new Date().toISOString()
  return {
    version: 1,
    id: uid(),
    name,
    createdAt: now,
    updatedAt: now,
    settings: { ...DEFAULT_SETTINGS },
    backgroundImage: null,
    backgroundScale: 100,
    backgroundTransparency: 50,
    nodes: [],
    edges: [],
  }
}
