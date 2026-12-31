import { describe, expect, it } from 'vitest'
import { createConsumerNode, createPipeData, createProject } from './project'
import { parseProject } from './projectIO'

describe('parseProject', () => {
  it('открывает старый проект без единиц напора и поля ХВС', () => {
    const raw = JSON.parse(JSON.stringify(createProject('Старый проект')))
    delete raw.settings.headUnit
    delete raw.settings.tDHWCold

    const result = parseProject(raw)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.settings.headUnit).toBe('m')
    expect(result.project.settings.tDHWCold).toBe(5)
  })

  it('сохраняет выделение проектируемого участка', () => {
    const project = createProject('Выделение')
    project.edges = [
      {
        id: 'e1',
        source: 'a',
        target: 'b',
        data: {
          ...createPipeData(1),
          highlighted: true,
          highlightColor: '#16a34a',
          routeOffset: { x: 12, y: -8 },
        },
      },
    ]

    const result = parseProject(project)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.edges[0].data).toMatchObject({
      highlighted: true,
      highlightColor: '#16a34a',
      routeOffset: { x: 12, y: -8 },
    })
  })

  it('сохраняет настройку скрытия результатов на схеме', () => {
    const project = createProject('Без подписей')
    project.edges = [
      {
        id: 'e1',
        source: 'a',
        target: 'b',
        data: { ...createPipeData(1), hideResultsOnCanvas: true },
      },
    ]

    const result = parseProject(project)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.edges[0].data?.hideResultsOnCanvas).toBe(true)
  })

  it('сохраняет текстовый комментарий', () => {
    const project = createProject('С комментарием')
    project.nodes = [
      {
        id: 'comment-1',
        type: 'comment',
        position: { x: 40, y: 60 },
        data: {
          kind: 'comment',
          text: 'Проверить трассу',
          printInPdf: true,
          locked: true,
        },
      },
    ]

    const result = parseProject(project)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.nodes[0]).toMatchObject({
      type: 'comment',
      data: { text: 'Проверить трассу', printInPdf: true, locked: true },
    })
  })

  it('восстанавливает выбранные единицы напора', () => {
    const project = createProject('Единицы напора')
    project.settings = { ...project.settings, headUnit: 'atm' }

    const result = parseProject(project)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.settings.headUnit).toBe('atm')
  })
  it.each([
    ['qHeating', 'отопления'],
    ['qDHW', 'ГВС'],
    ['qVentilation', 'вентиляции'],
  ] as const)('отклоняет отрицательную нагрузку %s при импорте', (field, label) => {
    const project = createProject('Проверка импорта')
    const consumer = createConsumerNode({ x: 0, y: 0 }, 'Дом 1')
    project.nodes = [
      {
        ...consumer,
        data: { ...consumer.data, [field]: -1 },
      },
    ]

    const result = parseProject(project)

    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error).toContain(`nodes.0.data.${field}`)
    expect(result.error).toContain(label)
    expect(result.error).toContain('не может быть отрицательной')
  })

  it('принимает нулевые нагрузки при импорте', () => {
    const project = createProject('Нулевые нагрузки')
    project.nodes = [createConsumerNode({ x: 0, y: 0 }, 'Дом 1')]

    expect(parseProject(project).ok).toBe(true)
  })

  it('сохраняет фоновое изображение, масштаб и прозрачность при импорте', () => {
    const project = createProject('С подложкой')
    project.backgroundImage = 'data:image/png;base64,iVBORw0KGgo='
    project.backgroundScale = 350
    project.backgroundTransparency = 70

    const result = parseProject(project)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.backgroundImage).toBe(project.backgroundImage)
    expect(result.project.backgroundScale).toBe(350)
    expect(result.project.backgroundTransparency).toBe(70)
  })

  it('ограничивает масштаб подложки вне диапазона', () => {
    const project = { ...createProject('Плохой масштаб'), backgroundScale: 1500 }

    const result = parseProject(project)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.backgroundScale).toBe(1000)
  })

  it('сохраняет тип иллюстративной связи', () => {
    const project = createProject('Связи')
    project.edges = [
      {
        id: 'e1',
        source: 'a',
        target: 'b',
        data: createPipeData(1, 'illustration'),
      },
    ]

    const result = parseProject(project)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.edges[0].data?.kind).toBe('illustration')
  })

  it('загружает старый проект без полей фона', () => {
    const project = createProject('Без фона')
    delete project.backgroundImage
    delete project.backgroundScale
    delete project.backgroundTransparency

    const result = parseProject(project)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.backgroundImage).toBeNull()
    expect(result.project.backgroundScale).toBe(100)
    expect(result.project.backgroundTransparency).toBe(50)
  })

  it('игнорирует ссылку вместо изображения в поле фона', () => {
    const project = {
      ...createProject('Плохой фон'),
      backgroundImage: 'https://example.com/map.png',
    }

    const result = parseProject(project)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.backgroundImage).toBeNull()
  })

  it('игнорирует фон, масштаб и прозрачность неверного типа', () => {
    const project = {
      ...createProject('Неверные поля фона'),
      backgroundImage: 42,
      backgroundScale: 'крупный',
      backgroundTransparency: 'мутный',
    }

    const result = parseProject(project)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.project.backgroundImage).toBeNull()
    expect(result.project.backgroundScale).toBe(100)
    expect(result.project.backgroundTransparency).toBe(50)
  })
})
