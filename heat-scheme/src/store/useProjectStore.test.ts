import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createProject, createSourceNode } from '../lib/project'
import { useProjectStore } from './useProjectStore'

function calculateValidProject() {
  const state = useProjectStore.getState()
  state.addSource()
  state.addConsumer()
  const source = useProjectStore
    .getState()
    .project.nodes.find((node) => node.type === 'source')!
  const consumer = useProjectStore
    .getState()
    .project.nodes.find((node) => node.type === 'consumer')!
  useProjectStore.getState().connect({
    source: source.id,
    target: consumer.id,
    sourceHandle: 'out',
    targetHandle: 'in',
  })
  useProjectStore.getState().updateNodeData(consumer.id, { qHeating: 100 })
  useProjectStore.getState().calculate()
}

describe('история изменений проекта', () => {
  beforeEach(() => {
    useProjectStore.getState().createNewProject()
    useProjectStore.getState().setConnectionKind('pipe')
    useProjectStore.getState().setCanvasResultMode('full')
  })

  it('создаёт соединение с длиной по умолчанию 1 метр', () => {
    useProjectStore.getState().connect({
      source: 'a',
      target: 'b',
      sourceHandle: null,
      targetHandle: null,
    })

    expect(useProjectStore.getState().project.edges[0].data?.length).toBe(1)

    useProjectStore.getState().undo()
    expect(useProjectStore.getState().project.edges).toHaveLength(0)
  })

  it('копирует и вставляет выбранный объект', () => {
    useProjectStore.getState().addConsumer()
    const original = useProjectStore.getState().project.nodes[0]

    useProjectStore.getState().copySelectedNode()
    useProjectStore.getState().pasteNode()

    const nodes = useProjectStore.getState().project.nodes
    const pasted = nodes[1]
    expect(nodes).toHaveLength(2)
    expect(pasted.data.name).toBe(`${original.data.name} (копия)`)
    expect(pasted.position.x).toBe(original.position.x + 36)
    expect(pasted.position.y).toBe(original.position.y + 36)
    expect(pasted.data).toMatchObject({ qHeating: 0, qDHW: 0 })
    expect(useProjectStore.getState().selectedNodeId).toBe(pasted.id)

    useProjectStore.getState().undo()
    expect(useProjectStore.getState().project.nodes).toHaveLength(1)
  })

  it('вырезает объект и возвращает его без суффикса копии', () => {
    useProjectStore.getState().addConsumer()
    const original = useProjectStore.getState().project.nodes[0]

    useProjectStore.getState().cutSelectedNode()
    expect(useProjectStore.getState().project.nodes).toHaveLength(0)
    expect(useProjectStore.getState().clipboard?.cut).toBe(true)

    useProjectStore.getState().pasteNode()
    const pasted = useProjectStore.getState().project.nodes[0]
    expect(useProjectStore.getState().project.nodes).toHaveLength(1)
    expect(pasted.data.name).toBe(original.data.name)
    expect(pasted.position).toEqual(original.position)
  })

  it('не вставляет второй источник тепла', () => {
    useProjectStore.getState().addSource()
    useProjectStore.getState().copySelectedNode()
    useProjectStore.getState().pasteNode()

    expect(useProjectStore.getState().project.nodes).toHaveLength(1)
    expect(useProjectStore.getState().notice?.text).toContain('Источник тепла уже есть')
  })

  it('сохраняет единицы напора в настройках проекта', () => {
    useProjectStore.getState().setHeadUnit('atm')

    expect(useProjectStore.getState().project.settings.headUnit).toBe('atm')

    useProjectStore.getState().createNewProject()
    expect(useProjectStore.getState().project.settings.headUnit).toBe('m')
  })

  it('добавляет и редактирует комментарий', () => {
    useProjectStore.getState().addComment({ x: 120, y: 80 })
    const comment = useProjectStore.getState().project.nodes[0]
    expect(comment.type).toBe('comment')
    expect(comment.data).toMatchObject({ kind: 'comment', text: '' })

    useProjectStore.getState().updateCommentText(comment.id, 'Проверить узел')
    expect(useProjectStore.getState().project.nodes[0].data).toMatchObject({
      text: 'Проверить узел',
    })

    useProjectStore.getState().undo()
    expect(useProjectStore.getState().project.nodes[0].data).toMatchObject({
      text: '',
    })
  })

  it('сохраняет выделение проектируемого участка', () => {
    useProjectStore.getState().addSource()
    useProjectStore.getState().addConsumer()
    const nodes = useProjectStore.getState().project.nodes
    const source = nodes.find((node) => node.type === 'source')!
    const consumer = nodes.find((node) => node.type === 'consumer')!
    useProjectStore.getState().connect({
      source: source.id,
      target: consumer.id,
      sourceHandle: 'out',
      targetHandle: 'in',
    })
    const edgeId = useProjectStore.getState().project.edges[0].id

    useProjectStore.getState().updateEdgeHighlight(edgeId, true, '#16a34a')
    useProjectStore.getState().updateEdgeRoute(edgeId, { x: 20, y: -10 })
    useProjectStore.getState().updateEdgeLabelOffset(edgeId, { x: 14, y: -6 })
    useProjectStore.getState().updateEdgeHideResults(edgeId, true)

    expect(useProjectStore.getState().project.edges[0].data).toMatchObject({
      highlighted: true,
      highlightColor: '#16a34a',
      routeOffset: { x: 20, y: -10 },
      labelOffset: { x: 14, y: -6 },
      hideResultsOnCanvas: true,
    })
  })

  it('снимает выбор участка, который исчез вместе с узлом', () => {
    useProjectStore.getState().addSource()
    useProjectStore.getState().addConsumer()
    const nodes = useProjectStore.getState().project.nodes
    const source = nodes.find((node) => node.type === 'source')!
    const consumer = nodes.find((node) => node.type === 'consumer')!
    useProjectStore.getState().connect({
      source: source.id,
      target: consumer.id,
      sourceHandle: 'out',
      targetHandle: 'in',
    })
    const edgeId = useProjectStore.getState().project.edges[0].id
    useProjectStore.getState().selectEdge(edgeId)

    useProjectStore.getState().removeNode(consumer.id)

    const state = useProjectStore.getState()
    expect(state.project.edges).toHaveLength(0)
    expect(state.selectedEdgeId).toBeNull()
  })

  it('переподключает связь к другой точке элемента', () => {
    useProjectStore.getState().addSource()
    useProjectStore.getState().addConsumer()
    useProjectStore.getState().addConsumer()
    const nodes = useProjectStore.getState().project.nodes
    const source = nodes.find((node) => node.type === 'source')!
    const consumers = nodes.filter((node) => node.type === 'consumer')
    useProjectStore.getState().connect({
      source: source.id,
      target: consumers[0].id,
      sourceHandle: 'out',
      targetHandle: 'in',
    })
    const edge = useProjectStore.getState().project.edges[0]

    useProjectStore.getState().reconnectEdge(edge, {
      source: source.id,
      target: consumers[1].id,
      sourceHandle: 'out',
      targetHandle: 'in',
    })

    expect(useProjectStore.getState().project.edges[0].target).toBe(
      consumers[1].id,
    )

    useProjectStore.getState().undo()
    expect(useProjectStore.getState().project.edges[0].target).toBe(
      consumers[0].id,
    )
  })

  it('сохраняет флаг печати комментария в PDF', () => {
    useProjectStore.getState().addComment({ x: 30, y: 30 })
    const comment = useProjectStore.getState().project.nodes[0]

    useProjectStore.getState().updateCommentPrint(comment.id, true)
    useProjectStore.getState().updateCommentLocked(comment.id, true)

    expect(useProjectStore.getState().project.nodes[0].data).toMatchObject({
      printInPdf: true,
      locked: true,
    })
  })

  it('не включает режимы подписей без расчёта', () => {
    useProjectStore.getState().setCanvasResultMode('dn')
    expect(useProjectStore.getState().canvasResultMode).toBe('full')

    useProjectStore.getState().setCanvasResultMode('fullNoLength')
    expect(useProjectStore.getState().canvasResultMode).toBe('full')
  })

  it('включает режимы подписей после успешного расчёта', () => {
    calculateValidProject()
    expect(useProjectStore.getState().result?.errors).toEqual([])

    useProjectStore.getState().setCanvasResultMode('dn')
    expect(useProjectStore.getState().canvasResultMode).toBe('dn')

    useProjectStore.getState().setCanvasResultMode('fullNoLength')
    expect(useProjectStore.getState().canvasResultMode).toBe('fullNoLength')

    useProjectStore.getState().setCanvasResultMode('compact')
    expect(useProjectStore.getState().canvasResultMode).toBe('compact')

    useProjectStore.getState().setCanvasResultMode('full')
    expect(useProjectStore.getState().canvasResultMode).toBe('full')
  })

  it('создаёт иллюстративную связь в выбранном режиме', () => {
    useProjectStore.getState().setConnectionKind('illustration')
    useProjectStore.getState().connect({
      source: 'a',
      target: 'b',
      sourceHandle: null,
      targetHandle: null,
    })

    expect(useProjectStore.getState().project.edges[0].data?.kind).toBe(
      'illustration',
    )
  })

  it('отменяет и повторяет добавление потребителя', () => {
    useProjectStore.getState().addConsumer()

    expect(useProjectStore.getState().project.nodes).toHaveLength(1)
    expect(useProjectStore.getState().past).toHaveLength(1)

    useProjectStore.getState().undo()

    expect(useProjectStore.getState().project.nodes).toHaveLength(0)
    expect(useProjectStore.getState().future).toHaveLength(1)

    useProjectStore.getState().redo()

    expect(useProjectStore.getState().project.nodes).toHaveLength(1)
    expect(useProjectStore.getState().future).toHaveLength(0)
  })

  it('очищает повтор после нового изменения', () => {
    useProjectStore.getState().addConsumer()
    useProjectStore.getState().undo()
    useProjectStore.getState().addJunction()

    expect(useProjectStore.getState().future).toHaveLength(0)
    useProjectStore.getState().redo()
    expect(useProjectStore.getState().project.nodes).toHaveLength(1)
  })

  it('объединяет быстрый набор имени в один шаг отмены', () => {
    useProjectStore.getState().addConsumer()
    const id = useProjectStore.getState().project.nodes[0].id

    useProjectStore.getState().updateNodeData(id, { name: 'Д' })
    useProjectStore.getState().updateNodeData(id, { name: 'Дом' })

    expect(useProjectStore.getState().past).toHaveLength(2)

    useProjectStore.getState().undo()

    const node = useProjectStore.getState().project.nodes[0]
    expect(node.type).toBe('consumer')
    if (node.type === 'consumer') {
      expect(node.data.name).toBe('Потребитель 1')
    }
  })
})

describe('запуск программы', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('открывается с чистого холста, даже если в браузере остался прошлый проект', async () => {
    const data = new Map<string, string>()
    const previous = createProject('Старая схема')
    previous.nodes = [createSourceNode({ x: 0, y: 0 }, 'СТАРЫЙ')]
    data.set('heat-scheme:active', previous.id)
    data.set(`heat-scheme:project:${previous.id}`, JSON.stringify(previous))
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => {
        data.set(key, value)
      },
      removeItem: (key: string) => {
        data.delete(key)
      },
    })
    vi.resetModules()

    const fresh = await import('./useProjectStore')
    const state = fresh.useProjectStore.getState()

    expect(state.project.id).not.toBe(previous.id)
    expect(state.project.nodes).toHaveLength(0)
    expect(state.project.edges).toHaveLength(0)
    // Схема в браузере не хранится: старт ничего из localStorage не читает.
    expect(data.get('heat-scheme:active')).toBe(previous.id)
    vi.resetModules()
  })

  it('кнопка «Новая» очищает схему, выбор и историю', () => {
    useProjectStore.getState().addConsumer()
    expect(useProjectStore.getState().past.length).toBeGreaterThan(0)

    useProjectStore.getState().createNewProject()

    const state = useProjectStore.getState()
    expect(state.project.nodes).toHaveLength(0)
    expect(state.project.edges).toHaveLength(0)
    expect(state.past).toHaveLength(0)
    expect(state.future).toHaveLength(0)
    expect(state.selectedNodeId).toBeNull()
    expect(state.canvasResultMode).toBe('full')
  })
})