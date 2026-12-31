import { describe, expect, it } from 'vitest'
import { CONSUMER_TYPES } from '../constants'
import type { AppNode, ConsumerType } from '../types'
import {
  createConsumerNode,
  createPipeData,
  createProject,
  createSourceNode,
  normalizeConsumerType,
  normalizeProject,
} from './project'

describe('типы зданий и коэффициент k ГВС', () => {
  it('задаёт коэффициенты по типам зданий', () => {
    expect(
      CONSUMER_TYPES.map((item) => [item.value, item.dhwCoefficient]),
    ).toEqual([
      ['residential', 2.2],
      ['public', 3.5],
      ['educational', 3.5],
      ['industrial', 2.6],
      ['kindergarten', 3.0],
      ['bathhouse', 1.5],
      ['swimmingPool', 1.0],
    ])
  })

  it('переводит старые типы зданий в новые', () => {
    expect(normalizeConsumerType('school')).toBe('educational')
    expect(normalizeConsumerType('administrative')).toBe('public')
    expect(normalizeConsumerType('hospital')).toBe('public')
    expect(normalizeConsumerType('unknown')).toBe('residential')
  })

  it('подставляет k по типу здания, если он не задан', () => {
    const node = createConsumerNode({ x: 0, y: 0 }, 'Школа')
    const project = createProject('Тест')
    project.nodes = [
      {
        ...node,
        data: {
          ...node.data,
          consumerType: 'school' as ConsumerType,
          kDHW: undefined,
        },
      } as unknown as AppNode,
    ]

    const normalized = normalizeProject(project)
    const data = normalized.nodes[0]

    expect(data.type).toBe('consumer')
    if (data.type !== 'consumer') return
    expect(data.data.consumerType).toBe('educational')
    expect(data.data.kDHW).toBe(3.5)
  })

  it('сохраняет заданный вручную k', () => {
    const node = createConsumerNode({ x: 0, y: 0 }, 'Баня')
    const project = createProject('Тест')
    project.nodes = [
      {
        ...node,
        data: {
          ...node.data,
          consumerType: 'bathhouse',
          kDHW: 1.8,
        },
      },
    ]

    const normalized = normalizeProject(project)
    const data = normalized.nodes[0]

    expect(data.type).toBe('consumer')
    if (data.type !== 'consumer') return
    expect(data.data.consumerType).toBe('bathhouse')
    expect(data.data.kDHW).toBe(1.8)
  })

  it('по умолчанию задаёт длину участка 1 метр', () => {
    expect(createPipeData().length).toBe(1)
    expect(createPipeData().kind).toBe('pipe')
    expect(createPipeData(1, 'illustration').kind).toBe('illustration')
    expect(createPipeData().highlighted).toBe(false)
    expect(createPipeData().hideResultsOnCanvas).toBe(false)
    expect(createPipeData().labelOffset).toEqual({ x: 0, y: 0 })
    expect(createPipeData().highlightColor).toMatch(/^#[0-9a-f]{6}$/i)
  })

  it('нормализует масштаб и прозрачность фоновой подложки', () => {
    const project = {
      ...createProject('Тест'),
      backgroundScale: 5000,
      backgroundTransparency: -20,
    }

    expect(normalizeProject(project).backgroundScale).toBe(1000)
    expect(normalizeProject(project).backgroundTransparency).toBe(0)
    expect(createProject('Тест').backgroundScale).toBe(100)
    expect(createProject('Тест').backgroundTransparency).toBe(50)
  })

  it('убирает автоназвание «ЦТП» у источника, но сохраняет своё имя', () => {
    const project = createProject('Тест')
    project.nodes = [
      { ...createSourceNode({ x: 0, y: 0 }, 'ЦТП'), id: 'auto' },
      { ...createSourceNode({ x: 0, y: 0 }, 'Котельная №1'), id: 'own' },
    ]

    const normalized = normalizeProject(project)
    const names = normalized.nodes.map((node) =>
      node.type === 'source' ? node.data.name : '',
    )

    expect(names).toEqual(['', 'Котельная №1'])
  })
})
