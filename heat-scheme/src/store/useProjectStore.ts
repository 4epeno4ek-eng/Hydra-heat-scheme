import { create } from 'zustand'
import { applyEdgeChanges, applyNodeChanges } from '@xyflow/react'
import type { Connection, EdgeChange, NodeChange } from '@xyflow/react'
import type {
  AppEdge,
  AppNode,
  CalcResult,
  CanvasResultMode,
  ConsumerType,
  EdgeKind,
  HeadInputUnit,
  NetworkKind,
  NetworkView,
  Notice,
  Project,
  ProjectSettings,
} from '../types'
import {
  createCommentNode,
  createConsumerNode,
  createJunctionNode,
  createPipeData,
  createProject,
  createSourceNode,
  nextConsumerName,
  nextJunctionName,
  nextNodePosition,
  uid,
  withPipeDefaults,
} from '../lib/project'
import { calculateProject } from '../lib/calc'
import {
  normalizeBackgroundScale,
  normalizeBackgroundTransparency,
} from '../lib/canvasBackground'
import {
  DEFAULT_HIGHLIGHT_COLOR,
  DEFAULT_PIPE_LENGTH,
  GCAL_TO_KW,
  defaultDHWCoefficient,
} from '../constants'
import { parseProject } from '../lib/projectIO'

interface ClipboardEntry {
  node: AppNode
  pastes: number
  cut: boolean
}

interface NodeDataPatch {
  name?: string
  consumerType?: ConsumerType
  qHeating?: number
  qDHW?: number
  kDHW?: number
  qVentilation?: number
}

interface ProjectStore {
  project: Project
  past: Project[]
  future: Project[]
  selectedNodeId: string | null
  selectedEdgeId: string | null
  clipboard: ClipboardEntry | null
  result: CalcResult | null
  notice: Notice | null
  /** Какие сети показывать на схеме. */
  networkView: NetworkView
  /** Какие связи создавать при протягивании от выхода к входу. */
  connectionKind: EdgeKind
  /** Какие результаты показывать на подписях холста. */
  canvasResultMode: CanvasResultMode
  /** Потребитель, до которого строятся пьезометрические графики (и в PDF). */
  piezoConsumerId: string | null

  snapRadiusPreview: { radius: number } | null
  showSnapRadiusPreview: (radius: number) => void
  clearSnapRadiusPreview: () => void
  createNewProject: () => void
  renameProject: (name: string) => void
  updateSettings: (patch: Partial<ProjectSettings>) => void
  /** Идёт подготовка выбранной картинки: сохранять файл ещё рано. */
  backgroundBusy: boolean
  setBackgroundBusy: (busy: boolean) => void
  setBackgroundImage: (image: string | null) => void
  setBackgroundScale: (scale: number) => void
  setBackgroundTransparency: (transparency: number) => void

  addSource: () => void
  addConsumer: () => void
  addJunction: () => void
  addComment: (position: { x: number; y: number }) => void
  updateNodeData: (id: string, patch: NodeDataPatch) => void
  updateCommentText: (id: string, text: string) => void
  updateCommentPrint: (id: string, printInPdf: boolean) => void
  updateCommentLocked: (id: string, locked: boolean) => void
  updateEdgeManualDn: (id: string, network: NetworkKind, dn: number | null) => void
  updateEdgeLength: (id: string, length: number) => void
  updateEdgeHighlight: (
    id: string,
    highlighted: boolean,
    highlightColor?: string,
  ) => void
  updateEdgeHideResults: (id: string, hideResultsOnCanvas: boolean) => void
  updateEdgeRoute: (id: string, offset: { x: number; y: number }) => void
  updateEdgeLabelOffset: (id: string, offset: { x: number; y: number }) => void
  removeNode: (id: string) => void
  removeEdge: (id: string) => void

  onNodesChange: (changes: NodeChange<AppNode>[]) => void
  onEdgesChange: (changes: EdgeChange<AppEdge>[]) => void
  connect: (connection: Connection) => void
  reconnectEdge: (edge: AppEdge, connection: Connection) => void

  selectNode: (id: string | null) => void
  selectEdge: (id: string | null) => void
  clearSelection: () => void
  copySelectedNode: () => void
  cutSelectedNode: () => void
  pasteNode: () => void

  undo: () => void
  redo: () => void

  calculate: () => void
  clearResult: () => void
  importProject: (raw: unknown) => string | null
  setNotice: (notice: Notice | null) => void
  setNetworkView: (view: NetworkView) => void
  setHeadUnit: (unit: HeadInputUnit) => void
  setCanvasResultMode: (mode: CanvasResultMode) => void
  setConnectionKind: (kind: EdgeKind) => void
  setPiezoConsumerId: (id: string | null) => void
}

const MAX_HISTORY = 60
const HISTORY_GROUP_MS = 700

/**
 * Программа всегда открывается с чистого холста — как по кнопке «Новая».
 * Схема из прошлого запуска не подхватывается: её открывают кнопкой
 * «Загрузить» из файла `.json`.
 */
const initialProject = createProject()

export const useProjectStore = create<ProjectStore>((set, get) => {
  let lastHistoryGroup: { key: string; at: number } | null = null

  const pushHistory = (group?: string) => {
    const state = get()
    const now = Date.now()
    if (
      group &&
      lastHistoryGroup?.key === group &&
      now - lastHistoryGroup.at < HISTORY_GROUP_MS
    ) {
      lastHistoryGroup = { key: group, at: now }
      return
    }
    lastHistoryGroup = group ? { key: group, at: now } : null
    set({
      past: [...state.past, state.project].slice(-MAX_HISTORY),
      future: [],
    })
  }

  return {
    project: initialProject,
    past: [],
    future: [],
    selectedNodeId: null,
    selectedEdgeId: null,
    clipboard: null,
    result: null,
    notice: null,
    networkView: 'both',
    connectionKind: 'pipe',
    canvasResultMode: 'full',
    piezoConsumerId: null,
    snapRadiusPreview: null,
    backgroundBusy: false,

    createNewProject: () => {
      const project = createProject()
      lastHistoryGroup = null
      set({
        project,
        past: [],
        future: [],
        selectedNodeId: null,
        selectedEdgeId: null,
        clipboard: null,
        result: null,
        connectionKind: 'pipe',
        notice: { kind: 'info', text: 'Создана новая схема' },
      })
    },

    renameProject: (name) => {
      pushHistory('project-name')
      set({ project: { ...get().project, name } })
    },

    showSnapRadiusPreview: (radius) => {
      set({ snapRadiusPreview: { radius } })
    },

    clearSnapRadiusPreview: () => set({ snapRadiusPreview: null }),

    updateSettings: (patch) => {
      pushHistory(`settings:${Object.keys(patch).sort().join(',')}`)
      const project = get().project
      let nodes = project.nodes
      if (patch.unit && patch.unit !== project.settings.unit) {
        const factor = patch.unit === 'Gcal' ? 1 / GCAL_TO_KW : GCAL_TO_KW
        const convert = (value: number) => Math.round(value * factor * 1e4) / 1e4
        nodes = project.nodes.map((node) =>
          node.type === 'consumer'
            ? {
                ...node,
                data: {
                  ...node.data,
                  qHeating: convert(node.data.qHeating),
                  qDHW: convert(node.data.qDHW),
                  qVentilation: convert(node.data.qVentilation),
                },
              }
            : node,
        )
      }
      const layoutOnly = Object.keys(patch).every((key) => key === 'snapRadius')
      set({
        project: {
          ...project,
          nodes,
          settings: { ...project.settings, ...patch },
        },
        ...(layoutOnly ? {} : { result: null }),
      })
    },

    setBackgroundBusy: (busy) => set({ backgroundBusy: busy }),

    setBackgroundImage: (image) => {
      pushHistory()
      const project = get().project
      set({
        project: {
          ...project,
          backgroundImage: image,
          backgroundScale: image ? (project.backgroundScale ?? 100) : 100,
          backgroundTransparency: image
            ? (project.backgroundTransparency ?? 50)
            : 50,
        },
      })
    },

    setBackgroundScale: (scale) => {
      pushHistory('background-scale')
      const project = get().project
      set({
        project: { ...project, backgroundScale: normalizeBackgroundScale(scale) },
      })
    },

    setBackgroundTransparency: (transparency) => {
      pushHistory('background-transparency')
      const project = get().project
      set({
        project: {
          ...project,
          backgroundTransparency:
            normalizeBackgroundTransparency(transparency),
        },
      })
    },

    addSource: () => {
      const project = get().project
      const sources = project.nodes.filter((node) => node.type === 'source').length
      if (sources > 0) {
        set({
          notice: { kind: 'error', text: 'В схеме может быть только один источник тепла' },
        })
        return
      }
      pushHistory()
      const node = createSourceNode({ x: 80, y: 90 })
      set({
        project: { ...project, nodes: [...project.nodes, node] },
        selectedNodeId: node.id,
        selectedEdgeId: null,
        result: null,
        notice: null,
      })
    },

    addConsumer: () => {
      const project = get().project
      pushHistory()
      const node = createConsumerNode(
        nextNodePosition(project.nodes),
        nextConsumerName(project.nodes),
      )
      set({
        project: { ...project, nodes: [...project.nodes, node] },
        selectedNodeId: node.id,
        selectedEdgeId: null,
        result: null,
        notice: null,
      })
    },

    addJunction: () => {
      const project = get().project
      pushHistory()
      const node = createJunctionNode(
        nextNodePosition(project.nodes),
        nextJunctionName(project.nodes),
      )
      set({
        project: { ...project, nodes: [...project.nodes, node] },
        selectedNodeId: node.id,
        selectedEdgeId: null,
        result: null,
        notice: null,
      })
    },

    addComment: (position) => {
      pushHistory()
      const project = get().project
      const node = { ...createCommentNode(position), selected: true }
      const nodes = project.nodes.map((item) =>
        item.selected ? { ...item, selected: false } : item,
      )
      set({
        project: { ...project, nodes: [...nodes, node] },
        selectedNodeId: node.id,
        selectedEdgeId: null,
        notice: null,
      })
    },

    updateCommentLocked: (id, locked) => {
      const project = get().project
      const current = project.nodes.find(
        (node) => node.id === id && node.type === 'comment',
      )
      if (!current || current.type !== 'comment' || current.data.locked === locked) {
        return
      }
      pushHistory()
      const nodes = project.nodes.map((node) =>
        node.id === id && node.type === 'comment'
          ? { ...node, data: { ...node.data, locked } }
          : node,
      )
      set({ project: { ...project, nodes } })
    },

    updateCommentPrint: (id, printInPdf) => {
      const project = get().project
      const current = project.nodes.find(
        (node) => node.id === id && node.type === 'comment',
      )
      if (
        !current ||
        current.type !== 'comment' ||
        current.data.printInPdf === printInPdf
      ) {
        return
      }
      pushHistory()
      const nodes = project.nodes.map((node) =>
        node.id === id && node.type === 'comment'
          ? { ...node, data: { ...node.data, printInPdf } }
          : node,
      )
      set({ project: { ...project, nodes } })
    },

    updateCommentText: (id, text) => {
      const project = get().project
      const current = project.nodes.find(
        (node) => node.id === id && node.type === 'comment',
      )
      if (!current || current.type !== 'comment' || current.data.text === text) return
      pushHistory(`comment-text:${id}`)
      const nodes = project.nodes.map((node) =>
        node.id === id && node.type === 'comment'
          ? { ...node, data: { ...node.data, text } }
          : node,
      )
      set({ project: { ...project, nodes } })
    },

    updateNodeData: (id, patch) => {
      pushHistory(
        patch.consumerType
          ? undefined
          : `node-data:${id}:${Object.keys(patch).sort().join(',')}`,
      )
      const project = get().project
      const nodes = project.nodes.map((node) => {
        if (node.id !== id) return node
        if (
          node.type === 'consumer' &&
          patch.consumerType &&
          patch.consumerType !== node.data.consumerType
        ) {
          return {
            ...node,
            data: {
              ...node.data,
              ...patch,
              kDHW: patch.kDHW ?? defaultDHWCoefficient(patch.consumerType),
            },
          }
        }
        return { ...node, data: { ...node.data, ...patch } } as AppNode
      })
      set({ project: { ...project, nodes }, result: null })
    },

    updateEdgeManualDn: (id, network, dn) => {
      pushHistory(`edge-dn:${id}:${network}`)
      const project = get().project
      const edges = project.edges.map((edge) =>
        edge.id === id
          ? {
              ...edge,
              data: withPipeDefaults(edge.data, {
                ...(network === 'heating' ? { manualDnHeating: dn } : {}),
                ...(network === 'dhw' ? { manualDnDHW: dn } : {}),
                ...(network === 'ventilation' ? { manualDnVentilation: dn } : {}),
              }),
            }
          : edge,
      )
      set({ project: { ...project, edges }, result: null })
    },

    updateEdgeLength: (id, length) => {
      pushHistory(`edge-length:${id}`)
      const project = get().project
      const edges = project.edges.map((edge) =>
        edge.id === id
          ? { ...edge, data: withPipeDefaults(edge.data, { length }) }
          : edge,
      )
      set({ project: { ...project, edges }, result: null })
    },

    updateEdgeRoute: (id, offset) => {
      pushHistory(`edge-route:${id}`)
      const project = get().project
      const edges = project.edges.map((edge) =>
        edge.id === id
          ? { ...edge, data: withPipeDefaults(edge.data, { routeOffset: offset }) }
          : edge,
      )
      set({ project: { ...project, edges } })
    },

    updateEdgeLabelOffset: (id, offset) => {
      pushHistory(`edge-label:${id}`)
      const project = get().project
      const edges = project.edges.map((edge) =>
        edge.id === id
          ? { ...edge, data: withPipeDefaults(edge.data, { labelOffset: offset }) }
          : edge,
      )
      set({ project: { ...project, edges } })
    },

    updateEdgeHighlight: (id, highlighted, highlightColor) => {
      pushHistory(`edge-highlight:${id}`)
      const project = get().project
      const edges = project.edges.map((edge) =>
        edge.id === id
          ? {
              ...edge,
              data: withPipeDefaults(edge.data, {
                highlighted,
                highlightColor:
                  highlightColor ??
                  edge.data?.highlightColor ??
                  DEFAULT_HIGHLIGHT_COLOR,
              }),
            }
          : edge,
      )
      set({ project: { ...project, edges } })
    },

    updateEdgeHideResults: (id, hideResultsOnCanvas) => {
      pushHistory(`edge-hide-results:${id}`)
      const project = get().project
      const edges = project.edges.map((edge) =>
        edge.id === id
          ? {
              ...edge,
              data: withPipeDefaults(edge.data, { hideResultsOnCanvas }),
            }
          : edge,
      )
      set({ project: { ...project, edges } })
    },

    removeNode: (id) => {
      const project = get().project
      const target = project.nodes.find((node) => node.id === id)
      if (!target) return
      pushHistory()
      const nodes = project.nodes.filter((node) => node.id !== id)
      const edges = project.edges.filter((edge) => edge.source !== id && edge.target !== id)
      const selectedEdgeId = get().selectedEdgeId
      set({
        project: { ...project, nodes, edges },
        selectedNodeId: get().selectedNodeId === id ? null : get().selectedNodeId,
        // Вместе с узлом могут исчезнуть его связи — снимаем и их выбор,
        // иначе правая панель показывает свойства несуществующего участка.
        selectedEdgeId:
          selectedEdgeId && edges.some((edge) => edge.id === selectedEdgeId)
            ? selectedEdgeId
            : null,
        ...(target.type === 'comment' ? {} : { result: null }),
      })
    },

    removeEdge: (id) => {
      const project = get().project
      if (!project.edges.some((edge) => edge.id === id)) return
      pushHistory()
      set({
        project: { ...project, edges: project.edges.filter((edge) => edge.id !== id) },
        selectedEdgeId: get().selectedEdgeId === id ? null : get().selectedEdgeId,
        result: null,
      })
    },

    onNodesChange: (changes) => {
      const removed = changes.some((change) => change.type === 'remove')
      const movedIds = [
        ...new Set(
          changes
            .filter((change) => change.type === 'position')
            .map((change) => change.id),
        ),
      ].sort()
      if (removed) pushHistory()
      else if (movedIds.length > 0) pushHistory(`node-move:${movedIds.join(',')}`)

      const project = get().project
      const nodes = applyNodeChanges(changes, project.nodes)
      const removedIds = new Set(
        changes.filter((change) => change.type === 'remove').map((change) => change.id),
      )
      if (removedIds.size > 0) {
        const edges = project.edges.filter(
          (edge) => !removedIds.has(edge.source) && !removedIds.has(edge.target),
        )
        const selected = get().selectedNodeId
        const selectedEdge = get().selectedEdgeId
        const removedSchematic = project.nodes.some(
          (node) => removedIds.has(node.id) && node.type !== 'comment',
        )
        set({
          project: { ...project, nodes, edges },
          ...(removedSchematic ? { result: null } : {}),
          selectedNodeId: selected && removedIds.has(selected) ? null : selected,
          selectedEdgeId:
            selectedEdge && edges.some((edge) => edge.id === selectedEdge)
              ? selectedEdge
              : null,
        })
        return
      }
      set({ project: { ...project, nodes } })
    },

    onEdgesChange: (changes) => {
      const removed = changes.some((change) => change.type === 'remove')
      if (removed) pushHistory()

      const project = get().project
      const edges = applyEdgeChanges(changes, project.edges)
      const selected = get().selectedEdgeId
      set({
        project: { ...project, edges },
        ...(removed
          ? {
              result: null,
              selectedEdgeId:
                selected && !edges.some((edge) => edge.id === selected) ? null : selected,
            }
          : {}),
      })
    },

    connect: (connection) => {
      if (!connection.source || !connection.target) return
      if (connection.source === connection.target) {
        set({ notice: { kind: 'error', text: 'Нельзя соединить элемент сам с собой' } })
        return
      }
      const project = get().project
      const duplicate = project.edges.some(
        (edge) =>
          edge.source === connection.source &&
          edge.target === connection.target &&
          (edge.sourceHandle ?? null) === (connection.sourceHandle ?? null) &&
          (edge.targetHandle ?? null) === (connection.targetHandle ?? null),
      )
      if (duplicate) {
        set({ notice: { kind: 'error', text: 'Такая связь уже существует' } })
        return
      }
      pushHistory()
      const edge: AppEdge = {
        id: uid(),
        source: connection.source,
        target: connection.target,
        sourceHandle: connection.sourceHandle ?? null,
        targetHandle: connection.targetHandle ?? null,
        data: createPipeData(DEFAULT_PIPE_LENGTH, get().connectionKind),
      }
      set({
        project: { ...project, edges: [...project.edges, edge] },
        result: null,
        notice: null,
      })
    },

    reconnectEdge: (oldEdge, connection) => {
      const project = get().project
      const edge = project.edges.find((item) => item.id === oldEdge.id)
      if (!edge) return
      const source = connection.source
      const target = connection.target
      if (!source || !target) return
      const sourceHandle = connection.sourceHandle ?? null
      const targetHandle = connection.targetHandle ?? null
      if (
        edge.source === source &&
        edge.target === target &&
        (edge.sourceHandle ?? null) === sourceHandle &&
        (edge.targetHandle ?? null) === targetHandle
      ) {
        return
      }
      const duplicate = project.edges.some(
        (item) =>
          item.id !== edge.id &&
          item.source === source &&
          item.target === target &&
          (item.sourceHandle ?? null) === sourceHandle &&
          (item.targetHandle ?? null) === targetHandle,
      )
      if (duplicate) {
        set({ notice: { kind: 'error', text: 'Такая связь уже существует' } })
        return
      }
      pushHistory()
      const edges = project.edges.map((item) =>
        item.id === edge.id
          ? { ...item, source, target, sourceHandle, targetHandle }
          : item,
      )
      set({
        project: { ...project, edges },
        selectedNodeId: null,
        selectedEdgeId: edge.id,
        result: null,
        notice: null,
      })
    },

    selectNode: (id) =>
      set((state) => {
        // Клик по уже выбранному узлу не должен создавать новые массивы:
        // иначе React Flow заново собирает все рёбра и их подписи.
        const nodesChanged = state.project.nodes.some(
          (node) => Boolean(node.selected) !== (node.id === id),
        )
        const edgesChanged = state.project.edges.some((edge) => edge.selected)
        if (
          !nodesChanged &&
          !edgesChanged &&
          state.selectedNodeId === id &&
          state.selectedEdgeId === null
        ) {
          return state
        }
        const nodes = nodesChanged
          ? state.project.nodes.map((node) =>
              Boolean(node.selected) === (node.id === id)
                ? node
                : { ...node, selected: node.id === id },
            )
          : state.project.nodes
        const edges = edgesChanged
          ? state.project.edges.map((edge) =>
              edge.selected ? { ...edge, selected: false } : edge,
            )
          : state.project.edges
        return {
          selectedNodeId: id,
          selectedEdgeId: null,
          project:
            nodesChanged || edgesChanged
              ? { ...state.project, nodes, edges }
              : state.project,
        }
      }),

    selectEdge: (id) =>
      set((state) => {
        const edgesChanged = state.project.edges.some(
          (edge) => Boolean(edge.selected) !== (edge.id === id),
        )
        const nodesChanged = state.project.nodes.some((node) => node.selected)
        if (
          !edgesChanged &&
          !nodesChanged &&
          state.selectedEdgeId === id &&
          state.selectedNodeId === null
        ) {
          return state
        }
        const edges = edgesChanged
          ? state.project.edges.map((edge) =>
              Boolean(edge.selected) === (edge.id === id)
                ? edge
                : { ...edge, selected: edge.id === id },
            )
          : state.project.edges
        const nodes = nodesChanged
          ? state.project.nodes.map((node) =>
              node.selected ? { ...node, selected: false } : node,
            )
          : state.project.nodes
        return {
          selectedEdgeId: id,
          selectedNodeId: null,
          project:
            edgesChanged || nodesChanged
              ? { ...state.project, nodes, edges }
              : state.project,
        }
      }),

    copySelectedNode: () => {
      const state = get()
      const node = state.project.nodes.find(
        (item) => item.id === state.selectedNodeId,
      )
      if (!node) {
        set({ notice: { kind: 'error', text: 'Сначала выберите объект на холсте' } })
        return
      }
      const cloned = JSON.parse(JSON.stringify(node)) as AppNode
      cloned.selected = false
      set({ clipboard: { node: cloned, pastes: 0, cut: false } })
    },

    cutSelectedNode: () => {
      const state = get()
      const node = state.project.nodes.find(
        (item) => item.id === state.selectedNodeId,
      )
      if (!node) {
        set({ notice: { kind: 'error', text: 'Сначала выберите объект на холсте' } })
        return
      }
      const cloned = JSON.parse(JSON.stringify(node)) as AppNode
      cloned.selected = false
      set({ clipboard: { node: cloned, pastes: 0, cut: true } })
      get().removeNode(node.id)
    },

    pasteNode: () => {
      const state = get()
      const entry = state.clipboard
      if (!entry) return

      const source = entry.node
      if (
        source.type === 'source' &&
        state.project.nodes.some((node) => node.type === 'source')
      ) {
        set({
          notice: {
            kind: 'error',
            text: 'Источник тепла уже есть — второй добавлять нельзя',
          },
        })
        return
      }

      const restoring = entry.cut
      const pastes = restoring ? 0 : entry.pastes + 1
      const offset = 36 * pastes
      const originalName =
        source.type === 'comment' ? '' : String(source.data.name ?? '').trim()
      const copyName = restoring
        ? originalName || 'Без названия'
        : originalName
          ? `${originalName} (копия${pastes > 1 ? ` ${pastes}` : ''})`
          : 'Копия'
      const copy = {
        ...source,
        id: uid(),
        position: {
          x: source.position.x + offset,
          y: source.position.y + offset,
        },
        selected: true,
        data:
          source.type === 'comment'
            ? { ...source.data }
            : { ...source.data, name: copyName },
      } as AppNode

      pushHistory()
      const nodes = state.project.nodes.map((node) =>
        node.selected ? { ...node, selected: false } : node,
      )
      const edges = state.project.edges.map((edge) =>
        edge.selected ? { ...edge, selected: false } : edge,
      )
      set({
        project: { ...state.project, nodes: [...nodes, copy], edges },
        selectedNodeId: copy.id,
        selectedEdgeId: null,
        result: null,
        clipboard: { ...entry, pastes, cut: false },
        notice: null,
      })
    },

    clearSelection: () =>
      set((state) => {
        const nodesChanged = state.project.nodes.some((node) => node.selected)
        const edgesChanged = state.project.edges.some((edge) => edge.selected)
        if (
          !nodesChanged &&
          !edgesChanged &&
          state.selectedNodeId === null &&
          state.selectedEdgeId === null
        ) {
          return state
        }
        return {
          selectedNodeId: null,
          selectedEdgeId: null,
          project:
            nodesChanged || edgesChanged
              ? {
                  ...state.project,
                  nodes: nodesChanged
                    ? state.project.nodes.map((node) =>
                        node.selected ? { ...node, selected: false } : node,
                      )
                    : state.project.nodes,
                  edges: edgesChanged
                    ? state.project.edges.map((edge) =>
                        edge.selected ? { ...edge, selected: false } : edge,
                      )
                    : state.project.edges,
                }
              : state.project,
        }
      }),

    undo: () => {
      const state = get()
      if (state.past.length === 0) return
      const previous = state.past[state.past.length - 1]
      const selectedNode = previous.nodes.find((node) => node.selected)
      const selectedEdge = previous.edges.find((edge) => edge.selected)
      lastHistoryGroup = null
      set({
        project: previous,
        past: state.past.slice(0, -1),
        future: [...state.future, state.project].slice(-MAX_HISTORY),
        result: null,
        selectedNodeId: selectedNode?.id ?? null,
        selectedEdgeId: selectedNode ? null : (selectedEdge?.id ?? null),
        piezoConsumerId: previous.nodes.some(
          (node) => node.id === state.piezoConsumerId,
        )
          ? state.piezoConsumerId
          : null,
      })
    },

    redo: () => {
      const state = get()
      if (state.future.length === 0) return
      const next = state.future[state.future.length - 1]
      const selectedNode = next.nodes.find((node) => node.selected)
      const selectedEdge = next.edges.find((edge) => edge.selected)
      lastHistoryGroup = null
      set({
        project: next,
        past: [...state.past, state.project].slice(-MAX_HISTORY),
        future: state.future.slice(0, -1),
        result: null,
        selectedNodeId: selectedNode?.id ?? null,
        selectedEdgeId: selectedNode ? null : (selectedEdge?.id ?? null),
        piezoConsumerId: next.nodes.some(
          (node) => node.id === state.piezoConsumerId,
        )
          ? state.piezoConsumerId
          : null,
      })
    },

    calculate: () => {
      set({ result: calculateProject(get().project) })
    },

    clearResult: () => {
      if (!get().result) return
      set({
        result: null,
        notice: { kind: 'info', text: 'Результаты расчёта убраны с холста' },
      })
    },

    importProject: (raw) => {
      const parsed = parseProject(raw)
      if (!parsed.ok) return parsed.error
      const project = parsed.project
      lastHistoryGroup = null
      set({
        project,
        past: [],
        future: [],
        selectedNodeId: null,
        selectedEdgeId: null,
        clipboard: null,
        result: null,
        connectionKind: 'pipe',
        notice: { kind: 'info', text: 'Схема загружена' },
      })
      return null
    },

    setNotice: (notice) => set({ notice }),
    setNetworkView: (view) => set({ networkView: view }),
    setHeadUnit: (headUnit) =>
      set((state) => ({
        project: {
          ...state.project,
          settings: { ...state.project.settings, headUnit },
        },
      })),
    setCanvasResultMode: (mode) => {
      if (mode !== 'full') {
        const result = get().result
        if (!result || result.errors.length > 0) return
      }
      set({ canvasResultMode: mode })
    },
    setConnectionKind: (kind) => set({ connectionKind: kind }),
    setPiezoConsumerId: (id) => set({ piezoConsumerId: id }),
  }
})

