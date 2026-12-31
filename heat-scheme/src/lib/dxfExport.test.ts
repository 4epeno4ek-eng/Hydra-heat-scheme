import { describe, expect, it } from 'vitest'
import type { CalcResult, EdgeResult, NetworkResult } from '../types'
import {
  createCommentNode,
  createConsumerNode,
  createPipeData,
  createProject,
  createSourceNode,
} from './project'
import { buildSchemeDxf, encodeCp1251 } from './dxfExport'

function net(overrides: Partial<NetworkResult> = {}): NetworkResult {
  return {
    network: 'heating',
    q: 100,
    flow: 1.2,
    volumeFlow: 1.23,
    dn: 50,
    outerDiameter: 57,
    wallThickness: 4,
    innerDiameter: 49,
    velocity: 0.8,
    reynolds: 40000,
    frictionFactor: 0.02,
    specificLoss: 9.80665,
    pressureDrop: 12.5,
    manual: false,
    severity: 'ok',
    messages: [],
    ...overrides,
  }
}

function edgeResult(overrides: Partial<EdgeResult> = {}): EdgeResult {
  return {
    edgeId: 'e1',
    fromNodeId: 'source',
    fromName: 'Котельная',
    toNodeId: 'consumer',
    toName: 'Дом',
    length: 35,
    networks: [net()],
    severity: 'ok',
    messages: [],
    ...overrides,
  }
}

function calcResult(items: EdgeResult[] = [edgeResult()]): CalcResult {
  return {
    edges: items,
    consumers: [],
    totalHeating: 0,
    totalDHW: 0,
    totalDHWMax: 0,
    totalVentilation: 0,
    totalFlowHeating: 0,
    totalFlowDHW: 0,
    totalFlowVentilation: 0,
    totalFlow: 0,
    networks: ['heating'],
    piezometry: [],
    errors: [],
    warnings: [],
    calculatedAt: new Date('2026-12-02T10:00:00Z').toISOString(),
  }
}

function makeProject() {
  const project = createProject('Схема')
  const source = { ...createSourceNode({ x: 0, y: 0 }, 'Котельная'), id: 'source' }
  const consumer = { ...createConsumerNode({ x: 400, y: 0 }, 'Дом'), id: 'consumer' }
  source.measured = { width: 190, height: 62 }
  consumer.measured = { width: 212, height: 130 }
  project.nodes = [source, consumer]
  project.edges = [
    {
      id: 'e1',
      source: 'source',
      target: 'consumer',
      sourceHandle: 'out',
      targetHandle: 'in',
      data: createPipeData(35),
    },
  ]
  return project
}

describe('экспорт схемы в DXF', () => {
  it('создаёт R12-файл с геометрией, узлами и подписями расчёта', () => {
    const dxf = buildSchemeDxf({
      project: makeProject(),
      result: calcResult(),
      networkView: 'both',
      canvasResultMode: 'full',
    })

    expect(dxf).toContain('$ACADVER')
    expect(dxf).toContain('AC1009')
    expect(dxf).toContain('$DWGCODEPAGE')
    expect(dxf).toContain('ANSI_1251')
    expect(dxf).toContain('BLOCKS')
    expect(dxf).toContain('ENTITIES')
    expect(dxf).toContain('LINE')
    expect(dxf).toContain('TEXT')
    expect(dxf).toContain('\r\n')
    expect(dxf).toContain('PSM_PROFIL')
    expect(dxf).toContain('PROFILE-TABLE')
    expect(dxf).toContain('isocpeui.ttf')
    // Неполная таблица DIMSTYLE приводит к отказу AutoCAD 2022.
    expect(dxf).not.toContain('DIMSTYLE')
    expect(dxf).toContain('Котельная')
    expect(dxf).toContain('Дом')
    expect(dxf).toContain('DN 50')
    expect(dxf).toContain('ΔP')
    expect(dxf.trimEnd().endsWith('EOF')).toBe(true)
  })

  it('учитывает фильтр сетей: скрытые сети не попадают в подписи', () => {
    const result = calcResult([
      edgeResult({
        networks: [net(), net({ network: 'dhw', dn: 32 })],
      }),
    ])
    const dxf = buildSchemeDxf({
      project: makeProject(),
      result,
      networkView: 'dhw',
      canvasResultMode: 'full',
    })

    expect(dxf).toContain('DN 32')
    expect(dxf).not.toContain('DN 50')
    expect(dxf).toContain('ГВС')
  })

  it('учитывает режим подписей «только DN»', () => {
    const dxf = buildSchemeDxf({
      project: makeProject(),
      result: calcResult(),
      networkView: 'both',
      canvasResultMode: 'dn',
    })

    expect(dxf).toContain('DN 50')
    expect(dxf).not.toContain('ΔP')
  })

  it('не выводит карточку участка со скрытыми результатами', () => {
    const project = makeProject()
    project.edges[0].data = {
      ...project.edges[0].data!,
      hideResultsOnCanvas: true,
    }
    const dxf = buildSchemeDxf({
      project,
      result: calcResult(),
      networkView: 'both',
      canvasResultMode: 'full',
    })

    expect(dxf).not.toContain('DN 50')
    expect(dxf).not.toContain('ΔP')
  })

  it('включает текстовые комментарии с холста', () => {
    const project = makeProject()
    project.nodes.push({
      ...createCommentNode({ x: 40, y: 180 }),
      id: 'comment',
      data: { kind: 'comment', text: 'Проверить трассу', printInPdf: false },
    })
    const dxf = buildSchemeDxf({
      project,
      result: null,
      networkView: 'both',
      canvasResultMode: 'full',
    })

    expect(dxf).toContain('Проверить трассу')
  })

  it('сообщает об ошибке, если на холсте нет элементов схемы', () => {
    expect(() =>
      buildSchemeDxf({
        project: createProject('Пусто'),
        result: null,
        networkView: 'both',
        canvasResultMode: 'full',
      }),
    ).toThrow('На холсте нет элементов схемы')
  })
})

describe('кодировка DXF-текста', () => {
  it('переводит кириллицу в Windows-1251', () => {
    expect(Array.from(encodeCp1251('Ц'))).toEqual([0xd6])
    expect(Array.from(encodeCp1251('А'))).toEqual([0xc0])
  })

  it('заменяет символы, которых нет в Windows-1251', () => {
    expect(String.fromCharCode(...encodeCp1251('Ø57'))).toBe('%%c57')
    expect(String.fromCharCode(...encodeCp1251('ΔP'))).toBe('dP')
    expect(String.fromCharCode(...encodeCp1251('ΣQ'))).toBe('SQ')
    expect(String.fromCharCode(...encodeCp1251('×2'))).toBe('x2')
  })
})
